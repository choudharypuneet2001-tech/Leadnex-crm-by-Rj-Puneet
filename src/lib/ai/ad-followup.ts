import { supabaseAdmin } from './admin-client'
import { isEnglishMessage } from './query'
import { engineSendText } from '@/lib/flows/meta-send'
import {
  hasBookingDetailsIntent,
  hasClinicVisitOrLocationIntent,
  hasPatientSharedHealthDetails,
  isMetaAdButtonAutoMessage,
} from '@/lib/analytics/lead-intent-analyzer'

/** Wait 15 minutes after the AI greeting before nudging a silent Ad-click lead. */
export const AD_FOLLOWUP_DELAY_MS = 15 * 60 * 1000
/** Never send free-form session messages close to or past Meta's 24h customer window. */
export const AD_FOLLOWUP_MAX_WINDOW_MS = 20 * 60 * 60 * 1000

export const AD_FOLLOWUP_MARKER_HI = 'आप अपनी स्वास्थ्य समस्या हमें बेझिझक बता सकते हैं'
export const AD_FOLLOWUP_MARKER_EN = 'please feel free to share your health concern'

export const AD_FOLLOWUP_HINDI =
  `नमस्ते! आपने थोड़ी देर पहले हमारे Ad पर message किया था — ${AD_FOLLOWUP_MARKER_HI}, ताकि हमारी टीम आपकी problem हमारे 5 Senior Doctors के साथ share करके आपको सही मार्गदर्शन दे सके। 🙏\n\n` +
  'कृपया बताइए, आपको क्या दिक्कत आ रही है और यह कब से है? 🌸'

export const AD_FOLLOWUP_ENGLISH =
  `Hello! Thank you for reaching out from our Ad earlier — ${AD_FOLLOWUP_MARKER_EN} so our medical team can discuss it with our 5 Senior Doctors and guide you properly. 🙏\n\n` +
  'Could you please share what health concern you are experiencing and since when? 🌸'

export interface FollowupCandidateMessage {
  sender_type: 'customer' | 'bot' | 'agent' | string
  content_type?: string | null
  content_text?: string | null
  created_at: string
}

export interface FollowupEligibilityInput {
  conversation: {
    assigned_agent_id?: string | null
    ai_autoreply_disabled?: boolean | null
    last_message_at?: string | null
  }
  contact?: {
    ad_name?: string | null
    ad_body?: string | null
  } | null
  messages: FollowupCandidateMessage[]
  hasBooking: boolean
  isBlocked: boolean
  nowMs?: number
}

export interface FollowupEligibilityResult {
  eligible: boolean
  isEnglish: boolean
  reason?: string
}

/**
 * Pure predicate deciding whether a conversation qualifies for the automatic
 * 15-minute follow-up nudge after an Ad click / greeting with zero patient reply.
 */
export function isEligibleForAdFollowup(
  input: FollowupEligibilityInput,
): FollowupEligibilityResult {
  const { conversation, contact, messages, hasBooking, isBlocked } = input
  const nowMs = input.nowMs ?? Date.now()

  if (conversation.assigned_agent_id) {
    return { eligible: false, isEnglish: false, reason: 'human_assigned' }
  }
  if (conversation.ai_autoreply_disabled) {
    return { eligible: false, isEnglish: false, reason: 'ai_disabled' }
  }
  if (hasBooking) {
    return { eligible: false, isEnglish: false, reason: 'already_booked' }
  }
  if (isBlocked) {
    return { eligible: false, isEnglish: false, reason: 'contact_blocked' }
  }
  if (!messages || messages.length < 2) {
    return { eligible: false, isEnglish: false, reason: 'insufficient_messages' }
  }

  const customerMsgs = messages.filter((m) => m.sender_type === 'customer')
  const botMsgs = messages.filter((m) => m.sender_type === 'bot')
  const agentMsgs = messages.filter((m) => m.sender_type === 'agent')

  // Only nudge leads who sent exactly 1 inbound message and stopped after AI greeted them
  if (customerMsgs.length !== 1) {
    return { eligible: false, isEnglish: false, reason: 'customer_already_replied' }
  }
  if (agentMsgs.length > 0) {
    return { eligible: false, isEnglish: false, reason: 'agent_already_replied' }
  }
  if (botMsgs.length === 0) {
    return { eligible: false, isEnglish: false, reason: 'no_bot_greeting' }
  }

  // Never send twice in the same thread
  const alreadySentNudge = botMsgs.some(
    (m) =>
      (m.content_text || '').includes(AD_FOLLOWUP_MARKER_HI) ||
      (m.content_text || '').toLowerCase().includes(AD_FOLLOWUP_MARKER_EN),
  )
  if (alreadySentNudge) {
    return { eligible: false, isEnglish: false, reason: 'followup_already_sent' }
  }

  const firstMsg = customerMsgs[0]
  if (firstMsg.content_type === 'image' || firstMsg.content_type === 'document') {
    return { eligible: false, isEnglish: false, reason: 'patient_sent_media' }
  }

  const firstText = (firstMsg.content_text || '').trim()
  const isPresetOrGreeting = isMetaAdButtonAutoMessage(
    firstText,
    contact?.ad_name,
    contact?.ad_body,
  )

  if (!isPresetOrGreeting) {
    const sharedDetails =
      hasPatientSharedHealthDetails(null, firstText, contact?.ad_name, contact?.ad_body) ||
      hasClinicVisitOrLocationIntent(firstText) ||
      hasBookingDetailsIntent(firstText)
    if (sharedDetails || firstText.length > 60) {
      return { eligible: false, isEnglish: false, reason: 'already_shared_details' }
    }
  }

  const lastMessage = messages[messages.length - 1]
  // Only follow up if the bot had the last word (customer did not already reply after bot)
  if (lastMessage.sender_type !== 'bot') {
    return { eligible: false, isEnglish: false, reason: 'last_sender_not_bot' }
  }

  const lastMsgMs = Date.parse(lastMessage.created_at || conversation.last_message_at || '')
  if (!Number.isFinite(lastMsgMs)) {
    return { eligible: false, isEnglish: false, reason: 'invalid_timestamp' }
  }

  const elapsedMs = nowMs - lastMsgMs
  if (elapsedMs < AD_FOLLOWUP_DELAY_MS) {
    return { eligible: false, isEnglish: false, reason: 'within_wait_window' }
  }
  if (elapsedMs > AD_FOLLOWUP_MAX_WINDOW_MS) {
    return { eligible: false, isEnglish: false, reason: 'outside_24h_window' }
  }

  return {
    eligible: true,
    isEnglish: isEnglishMessage(firstText),
  }
}

