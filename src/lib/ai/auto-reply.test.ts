import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { AiConfig } from './types'

// Shared, hoisted mock state so the module mocks can close over it.
const h = vi.hoisted(() => ({
  loadAiConfig: vi.fn(),
  buildConversationContext: vi.fn(),
  retrieveKnowledge: vi.fn(),
  generateReply: vi.fn(),
  engineSendText: vi.fn(),
  loadAccountMetaCredentials: vi.fn(),
  sendTypingIndicator: vi.fn(),
  classifyInboundImageReport: vi.fn(),
  state: {
    conv: null as Record<string, unknown> | null,
    autoResponders: [] as { id: string }[],
    claim: true as boolean,
    updatePayload: null as Record<string, unknown> | null,
    rpcCalls: [] as { name: string; args: unknown }[],
    existingBooking: null as Record<string, unknown> | null,
    bookingInserts: [] as Record<string, unknown>[],
    bookingUpdates: [] as { id: string; payload: Record<string, unknown> }[],
  },
}))

vi.mock('./config', () => ({ loadAiConfig: h.loadAiConfig }))
vi.mock('./context', () => ({ buildConversationContext: h.buildConversationContext }))
vi.mock('./knowledge', () => ({ retrieveKnowledge: h.retrieveKnowledge }))
vi.mock('./generate', () => ({ generateReply: h.generateReply }))
vi.mock('./vision', () => ({ classifyInboundImageReport: h.classifyInboundImageReport }))
vi.mock('@/lib/flows/meta-send', () => ({
  engineSendText: h.engineSendText,
  loadAccountMetaCredentials: h.loadAccountMetaCredentials,
}))
vi.mock('@/lib/whatsapp/meta-api', () => ({
  sendTypingIndicator: h.sendTypingIndicator,
}))
vi.mock('./admin-client', () => ({
  supabaseAdmin: () => ({
    from: (table: string) => {
      if (table === 'automations') {
        // .select().eq().eq().in().limit() → active auto-responders
        const chain = {
          select: () => chain,
          eq: () => chain,
          in: () => chain,
          limit: () =>
            Promise.resolve({ data: h.state.autoResponders, error: null }),
        }
        return chain
      }
      if (table === 'contacts') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          }),
          update: () => ({
            eq: () => Promise.resolve({ error: null }),
          }),
        }
      }
      if (table === 'bookings') {
        const query: any = {
          select: () => query,
          eq: () => query,
          neq: () => query,
          limit: () => query,
          order: () => query,
          maybeSingle: () =>
            Promise.resolve({ data: h.state.existingBooking, error: null }),
          then: (resolve: any) =>
            Promise.resolve({
              data: h.state.existingBooking ? [h.state.existingBooking] : [],
              error: null,
            }).then(resolve),
        }
        return {
          ...query,
          insert: (payload: Record<string, unknown>) => {
            h.state.bookingInserts.push(payload)
            return Promise.resolve({ data: null, error: null })
          },
          update: (payload: Record<string, unknown>) => ({
            eq: (_col: string, idVal: string) => {
              h.state.bookingUpdates.push({ id: idVal, payload })
              return Promise.resolve({ error: null })
            },
          }),
        }
      }
      if (table === 'tags') {
        const query: any = {
          select: () => query,
          eq: () => Promise.resolve({ data: [], error: null }),
          insert: () => ({
            select: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { id: 'tag-1', name: 'Booking Pending' },
                  error: null,
                }),
            }),
          }),
        }
        return query
      }
      if (table === 'contact_tags') {
        const query: any = {
          upsert: () => Promise.resolve({ error: null }),
          delete: () => query,
          eq: () => query,
          then: (resolve: any) => Promise.resolve({ error: null }).then(resolve),
        }
        return query
      }
      // conversations
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () =>
              Promise.resolve({ data: h.state.conv, error: null }),
          }),
        }),
        update: (payload: Record<string, unknown>) => {
          h.state.updatePayload = payload
          return { eq: () => Promise.resolve({ error: null }) }
        },
      }
    },
    rpc: (name: string, args: unknown) => {
      h.state.rpcCalls.push({ name, args })
      return Promise.resolve({ data: h.state.claim, error: null })
    },
  }),
}))

import {
  dispatchInboundToAiReply,
  getNextBookingQueryId,
  normalizePreferredDate,
  reconcileRequestedWeekdayDate,
  extractCityFromMessages,
  extractNameFromMessages,
  extractAgeFromMessages,
  extractPhoneFromMessages,
  extractConcernFromMessages,
  isClinicCity,
} from './auto-reply'

const ARGS = {
  accountId: 'acct-1',
  conversationId: 'conv-1',
  contactId: 'contact-1',
  configOwnerUserId: 'user-1',
  inboundMessageId: 'wamid.inbound-1',
}

function aiConfig(overrides: Partial<AiConfig> = {}): AiConfig {
  return {
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'sk-test',
    systemPrompt: null,
    isActive: true,
    autoReplyEnabled: true,
    autoReplyMaxPerConversation: 3,
    handoffAgentId: null,
    embeddingsApiKey: null,
    ...overrides,
  }
}

beforeEach(() => {
  h.state.conv = {
    assigned_agent_id: null,
    ai_autoreply_disabled: false,
    ai_reply_count: 0,
  }
  h.state.autoResponders = []
  h.state.claim = true
  h.state.updatePayload = null
  h.state.rpcCalls = []
  h.state.existingBooking = null
  h.state.bookingInserts = []
  h.state.bookingUpdates = []
  h.loadAiConfig.mockResolvedValue(aiConfig())
  h.buildConversationContext.mockResolvedValue([{ role: 'user', content: 'hi' }])
  h.retrieveKnowledge.mockResolvedValue([])
  h.generateReply.mockResolvedValue({ text: 'Hello!', handoff: false })
  h.engineSendText.mockResolvedValue({ whatsapp_message_id: 'm1' })
  h.loadAccountMetaCredentials.mockResolvedValue({
    phoneNumberId: 'pn-1',
    accessToken: 'tok',
  })
  h.sendTypingIndicator.mockResolvedValue(undefined)
  h.classifyInboundImageReport.mockResolvedValue({
    evaluated: false,
    isMedicalReport: false,
    category: 'unknown',
  })
})

describe('dispatchInboundToAiReply — eligibility gates', () => {
  it('claims a slot and sends on the happy path', async () => {
    await dispatchInboundToAiReply(ARGS)
    expect(h.state.rpcCalls).toEqual([
      {
        name: 'claim_ai_reply_slot',
        args: { conversation_id: 'conv-1', max_replies: 3 },
      },
    ])
    expect(h.engineSendText).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'conv-1', text: 'Hello!' }),
    )
  })

  it('splits multi-chunk replies and sends each chunk to WhatsApp', async () => {
    h.generateReply.mockResolvedValue({
      text: 'Namaste! Welcome. ---\nKripya apna naam batayein?',
      handoff: false,
    })
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).toHaveBeenCalledTimes(2)
    expect(h.engineSendText).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ conversationId: 'conv-1', text: 'Namaste! Welcome.' }),
    )
    expect(h.engineSendText).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ conversationId: 'conv-1', text: 'Kripya apna naam batayein?' }),
    )
  })

  it('grounds the reply in retrieved knowledge', async () => {
    h.retrieveKnowledge.mockResolvedValue(['Returns accepted within 30 days.'])
    await dispatchInboundToAiReply(ARGS)
    expect(h.retrieveKnowledge).toHaveBeenCalled()
    const systemPrompt = h.generateReply.mock.calls[0][0].systemPrompt as string
    expect(systemPrompt).toContain('Returns accepted within 30 days.')
  })

  it('stands down when an active message-level automation exists', async () => {
    h.state.autoResponders = [{ id: 'auto-1' }]
    await dispatchInboundToAiReply(ARGS)
    expect(h.generateReply).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
  })

  it('does not send when the atomic slot claim loses the race', async () => {
    h.state.claim = false
    await dispatchInboundToAiReply(ARGS)
    // It still attempts the claim, but the send is skipped.
    expect(h.state.rpcCalls).toHaveLength(1)
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('skips when AI is off / not configured', async () => {
    h.loadAiConfig.mockResolvedValue(null)
    await dispatchInboundToAiReply(ARGS)
    expect(h.generateReply).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('skips when auto-reply is disabled for the account', async () => {
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: false }))
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('skips when a human agent is assigned', async () => {
    h.state.conv = {
      assigned_agent_id: 'agent-9',
      ai_autoreply_disabled: false,
      ai_reply_count: 0,
    }
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
  })

  it('skips when auto-reply was disabled on this conversation', async () => {
    h.state.conv = {
      assigned_agent_id: null,
      ai_autoreply_disabled: true,
      ai_reply_count: 0,
    }
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('skips when the per-conversation cap is reached', async () => {
    h.state.conv = {
      assigned_agent_id: null,
      ai_autoreply_disabled: false,
      ai_reply_count: 3,
    }
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).not.toHaveBeenCalled()
  })

  it('skips when there is nothing to reply to', async () => {
    h.buildConversationContext.mockResolvedValue([])
    await dispatchInboundToAiReply(ARGS)
    expect(h.generateReply).not.toHaveBeenCalled()
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
  })
})

describe('dispatchInboundToAiReply — typing indicator (#527)', () => {
  it('shows "typing…" on the inbound wamid before calling the LLM', async () => {
    await dispatchInboundToAiReply(ARGS)
    expect(h.loadAccountMetaCredentials).toHaveBeenCalledWith(
      expect.anything(),
      'acct-1',
    )
    expect(h.sendTypingIndicator).toHaveBeenCalledTimes(1)
    expect(h.sendTypingIndicator).toHaveBeenCalledWith({
      phoneNumberId: 'pn-1',
      accessToken: 'tok',
      messageId: 'wamid.inbound-1',
    })
    // Ordering: the indicator goes out while the customer waits on the
    // model, not after the reply is already generated.
    const typingOrder = h.sendTypingIndicator.mock.invocationCallOrder[0]
    const llmOrder = h.generateReply.mock.invocationCallOrder[0]
    expect(typingOrder).toBeLessThan(llmOrder)
    expect(h.engineSendText).toHaveBeenCalledTimes(1)
  })

  it('still sends the reply when the indicator request fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    h.sendTypingIndicator.mockRejectedValue(new Error('Meta API error: 400'))
    await dispatchInboundToAiReply(ARGS)
    expect(h.generateReply).toHaveBeenCalledTimes(1)
    expect(h.engineSendText).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: 'conv-1', text: 'Hello!' }),
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('typing indicator failed'),
      expect.any(Error),
    )
    warn.mockRestore()
  })

  it('still sends the reply when the WhatsApp credentials cannot be loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    h.loadAccountMetaCredentials.mockRejectedValue(
      new Error('WhatsApp not configured for this account'),
    )
    await dispatchInboundToAiReply(ARGS)
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
    expect(h.engineSendText).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('skips the indicator when no inbound wamid is supplied', async () => {
    const { inboundMessageId: _omit, ...legacyArgs } = ARGS
    void _omit
    await dispatchInboundToAiReply(legacyArgs)
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
    expect(h.loadAccountMetaCredentials).not.toHaveBeenCalled()
    expect(h.engineSendText).toHaveBeenCalledTimes(1)
  })

  it('does not fire when a gate short-circuits before the LLM', async () => {
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: false }))
    await dispatchInboundToAiReply(ARGS)
    expect(h.sendTypingIndicator).not.toHaveBeenCalled()
    expect(h.loadAccountMetaCredentials).not.toHaveBeenCalled()
  })
})