/**
 * Sweeps active AI accounts for silent Ad-click / greeting-only leads whose AI greeting
 * went unanswered for >= 15 minutes (and <= 20h) and sends 1 warm follow-up message.
 */
export async function runPendingAdFollowups(opts: { limitPerAccount?: number } = {}): Promise<{
  checked: number
  sent: number
}> {
  const limitPerAccount = opts.limitPerAccount ?? 25
  const db = supabaseAdmin()
  const nowMs = Date.now()
  const cutoffLatestIso = new Date(nowMs - AD_FOLLOWUP_DELAY_MS).toISOString()
  const cutoffEarliestIso = new Date(nowMs - AD_FOLLOWUP_MAX_WINDOW_MS).toISOString()

  let checked = 0
  let sent = 0

  try {
    const { data: activeConfigs, error: cfgErr } = await db
      .from('ai_config')
      .select('account_id')
      .eq('is_active', true)
      .eq('auto_reply_enabled', true)

    if (cfgErr || !activeConfigs || activeConfigs.length === 0) {
      return { checked: 0, sent: 0 }
    }

    const accountIds = Array.from(new Set(activeConfigs.map((c) => c.account_id).filter(Boolean)))

    for (const accountId of accountIds) {
      const { data: waCfg } = await db
        .from('whatsapp_config')
        .select('user_id')
        .eq('account_id', accountId)
        .limit(1)
        .maybeSingle()

      const senderUserId = waCfg?.user_id
      if (!senderUserId) continue

      const { data: candidateConvs } = await db
        .from('conversations')
        .select('id, contact_id, assigned_agent_id, ai_autoreply_disabled, last_message_at')
        .eq('account_id', accountId)
        .is('assigned_agent_id', null)
        .eq('ai_autoreply_disabled', false)
        .lte('last_message_at', cutoffLatestIso)
        .gte('last_message_at', cutoffEarliestIso)
        .order('last_message_at', { ascending: false })
        .limit(limitPerAccount)

      if (!candidateConvs || candidateConvs.length === 0) continue

      const contactIds = Array.from(new Set(candidateConvs.map((c) => c.contact_id).filter(Boolean)))
      const [contactsRes, bookingsRes, blockedRes] = await Promise.all([
        db
          .from('contacts')
          .select('id, ad_name, ad_body')
          .in('id', contactIds),
        db
          .from('bookings')
          .select('contact_id')
          .eq('account_id', accountId)
          .in('contact_id', contactIds)
          .neq('status', 'cancelled'),
        db
          .from('blocked_contacts')
          .select('contact_id')
          .eq('account_id', accountId)
          .in('contact_id', contactIds),
      ])

      const contactById = new Map(
        (contactsRes.data || []).map((c) => [c.id, c]),
      )
      const bookedContactIds = new Set(
        (bookingsRes.data || []).map((b) => b.contact_id).filter(Boolean),
      )
      const blockedContactIds = new Set(
        (blockedRes.data || []).map((b) => b.contact_id).filter(Boolean),
      )

      for (const conv of candidateConvs) {
        checked++
        const { data: convMsgs } = await db
          .from('messages')
          .select('sender_type, content_type, content_text, created_at')
          .eq('conversation_id', conv.id)
          .order('created_at', { ascending: true })
          .limit(20)

        const eligibility = isEligibleForAdFollowup({
          conversation: conv,
          contact: contactById.get(conv.contact_id) || null,
          messages: (convMsgs || []) as FollowupCandidateMessage[],
          hasBooking: bookedContactIds.has(conv.contact_id),
          isBlocked: blockedContactIds.has(conv.contact_id),
          nowMs,
        })

        if (!eligibility.eligible) continue

        try {
          const text = eligibility.isEnglish ? AD_FOLLOWUP_ENGLISH : AD_FOLLOWUP_HINDI
          await engineSendText({
            accountId,
            userId: senderUserId,
            conversationId: conv.id,
            contactId: conv.contact_id,
            text,
            aiGenerated: true,
          })
          sent++
          console.log(
            `[ai ad-followup] sent 15m follow-up nudge to contact ${conv.contact_id} (conv ${conv.id})`,
          )
        } catch (sendErr) {
          console.warn(
            `[ai ad-followup] failed sending nudge to conv ${conv.id}:`,
            sendErr instanceof Error ? sendErr.message : sendErr,
          )
        }
      }
    }
  } catch (err) {
    console.error('[ai ad-followup] sweep failed:', err)
  }

  return { checked, sent }
}