describe('dispatchInboundToAiReply — handoff', () => {
  it('disables auto-reply, writes a summary, and does not send on handoff', async () => {
    h.generateReply.mockResolvedValue({ text: '', handoff: true })
    await dispatchInboundToAiReply(ARGS)
    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.state.rpcCalls).toHaveLength(0)
    expect(h.state.updatePayload).toMatchObject({ ai_autoreply_disabled: true })
    expect(h.state.updatePayload?.ai_handoff_summary).toContain(
      'AI agent handed off',
    )
    // No handoff target configured → conversation left unassigned.
    expect(h.state.updatePayload).not.toHaveProperty('assigned_agent_id')
  })

  it('routes to the configured handoff agent on handoff', async () => {
    h.loadAiConfig.mockResolvedValue(aiConfig({ handoffAgentId: 'agent-7' }))
    h.generateReply.mockResolvedValue({ text: '', handoff: true })
    await dispatchInboundToAiReply(ARGS)
    expect(h.state.updatePayload).toMatchObject({
      ai_autoreply_disabled: true,
      assigned_agent_id: 'agent-7',
    })
  })
})

describe('getNextBookingQueryId (#GYN-001 series)', () => {
  it('starts at #GYN-001 when there are no existing bookings', async () => {
    const mockDb = {
      from: () => ({
        select: () => ({
          eq: () => Promise.resolve({ data: [] }),
        }),
      }),
    } as any

    const nextId = await getNextBookingQueryId(mockDb, 'acc-1')
    expect(nextId).toBe('#GYN-001')
  })

  it('increments sequentially from existing #GYN-00X series', async () => {
    const mockDb = {
      from: () => ({
        select: () => ({
          eq: () =>
            Promise.resolve({
              data: [
                { booking_query_id: '#GYN-001' },
                { booking_query_id: '#GYN-002' },
                { booking_query_id: '#GYN-003' },
              ],
            }),
        }),
      }),
    } as any

    const nextId = await getNextBookingQueryId(mockDb, 'acc-1')
    expect(nextId).toBe('#GYN-004')
  })
})

describe('normalizePreferredDate', () => {
  it('normalizes "kal" to tomorrow with weekday in IST', () => {
    const result = normalizePreferredDate('kal')
    expect(result).toContain('Kal')
    expect(result).toMatch(/\d{1,2}\s+[A-Za-z]+\s+\d{4}/)
  })

  it('normalizes "parso" to day after tomorrow', () => {
    const result = normalizePreferredDate('parso')
    expect(result).toContain('Parso')
  })

  it('passes through specific explicit dates', () => {
    expect(normalizePreferredDate('25 December 2026')).toBe('25 December 2026')
  })
})

describe('Conversation history extraction helpers', () => {
  const sampleMessages = [
    { role: 'user', content: 'Others' },
    { role: 'assistant', content: 'नमस्ते! Gynocci Femtech में आपका स्वागत है।' },
    { role: 'user', content: 'Kanpur se hu' },
    { role: 'user', content: 'Aur mera sperm low hai aur meri wife ke baccha nahi ho rha' },
    { role: 'assistant', content: 'Gynocci में हम प्राकृतिक आयुर्वेदिक उपचार प्रदान करते हैं।' },
    { role: 'user', content: 'Acha to mein to kanpur se hu fir ab mein kya karu' },
    { role: 'assistant', content: 'हम आपको 45 मिनट की ऑनलाइन वीडियो कंसल्टेशन प्रदान कर सकते हैं।' },
    { role: 'user', content: 'Haa kar do' },
    { role: 'assistant', content: 'कृपया अपनी जानकारी दें।' },
    { role: 'user', content: 'Mera naam rajesh hai' },
    { role: 'user', content: '9588233263' },
    { role: 'user', content: '26 saal ka hu mein' },
  ]

  it('extracts city from conversational messages', () => {
    expect(extractCityFromMessages(sampleMessages)).toBe('Kanpur')
    expect(extractCityFromMessages([{ role: 'user', content: 'Hum Bikaner se hain' }])).toBe('Bikaner')
    expect(extractCityFromMessages([{ role: 'user', content: 'City: Jaipur' }])).toBe('Jaipur')
  })

  it('extracts name from conversational messages and answers to booking inquiries', () => {
    expect(extractNameFromMessages(sampleMessages)).toBe('Rajesh')
    expect(extractNameFromMessages([{ role: 'user', content: 'Mera naam Priya Sharma hai ji' }])).toBe('Priya Sharma')

    // Direct answer to booking name inquiry
    const bookingChat = [
      { role: 'assistant', content: 'आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहते हैं, कृपया उनका नाम बताएं?' },
      { role: 'user', content: 'Rauf' },
    ]
    expect(extractNameFromMessages(bookingChat)).toBe('Rauf')

    // "Mere hi naam se kar do" tracing back to earlier name
    const mereNaamChat = [
      { role: 'assistant', content: 'बातचीत शुरू करने से पहले, क्या मैं आपका शुभ नाम जान सकती हूँ?' },
      { role: 'user', content: 'Puneet' },
      { role: 'assistant', content: 'आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहते हैं, कृपया उनका नाम बताएं?' },
      { role: 'user', content: 'Mere hi naam se kar do' },
    ]
    expect(extractNameFromMessages(mereNaamChat)).toBe('Puneet')

    // Does NOT extract non-names when user replies with problems or symptoms
    const nonNameChat1 = [
      { role: 'assistant', content: 'बातचीत शुरू करने से पहले, क्या मैं आपका शुभ नाम जान सकती हूँ? और आप किस शहर से हैं?' },
      { role: 'user', content: 'Baby chahiye' },
    ]
    expect(extractNameFromMessages(nonNameChat1)).toBeNull()

    const nonNameChat2 = [
      { role: 'assistant', content: 'क्या मैं आपका शुभ नाम जान सकती हूँ?' },
      { role: 'user', content: 'Dard hota hai' },
    ]
    expect(extractNameFromMessages(nonNameChat2)).toBeNull()

    const nonNameChat3 = [
      { role: 'assistant', content: 'आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहते हैं, कृपया उनका नाम बताएं?' },
      { role: 'user', content: 'Reports bhej di' },
    ]
    expect(extractNameFromMessages(nonNameChat3)).toBeNull()
  })

  it('extracts age and phone correctly', () => {
    expect(extractAgeFromMessages(sampleMessages)).toBe('26')
    expect(extractPhoneFromMessages(sampleMessages)).toBe('9588233263')
  })

  it('extracts clinical concern from conversation', () => {
    const concern = extractConcernFromMessages(sampleMessages)
    expect(concern).toContain('स्पर्म')
  })

  it('correctly identifies 9 clinic cities vs outside cities', () => {
    expect(isClinicCity('Jaipur')).toBe(true)
    expect(isClinicCity('Delhi')).toBe(true)
    expect(isClinicCity('Lucknow')).toBe(true)
    expect(isClinicCity('Amritsar')).toBe(true)
    expect(isClinicCity('Ludhiana')).toBe(true)
    expect(isClinicCity('Patna')).toBe(true)
    expect(isClinicCity('Ranchi')).toBe(true)
    expect(isClinicCity('Hisar')).toBe(true)
    expect(isClinicCity('Rewari')).toBe(true)

    expect(isClinicCity('Kanpur')).toBe(false)
    expect(isClinicCity('Bikaner')).toBe(false)
    expect(isClinicCity('Mumbai')).toBe(false)
    expect(isClinicCity(null)).toBe(false)
  })

  it('builds English-directive system prompt when customer writes in English', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const prompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      isEnglish: true,
      latestUserMsg: 'Can you talk in english with me',
    })

    expect(prompt).toContain('ACTIVE LANGUAGE DIRECTIVE - ENGLISH REQUIRED')
    expect(prompt).toContain('YOU MUST REPLY ENTIRELY IN POLITE, EMPATHETIC, PROFESSIONAL ENGLISH')
    expect(prompt).toContain('In whose name would you like to book the appointment?')
  })

  it('builds Hindi-directive system prompt with gender-aware addressing', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const femalePrompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      contact: { name: 'Priya' },
      isEnglish: false,
    })

    expect(femalePrompt).toContain("Priya Ma'am")
    expect(femalePrompt).toContain('PATIENT GENDER: FEMALE')
    expect(femalePrompt).toContain('आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहते हैं, कृपया उनका नाम बताएं?')

    const malePrompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      contact: { name: 'Rajesh' },
      isEnglish: false,
    })

    expect(malePrompt).toContain('Rajesh Sir')
    expect(malePrompt).toContain('PATIENT GENDER: MALE')
  })

  it('extracts Surat correctly when user said Surat earlier and naam se later', async () => {
    const { extractCityFromMessages } = await import('./auto-reply')
    const messages = [
      { role: 'user', content: 'Puneet' },
      { role: 'assistant', content: 'नमस्ते! आप किस शहर से हैं?' },
      { role: 'user', content: 'Surat' },
      { role: 'assistant', content: 'आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहते हैं?' },
      { role: 'user', content: 'Meri wife ke naam se kar do' },
    ]
    expect(extractCityFromMessages(messages)).toBe('Surat')
  })

  it('extracts Aligarh when user corrects city from Jaipur to Aligarh', async () => {
    const { extractCityFromMessages } = await import('./auto-reply')
    const messages = [
      { role: 'user', content: 'Jaipur' },
      { role: 'assistant', content: 'बहुत अच्छा!' },
      { role: 'user', content: 'Nahi nahi' },
      { role: 'user', content: 'Mein aligarh se' },
    ]
    expect(extractCityFromMessages(messages)).toBe('Aligarh')
  })

  it('does not extract false positive phrases like naam se or doctor se as city', async () => {
    const { extractCityFromMessages } = await import('./auto-reply')
    const messages = [
      { role: 'user', content: 'Mere naam se kar do' },
      { role: 'user', content: 'Doctor se kab milenge' },
    ]
    expect(extractCityFromMessages(messages)).toBeNull()
  })

  it('enforces mandatory city gating rule in system prompt', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const prompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      isEnglish: false,
    })
    expect(prompt).toContain('MANDATORY CITY GATING RULE')
    expect(prompt).toContain('अपॉइंटमेंट कन्फर्म करने से पहले, कृपया हमें अपना शहर (City) बताएं')
  })

  it('delivers verified clinic card with official Google Maps link when patient asks for location', async () => {
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Jaipur clinic ki location bhejo' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'Yeh rahi location',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const firstCallText = h.engineSendText.mock.calls[0][0].text
    expect(firstCallText).toContain('Gynocci Clinic - जयपुर (Head Office)')
    expect(firstCallText).toContain('https://maps.google.com/?q=Gynocci+Tagore+Nagar+Vaishali+Nagar+Jaipur')
  })

  it('intercepts scanner request and never provides fake links or bank placeholders', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Bhejo scaneer' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'Please pay at https://www.gynocci.com/pay or account [खाता नंबर]',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const callText = h.engineSendText.mock.calls[0][0].text
    expect(callText).not.toContain('gynocci.com/pay')
    expect(callText).not.toContain('[खाता नंबर]')
    expect(callText).toContain('सीनियर Gynocci टीम')
    expect(callText).toContain('₹499')
  })

  it('automatically falls back to record booking from receipt text even if bookingConfirmed tag was missing', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: '15 November 2026 4 baje book kar do' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: '🎉 आपकी बुकिंग सफलतापूर्वक दर्ज कर ली गई है। 🙏\n---\n📋 Booking ID: #GYN-001\n👤 Patient Name: Shikha\n🎂 Age: 24\n📱 Mobile No: 918979608851\n📍 City: Delhi\n🏥 Consultation Type: Video Consultation\n🗓️ Preferred Date & Time: 15 November 2026, 4:00 PM\n🩺 स्वास्थ्य समस्या: PCOD',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null, // Model forgot or truncated the tag!
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const callText = h.engineSendText.mock.calls[0][0].text
    expect(callText).toContain('सफलतापूर्वक दर्ज')
    expect(callText).not.toContain('[[BOOKING_CONFIRMED')
  })

  it('acknowledges inbound report photo/document and invites patient questions warmly', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: '[Patient sent a report photo / image]' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'Ok dekhte hain',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const bubble1 = h.engineSendText.mock.calls[0][0].text
    const bubble3 = h.engineSendText.mock.calls[2][0].text
    expect(bubble1).toContain('साझा की है')
    expect(bubble1).toContain('धन्यवाद')
    expect(bubble3).toContain('क्या जानना चाहते हैं')
  })

  it('enforces doctor identity & credentials rule in system prompt without specific doctor names', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const prompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      isEnglish: false,
    })
    expect(prompt).toContain('DOCTOR IDENTITY, QUALIFICATIONS & CREDENTIALS')
    expect(prompt).toContain('NEVER MENTION OR INVENT SPECIFIC DOCTOR NAMES')
    expect(prompt).toContain('BAMS / आयुर्वेदाचार्य')
  })

  it('responds to doctor name or degree questions with BAMS / Ayurvedacharya panel without personal names', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Doctor ka naam kya hai aur unki degree kya hai?' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'हमारे यहाँ डॉक्टर शर्मा देखते हैं',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const allSent = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(allSent).toContain('BAMS / आयुर्वेदाचार्य')
    expect(allSent).toContain('अनुभव')
    expect(allSent).not.toContain('डॉक्टर शर्मा')
  })

  it('blocks Tuesday clinic booking in closed cities (Delhi, Kolkata, Lucknow, etc.) and responds politely without saving', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Delhi se hu, Tuesday 8 December 2026 ko clinic visit book kar do' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: '🎉 आपकी बुकिंग सफलतापूर्वक दर्ज कर ली गई है।',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: {
        patient_name: 'Priya',
        city: 'Delhi',
        preferred_date: '8 December 2026',
        preferred_time: '11:00 AM',
        consultation_type: 'clinic_visit',
        clinic_location: 'Delhi',
      },
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const allSent = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(allSent).toContain('Delhi Clinic')
    expect(allSent).toContain('बंद रहता है')
    expect(allSent).not.toContain('सफलतापूर्वक दर्ज')
  })

  it('allows Tuesday booking in Hisar and Jaipur since both clinics are open all 7 days', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Jaipur clinic me Tuesday 8 December 2026 11:00 AM book kar do' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: '🎉 बधाई हो Priya जी! आपकी Booking सफलतापूर्वक दर्ज कर ली गई है।',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: {
        patient_name: 'Priya',
        city: 'Jaipur',
        preferred_date: '8 December 2026',
        preferred_time: '11:00 AM',
        consultation_type: 'clinic_visit',
        clinic_location: 'Jaipur',
      },
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    const allSent = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(allSent).toContain('सफलतापूर्वक दर्ज')
  })

  it('instructs natural simple Hindi with Hinglish words and Tuesday closure rules in system prompt', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const prompt = buildSystemPrompt({
      userPrompt: null,
      mode: 'auto_reply',
      isEnglish: false,
    })
    expect(prompt).toContain('SIMPLE NATURAL HINDI + HINGLISH/ENGLISH WORDS RULE')
    expect(prompt).toContain('STRICT TUESDAY CLINIC CLOSURE RULE')
    expect(prompt).toContain('Kolkata, Amritsar, Delhi, Rewari, Ludhiana, Patna, Ranchi, Lucknow')
    expect(prompt).toContain('Hisar** and **Jaipur')
  })

  it('reconciles patient weekday request like Budhwar when model hallucinates Tuesday date', () => {
    const sundayIST = new Date('2026-12-06T12:00:00+05:30')
    const corrected = reconcileRequestedWeekdayDate(
      [{ role: 'user', content: 'budhwar ko book kr do Patna clinic me' }],
      '8 December 2026', // Tuesday (wrong!)
      sundayIST,
    )
    expect(corrected).toBe('9 December 2026 (Wednesday)')
  })

  it('consolidates post-booking confirmation into at most 2 clean bubbles without duplicates or [आपने पहले बताया था] leak', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Patna se hu, pcod problem hai, Gulshan 40, budhwar ko clinic visit book kr do' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text:
        'आपका नाम "Gulshan" और उम्र "40" है। अब मैं आपके अपॉइंटमेंट की बुकिंग कर रही हूँ।\n\n' +
        '🎉 बधाई हो Gulshan जी! आपकी Booking सफलतापूर्वक दर्ज कर ली गई है। 🙏\n---\n' +
        '📋 Booking ID: #GYN-001\n👤 Patient Name: Gulshan\n🎂 Age: 40\n📍 City: Patna\n🏥 Consultation Type: Clinic Visit - (Patna Clinic)\n🗓️ Preferred Date & Time: 6 दिसंबर 2026, सुबह 11:00 बजे\n🩺 स्वास्थ्य समस्या: [आपने पहले बताया था]\n---\n' +
        'आपकी डिटेल्स हमारी 5 Senior Doctors की टीम के साथ शेयर कर दी गई हैं। 🙏\n---\n' +
        'Clinic Visit के लिए आपको अभी online कोई भी payment नहीं करनी है! सीधे Clinic counter पर ही देनी होगी। ✨\n---\n' +
        'Clinic पर हमारे Senior Doctors आपकी Nadi Parikshan करेंगे।\n---\n' +
        'हमारी Senior Gynocci टीम जल्द ही आपसे call पर बात करेगी। 🙏',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: {
        booking_query_id: '#GYN-001',
        patient_name: 'Gulshan',
        city: 'Patna',
        age: '40',
        preferred_date: '9 December 2026',
        preferred_time: '11:00 AM',
        health_concern: '[आपने पहले बताया था]',
        consultation_type: 'clinic_visit',
        clinic_location: 'Patna',
      },
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    expect(h.engineSendText.mock.calls.length).toBeLessThanOrEqual(2)
    const allSent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
    expect(allSent).not.toContain('[आपने पहले बताया था]')
    expect(allSent).not.toContain('बुकिंग कर रही हूँ')
    expect(allSent).toContain('PCOD')
    expect(allSent).toContain('5 Senior Doctors')
    expect(allSent).toContain('Clinic counter')
  })

  it('does NOT send medical report thank-you for personal/non-medical photos or videos', async () => {
    // 1. Personal photo classified as non-medical by Vision
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: '[Patient sent a photo / image]' },
    ])
    h.classifyInboundImageReport.mockResolvedValue({
      evaluated: true,
      isMedicalReport: false,
      category: 'personal_photo',
      briefDescription: 'woman portrait photo',
    })
    h.generateReply.mockResolvedValue({
      text: 'Ok',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply({
      ...ARGS,
      inboundContentType: 'image',
      inboundMediaUrl: 'https://example.com/selfie.jpg',
    })

    const photoReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(photoReply).not.toContain('अपनी Report / details साझा की है')
    expect(photoReply).toContain('Medical Report नहीं लग रही है')

    // 2. Video attachment
    h.engineSendText.mockClear()
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: '[Patient sent a video]' },
    ])
    await dispatchInboundToAiReply({
      ...ARGS,
      inboundContentType: 'video',
      inboundMediaUrl: 'https://example.com/clip.mp4',
    })
    const videoReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(videoReply).not.toContain('अपनी Report / details साझा की है')
    expect(videoReply).toContain('video मिला है')
  })

  it('sends medical report acknowledgment when Vision verifies image is a real medical report', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: '[Patient sent a photo / image]' },
    ])
    h.classifyInboundImageReport.mockResolvedValue({
      evaluated: true,
      isMedicalReport: true,
      category: 'medical_report',
      briefDescription: 'pelvic ultrasound scan report',
    })
    h.generateReply.mockResolvedValue({
      text: 'Ok',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply({
      ...ARGS,
      inboundContentType: 'image',
      inboundMediaUrl: 'https://example.com/usg-report.jpg',
    })

    const reportReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(reportReply).toContain('आपने जो हमारे साथ अपनी Report / details साझा की है')
  })

  it('prevents duplicate re-booking once booked and updates existing booking only on modification request', async () => {
    const existing = {
      id: 'booking-uuid-42',
      booking_query_id: '#GYN-042',
      patient_name: 'Anjali',
      phone: '9876543210',
      city: 'Patna',
      preferred_date: '9 December 2026 (Wednesday)',
      preferred_time: '11:00 AM',
      health_concern: 'PCOD',
      consultation_type: 'clinic_visit',
      clinic_location: 'Patna Clinic',
      notes: 'Age: 28',
      status: 'confirmed',
    }

    // 1. Follow-up question with no modification intent: must block duplicate booking
    h.engineSendText.mockClear()
    h.state.existingBooking = existing
    h.state.bookingInserts = []
    h.state.bookingUpdates = []
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Doctor report kab tak dekhenge?' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: '🎉 बधाई हो Anjali जी! आपकी Booking सफलतापूर्वक दर्ज कर ली गई है।\n📋 Booking ID: #GYN-043',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: {
        booking_query_id: '#GYN-043',
        patient_name: 'Anjali',
        city: 'Patna',
        preferred_date: '10 December 2026',
        consultation_type: 'clinic_visit',
      },
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.state.bookingInserts).toHaveLength(0)
    expect(h.state.bookingUpdates).toHaveLength(0)
    expect(h.engineSendText.mock.calls.length).toBeLessThanOrEqual(1)
    const nonModReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(nonModReply).toContain('#GYN-042')
    expect(nonModReply).toContain('पहले से कन्फर्म है')
    expect(nonModReply).not.toContain('change करवानी हो तो बताइए')
    expect(nonModReply).not.toContain('#GYN-043')

    // 2. Explicit modification request ("date change... location Jaipur kar do"): updates existing booking in-place
    h.engineSendText.mockClear()
    h.state.existingBooking = existing
    h.state.bookingInserts = []
    h.state.bookingUpdates = []
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Meri booking date change krke 10 December 2026 aur clinic location Jaipur kar do' },
    ])
    h.generateReply.mockResolvedValue({
      text: 'Details update ki ja rahi hain',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.state.bookingInserts).toHaveLength(0)
    expect(h.state.bookingUpdates).toHaveLength(1)
    expect(h.state.bookingUpdates[0].id).toBe('booking-uuid-42')
    expect(h.state.bookingUpdates[0].payload.city).toBe('Jaipur')
    expect(h.state.bookingUpdates[0].payload.preferred_date).toBe('10 December 2026 (Thursday)')
    const modReply = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
    expect(modReply).toContain('#GYN-042')
    expect(modReply).toContain('Update कर दी गई हैं')
    expect(modReply).toContain('Jaipur')
  })

  it('asks which clinic city patient wants first before sending clinic location, then sends exact clinic card', async () => {
    // 1. User asks for location without naming a city (even if contact has earlier city history)
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'clinic location bhejo' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'Clinic location',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    const askCityReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(askCityReply).toContain('किस Clinic की Location / Address चाहते हैं')
    expect(askCityReply).not.toContain('maps.google.com')

    // 2. Patient replies with specific clinic city -> immediately sends that clinic card
    h.engineSendText.mockClear()
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'clinic location bhejo' },
      { role: 'assistant', content: askCityReply },
      { role: 'user', content: 'Patna' },
    ])

    await dispatchInboundToAiReply(ARGS)

    const patnaReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(patnaReply).toContain('पटना')
    expect(patnaReply).toContain('https://maps.google.com/?q=Gynocci+Kankarbagh+Main+Road+Patna')
  })

  it('refuses to prescribe medicines or Ayurvedic herbs politely due to legal & body-type policy', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'PCOD thik karne ke liye kaunsi dawai ya jadibuti lu? naam batao' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'Aap Ashwagandha aur Shatavari churna le sakti hain',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    const medReply = h.engineSendText.mock.calls.map((c) => c[0].text).join(' ')
    expect(medReply).not.toContain('Ashwagandha')
    expect(medReply).not.toContain('Shatavari')
    expect(medReply).toContain('बिना Doctor से Consult किए')
    expect(medReply).toContain('legally')
    expect(medReply).toContain('Body Type')
  })

  it('corrects hallucinated weekday names in booking receipt dates (e.g. 8 December 2026 (शुक्रवार) -> Tuesday)', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Gurgaon se hu, Saqulain 24, tomorrow 1:30 PM online video consultation book kar do' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text:
        '🎉 बधाई हो साकुलैन अहमद जी! आपकी Appointment Booking सफलतापूर्वक दर्ज कर ली गई है। 🙏\n' +
        '📋 Booking ID: #GYN-001\n👤 Patient Name: साकुलैन अहमद\n🎂 Age: 24\n📍 City: Gurgaon\n' +
        '🏥 Consultation Type: Online Video Consultation (45 Min Dedicated Session)\n' +
        '🗓️ Preferred Date & Time: 8 December 2026 (शुक्रवार) 1:30 PM\n' +
        '🩺 स्वास्थ्य समस्या: स्पर्म काउंट की समस्या',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: {
        booking_query_id: '#GYN-001',
        patient_name: 'साकुलैन अहमद',
        city: 'Gurgaon',
        age: '24',
        preferred_date: '8 December 2026 (शुक्रवार)',
        preferred_time: '1:30 PM',
        health_concern: 'स्पर्म काउंट की समस्या',
        consultation_type: 'video_consultation',
      },
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    expect(h.engineSendText.mock.calls.length).toBeLessThanOrEqual(2)
    const sent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
    expect(sent).not.toContain('शुक्रवार')
    expect(sent).toContain('8 December 2026 (Tuesday)')
  })

  it('suppresses duplicate burst messages like "2 baje tak" sent seconds after booking confirmation', async () => {
    h.engineSendText.mockClear()
    h.state.existingBooking = {
      id: 'booking-uuid-320',
      booking_query_id: '#GYN-320',
      patient_name: 'Saqulain Ahmad',
      city: 'Gurgaon',
      preferred_date: '8 December 2026 (Tuesday)',
      preferred_time: '1:30 PM',
      consultation_type: 'video_consultation',
      status: 'confirmed',
      created_at: new Date().toISOString(),
    }
    h.state.bookingUpdates = []
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'tomorrow 1.30 ke baad' },
      { role: 'user', content: '2 baje tak' },
    ])

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).not.toHaveBeenCalled()
    expect(h.state.bookingUpdates).toHaveLength(1)
    expect(h.state.bookingUpdates[0].payload.preferred_time).toContain('2 baje tak')
  })

  it('greets first on Turn-1 Meta Ad location tap (e.g. Lucknow), confirms clinic, and asks health problem before pitching booking', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 0 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Lucknow' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text: 'आपका शहर लखनऊ है! बहुत अच्छा!\n---\nक्या आप लखनऊ में हमारे क्लिनिक में विज़िट करना चाहेंगे या ऑनलाइन परामर्श?',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    expect(h.engineSendText.mock.calls.length).toBeLessThanOrEqual(2)
    const sent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
    expect(sent).toContain('नमस्ते! Gynocci Femtech में आपका स्वागत है।')
    expect(sent).toContain('Lucknow में हमारा Gynocci Clinic मौजूद है')
    expect(sent).toContain('समस्या')
  })

  it('caps multi-part replies at 3 WhatsApp bubbles max, cleans markdown video links, and collapses duplicate booking questions', async () => {
    h.engineSendText.mockClear()
    h.state.conv = { assigned_agent_id: null, ai_autoreply_disabled: false, ai_reply_count: 1 }
    h.loadAiConfig.mockResolvedValue(aiConfig({ autoReplyEnabled: true, systemPrompt: null }))
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'सफेद पानी की समस्या है' },
      { role: 'assistant', content: 'नमस्ते! Gynocci Femtech में आपका स्वागत है।' },
      { role: 'user', content: '2 saal se ho raha hai' },
    ])
    h.retrieveKnowledge.mockResolvedValue([])
    h.generateReply.mockResolvedValue({
      text:
        'सफेद पानी की समस्या एक आम समस्या है।\n---\n' +
        'हम आपको सबसे उपयुक्त आयुर्वेदिक उपचार देंगे। 🌸\n---\n' +
        'आप इस वीडियो को देख सकते हैं: [सफेद पानी की समस्या (Leucorrhoea)](https://www.youtube.com/shorts/IDx6reRUI_o).\n---\n' +
        'क्या आप इस समस्या के लिए अपॉइंटमेंट बुक करवाना चाहेंगी?\n---\n' +
        'अगर हाँ, तो आप एक बार अपना अपॉइंटमेंट बुक करा सकते हैं। ✨\n---\n' +
        'आप किसके नाम से अपॉइंटमेंट बुक करवाना चाहेंगी, कृपया उनका नाम बताएं?',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply(ARGS)

    expect(h.engineSendText).toHaveBeenCalled()
    expect(h.engineSendText.mock.calls.length).toBeLessThanOrEqual(3)
    const sent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
    expect(sent).not.toContain('](https://')
    expect(sent).toContain('https://www.youtube.com/shorts/IDx6reRUI_o')
    expect(sent).toContain('किसके नाम से अपॉइंटमेंट')
    expect(sent).not.toContain('अगर हाँ, तो आप एक बार अपना अपॉइंटमेंट बुक करा सकते हैं')
  })

  it('keeps an identical large static prompt prefix across different patients for LLM prompt caching', async () => {
    const { buildSystemPrompt } = await import('./defaults')
    const sharedBusinessPrompt = 'Gynocci custom instructions '.repeat(400)

    const p1 = buildSystemPrompt({
      userPrompt: sharedBusinessPrompt,
      mode: 'auto_reply',
      contact: { name: 'Priya', city: 'Jaipur' },
      latestUserMsg: 'Mujhe PCOD ki samasya hai',
      knowledge: ['Clinic opens at 10 AM'],
    })

    const p2 = buildSystemPrompt({
      userPrompt: sharedBusinessPrompt,
      mode: 'auto_reply',
      contact: { name: 'Rajesh', city: 'Lucknow' },
      latestUserMsg: 'Fees kitni hai?',
      knowledge: ['Registration fee is 499'],
    })

    let commonPrefixLen = 0
    while (commonPrefixLen < p1.length && commonPrefixLen < p2.length && p1[commonPrefixLen] === p2[commonPrefixLen]) {
      commonPrefixLen++
    }

    // Static rules + full userPrompt must sit at the front so OpenAI prompt caching (>=1024 tokens) hits
    expect(commonPrefixLen).toBeGreaterThan(20000)
    expect(p1).toContain(sharedBusinessPrompt.trim())
    expect(p1).toContain('Clinic opens at 10 AM')
    expect(p2).toContain('Registration fee is 499')
  })

  it('resolves "Kl" shorthand accurately in IST and blocks LLM Tuesday hallucination when tomorrow is not Tuesday', async () => {
    const { parseCalendarDateIST, isDateOnTuesday } = await import('./clinics')
    // Friday 18 Dec 2026 IST -> "Kl" MUST be Saturday 19 Dec 2026 (NOT Tuesday 22 Dec)
    const friDec18 = new Date('2026-12-18T17:30:00Z') // 23:00 IST on 18 Dec
    const resolvedSat = parseCalendarDateIST('Kl', friDec18)
    expect(resolvedSat?.getFullYear()).toBe(2026)
    expect(resolvedSat?.getMonth()).toBe(11)
    expect(resolvedSat?.getDate()).toBe(19)
    expect(resolvedSat?.getDay()).toBe(6) // Saturday
    expect(isDateOnTuesday('Kl', friDec18)).toBe(false)

    // Monday 21 Dec 2026 IST -> "Kl" IS Tuesday 22 Dec 2026
    const monDec21 = new Date('2026-12-21T10:00:00Z')
    expect(isDateOnTuesday('Kl', monDec21)).toBe(true)

    // Simulate Friday 18 Dec 2026 where LLM falsely claims "कल मंगलवार (22 दिसंबर) को हमारा Clinic बंद रहेगा"
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(friDec18)
    try {
      h.buildConversationContext.mockResolvedValue([
        { role: 'user', content: 'Lucknow se hu, PCOD problem hai' },
        { role: 'assistant', content: 'अब आप बुकिंग के लिए किस दिन और समय (सुबह 10:00 से शाम 6:30 के बीच) में Consultation लेना चाहेंगी?' },
        { role: 'user', content: 'Kl' },
      ])
      h.generateReply.mockResolvedValue({
        text: 'माफ़ कीजिए जी, कल मंगलवार (22 दिसंबर) को हमारा Clinic बंद रहेगा। 🙏 आप बुधवार (23 दिसंबर) या किसी अन्य दिन का समय बताएं।',
        handoff: false,
        usage: null,
        contactUpdate: null,
        bookingConfirmed: null,
      })

      await dispatchInboundToAiReply({ ...ARGS, accountId: 'acct-kl-guard-1' })

      expect(h.engineSendText).toHaveBeenCalled()
      const sent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
      expect(sent).not.toContain('मंगलवार (22 दिसंबर)')
      expect(sent).toContain('19 December 2026 (Saturday)')
    } finally {
      vi.useRealTimers()
    }
  })

  it('sends polite Tuesday-closed + next-day Wednesday pitch when patient writes "Kl" on a Monday in a closed city', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    vi.setSystemTime(new Date('2026-12-21T10:00:00Z')) // Monday 21 Dec 2026 IST -> Kl = Tuesday 22 Dec
    try {
      h.buildConversationContext.mockResolvedValue([
        { role: 'user', content: 'Lucknow se hu, PCOD problem hai' },
        { role: 'assistant', content: 'अब आप बुकिंग के लिए किस दिन और समय में Consultation लेना चाहेंगी?' },
        { role: 'user', content: 'Kl' },
      ])
      h.generateReply.mockResolvedValue({
        text: 'जी आपका अपॉइंटमेंट कल मंगलवार 22 दिसंबर को कन्फर्म है।',
        handoff: false,
        usage: null,
        contactUpdate: null,
        bookingConfirmed: null,
      })

      await dispatchInboundToAiReply({ ...ARGS, accountId: 'acct-kl-guard-2' })

      expect(h.engineSendText).toHaveBeenCalled()
      const sent = h.engineSendText.mock.calls.map((c) => c[0].text).join('\n')
      expect(sent).toContain('मंगलवार')
      expect(sent).toContain('बंद रहता है')
      expect(sent).toContain('बुधवार (23 December 2026)')
    } finally {
      vi.useRealTimers()
    }
  })

  it('saves booking to DB even when AI outputs "अपॉइंटमेंट विवरण इस प्रकार है" without Booking ID or BOOKING_CONFIRMED tag', async () => {
    h.state.bookingInserts = []
    h.buildConversationContext.mockResolvedValue([
      { role: 'user', content: 'Lucknow se hu, Anita Bharati, 9140365912, conceiving issue hai' },
      { role: 'assistant', content: 'किस समय क्लिनिक आना चाहेंगी?' },
      { role: 'user', content: '12-1pm' },
    ])
    h.generateReply.mockResolvedValue({
      text:
        'बहुत अच्छे! आपकी अपॉइंटमेंट रविवार (13 दिसंबर) को दोपहर 12:00 बजे से 1:00 बजे के बीच के लिए बुक कर दी गई है। 🎉\n' +
        '📋 अपॉइंटमेंट विवरण इस प्रकार है:\n' +
        '👤 Patient Name: Anita Bharati\n' +
        '📱 Mobile No: 9140365912\n' +
        '📍 City: Lucknow\n' +
        '🏥 Consultation Type: Clinic Visit\n' +
        '🗓️ Preferred Date & Time: 13 December 2026 (Sunday), 12:00 PM\n' +
        '🩺 स्वास्थ्य समस्या: गर्भधारण न होना / इनफर्टिलिटी',
      handoff: false,
      usage: null,
      contactUpdate: null,
      bookingConfirmed: null,
    })

    await dispatchInboundToAiReply({ ...ARGS, accountId: 'acct-receipt-anita' })

    expect(h.state.bookingInserts).toHaveLength(1)
    expect(h.state.bookingInserts[0]).toMatchObject({
      patient_name: 'Anita Bharati',
      phone: '9140365912',
      city: 'Lucknow',
      consultation_type: 'clinic_visit',
    })
  })
})
