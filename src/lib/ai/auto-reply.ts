import { supabaseAdmin } from './admin-client'
import { loadAiConfig } from './config'
import { buildConversationContext } from './context'
import { retrieveKnowledge } from './knowledge'
import { generateReply } from './generate'
import { buildSystemPrompt } from './defaults'
import { buildHandoffSummary } from './handoff'
import { logAiUsage } from './usage'
import {
  latestUserMessage,
  isGreetingOrAdClick,
  cleanDisplayName,
  isEnglishMessage,
  isLikelyFemaleName,
  detectRequestedLanguage,
  resolveConversationLanguage,
  isValidIndianPersonName,
  type DetectedLanguage,
} from './query'
import {
  engineSendText,
  loadAccountMetaCredentials,
} from '@/lib/flows/meta-send'
import { sendTypingIndicator } from '@/lib/whatsapp/meta-api'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { splitIntoWhatsAppChunks } from './split-messages'
import {
  GYNOCCI_CLINICS,
  findClinicByCity,
  formatClinicCard,
  formatAllClinicsList,
  formatNoClinicCityMessage,
  isTuesdayClosedCity,
  isDateOnTuesday,
  formatTuesdayClosedMessage,
  parseCalendarDateIST,
  extractWeekdayFromText,
  resolveUpcomingWeekdayIST,
  formatISTDateWithWeekday,
  parseExplicitNumericOrMonthDateIST,
  fixExplicitDateWeekdaysIST,
} from './clinics'
import { getManagedDiseaseVideos } from './disease-video-links'
import { classifyInboundImageReport } from './vision'
import { hasPatientSharedHealthDetails } from '@/lib/analytics/lead-intent-analyzer'

interface DispatchArgs {
  /** Tenancy key — drives config, contact, and whatsapp_config lookups. */
  accountId: string
  conversationId: string
  contactId: string
  /** The account's WhatsApp config owner, used for the outbound send's
   *  audit columns (mirrors how the flow runner passes it through). */
  configOwnerUserId: string
  /** Meta's wamid of the customer message we're replying to. When set,
   *  a typing indicator (which also marks it read) is shown while the
   *  reply is generated. Optional so older callers keep working. */
  inboundMessageId?: string
  /** True when inbound was triggered from an ad referral */
  isAdReferral?: boolean
  /** Exact WhatsApp message type when dispatched from webhook (text/image/video/document/etc.) */
  inboundContentType?: string
  /** Media URL (Supabase chat-media or proxy URL) for inbound image/video/document */
  inboundMediaUrl?: string
  /** MIME type of the inbound attachment */
  inboundMediaType?: string
  /** Caption accompanying an inbound image/video/document, if any */
  inboundCaption?: string
}

/**
 * AI auto-reply for a freshly-arrived inbound message.
 *
 * Invoked from the WhatsApp webhook's `after()` block, only when no
 * deterministic flow consumed the message (flows win). Mirrors the flow
 * runner's contract: it owns its try/catch and NEVER throws — a failing
 * or slow LLM call must not affect the webhook's 200 to Meta.
 *
 * Eligibility gates (any → silent no-op):
 *   - AI off / auto-reply disabled for the account
 *   - a human agent is assigned (they own the thread)
 *   - auto-reply was disabled for this conversation (prior handoff)
 *   - the per-conversation reply cap is reached
 *   - there's nothing to reply to
 *
 * The 24h WhatsApp session window is inherently open here — we're
 * reacting to a customer message that just landed — so no separate
 * window check is needed.
 */
export async function dispatchInboundToAiReply(
  args: DispatchArgs,
): Promise<void> {
  const {
    accountId,
    conversationId,
    contactId,
    configOwnerUserId,
    inboundMessageId,
    inboundContentType,
    inboundMediaUrl,
    inboundMediaType,
    inboundCaption,
  } = args

  try {
    const db = supabaseAdmin()

    const config = await loadAiConfig(db, accountId)
    if (!config || !config.autoReplyEnabled) return

    // Rapid-message burst debounce:
    // When a customer sends 2-3 short messages back-to-back (e.g. within ~1.2s),
    // wait briefly so older webhooks yield to the latest message, which responds
    // to the full accumulated context in a single, coherent turn.
    if (inboundMessageId && process.env.NODE_ENV !== 'test') {
      const debounceMs =
        inboundContentType === 'image' || inboundContentType === 'document' ? 2200 : 1200
      await new Promise((r) => setTimeout(r, debounceMs))

      const { data: latestInbound } = await db
        .from('messages')
        .select('message_id')
        .eq('conversation_id', conversationId)
        .eq('sender_type', 'customer')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (latestInbound?.message_id && latestInbound.message_id !== inboundMessageId) {
        return
      }
    }

    // Parallelize pre-checks for minimum latency: automations, conversation status,
    // recent context messages, contact details, account name, and managed disease video links are fetched simultaneously.
    const [autoRespondersRes, convRes, messages, contactRes, accountRes, managedVideos, existingBookingRes] = await Promise.all([
      db
        .from('automations')
        .select('id, trigger_type, trigger_config')
        .eq('account_id', accountId)
        .eq('is_active', true)
        .in('trigger_type', ['new_message_received', 'keyword_match'])
        .limit(10),
      db
        .from('conversations')
        .select('assigned_agent_id, ai_autoreply_disabled, ai_reply_count')
        .eq('id', conversationId)
        .maybeSingle(),
      buildConversationContext(db, conversationId),
      db
        .from('contacts')
        .select('id, name, company, phone, ad_name, ad_id, ad_body')
        .eq('id', contactId)
        .maybeSingle(),
      db
        .from('accounts')
        .select('name')
        .eq('id', accountId)
        .maybeSingle(),
      getManagedDiseaseVideos(db, accountId),
      db
        .from('bookings')
        .select(
          'id, booking_query_id, patient_name, phone, city, preferred_date, preferred_time, health_concern, consultation_type, clinic_location, notes, status, created_at',
        )
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ])
    const existingActiveBooking = (existingBookingRes?.data ?? null) as {
      id: string
      booking_query_id: string | null
      patient_name: string | null
      phone: string | null
      city: string | null
      preferred_date: string | null
      preferred_time: string | null
      health_concern: string | null
      consultation_type: string | null
      clinic_location: string | null
      notes: string | null
      status: string | null
      created_at?: string | null
    } | null

    const autoResponders = autoRespondersRes.data
    if (autoResponders && autoResponders.length > 0) {
      const userMsgText = (latestUserMessage(messages) || '').toLowerCase()
      const shouldStandDown = autoResponders.some((auto: any) => {
        // If trigger_type is missing (e.g. test mock without fields) or new_message_received, stand down
        if (!auto.trigger_type || auto.trigger_type === 'new_message_received') return true
        // If it's a keyword_match automation, ONLY stand down if the user's message actually matches its keyword!
        if (auto.trigger_type === 'keyword_match') {
          const keywords = auto.trigger_config?.keywords
          if (Array.isArray(keywords) && keywords.length > 0) {
            return keywords.some(
              (kw: string) => typeof kw === 'string' && kw.trim() && userMsgText.includes(kw.trim().toLowerCase())
            )
          }
        }
        return false
      })
      if (shouldStandDown) {
        console.log(`[ai auto-reply] standing down for conversation ${conversationId} due to matching active automation`)
        return
      }
    }

    const conv = convRes.data
    if (convRes.error || !conv) return
    if (conv.assigned_agent_id) return // a human owns this thread
    if (conv.ai_autoreply_disabled) return // handed off / turned off here

    // 0 or >= 100 indicates Unlimited replies (continuous chatting until manual human takeover)
    const isUnlimited =
      !config.autoReplyMaxPerConversation ||
      config.autoReplyMaxPerConversation <= 0 ||
      config.autoReplyMaxPerConversation >= 100

    if (!isUnlimited && conv.ai_reply_count >= config.autoReplyMaxPerConversation) {
      console.log(
        `[ai auto-reply] reply cap reached for conversation ${conversationId} (${conv.ai_reply_count}/${config.autoReplyMaxPerConversation})`,
      )
      return
    }

    if (messages.length === 0) return

    // Account-wide throttle on the shared BYO key.
    const acctLimit = checkRateLimit(
      `ai-autoreply:${accountId}`,
      RATE_LIMITS.aiAutoReplyAccount,
    )
    if (!acctLimit.success) {
      console.warn(
        `[ai auto-reply] account ${accountId} hit the per-account rate limit — skipping this inbound.`,
      )
      return
    }

    // Fire typing indicator concurrently in the background so it marks the message read
    // and displays "typing…" without blocking the LLM retrieval and generation pipeline.
    if (inboundMessageId) {
      void showTypingIndicator(db, accountId, inboundMessageId)
    }

    const contact = contactRes.data
    const userMsg = latestUserMessage(messages)

    // Post-Booking Rapid Burst Suppression:
    // When a patient sends a quick follow-up tail within 90s right after booking confirmed
    // (e.g. "tomorrow 1.30 ke baad" followed by "2 baje tak", or "ok"/"ji"), avoid triggering
    // a redundant second AI turn right on top of the confirmation receipt.
    if (
      existingActiveBooking?.created_at &&
      !isBookingModificationIntent(userMsg, messages) &&
      !isAskingMedicineOrHerb(userMsg) &&
      !/\b(?:fees|fee|charge|location|address|kahan|doctor\s*(?:ka\s*)?naam|degree)\b/i.test(userMsg) &&
      !/(?:फीस|लोकेशन|पता|कहाँ|डॉक्टर\s*का\s*नाम|\?)/.test(userMsg)
    ) {
      const createdAtMs = Date.parse(existingActiveBooking.created_at)
      const msSinceBooking = Number.isFinite(createdAtMs) ? Date.now() - createdAtMs : Infinity
      if (msSinceBooking >= 0 && msSinceBooking < 90_000 && userMsg.trim().length <= 45) {
        const hasTimeSuffix = /\b(?:\d{1,2}(?::\d{2})?\s*(?:am|pm|baje|tak)?|subah|shaam|dopahar|afternoon|evening|morning)\b|बजे|तक|सुबह|शाम|दोपहर/i.test(
          userMsg,
        )
        if (hasTimeSuffix && existingActiveBooking.id) {
          const prevTime = existingActiveBooking.preferred_time?.trim() || ''
          const tail = userMsg.trim()
          const updatedTime =
            prevTime && !prevTime.toLowerCase().includes(tail.toLowerCase())
              ? `${prevTime} (${tail})`
              : prevTime || tail
          await db
            .from('bookings')
            .update({ preferred_time: updatedTime, updated_at: new Date().toISOString() })
            .eq('id', existingActiveBooking.id)
        }
        console.log(
          `[ai auto-reply] suppressing redundant burst reply within ${Math.round(msSinceBooking / 1000)}s of booking ${existingActiveBooking.booking_query_id || ''} for ${contactId}`,
        )
        return
      }
    }

    // Trace details directly from accumulated chat history
    const tracedCity = extractCityFromMessages(messages)
    const tracedName = extractNameFromMessages(messages)
    const tracedAge = extractAgeFromMessages(messages)
    const tracedPhone = extractPhoneFromMessages(messages)
    const tracedConcern = extractConcernFromMessages(messages)

    // Effective patient name: prefer explicitly stated name from chat; clean profile handle otherwise
    let effectiveName =
      (tracedName && isValidIndianPersonName(tracedName) ? tracedName : null) ||
      (cleanDisplayName(contact?.name) && isValidIndianPersonName(cleanDisplayName(contact?.name))
        ? cleanDisplayName(contact?.name)
        : null)
    if (effectiveName && /puneet/i.test(effectiveName) && !tracedName) {
      // Owner testing handle without stating actual patient name yet
      effectiveName = null
    }

    // Effective city: prefer traced city from chat
    let effectiveCity =
      tracedCity ||
      (contact?.company && !contact.company.includes('[') && !contact.company.includes('शहर') && contact.company.toLowerCase() !== 'naam' && contact.company.toLowerCase() !== 'patient'
        ? contact.company
        : null) ||
      ((contact as any)?.city && !(contact as any).city.includes('[') && (contact as any).city.toLowerCase() !== 'naam' && (contact as any).city.toLowerCase() !== 'patient' ? (contact as any).city : null) ||
      null

    const effectivePhone = tracedPhone || contact?.phone || null

    // Proactively persist extracted name / city to DB so contact profile stays clean & up-to-date
    if (
      (tracedName && isValidIndianPersonName(tracedName) && tracedName !== contact?.name) ||
      (tracedCity && tracedCity !== contact?.company)
    ) {
      try {
        const updatePayload: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        }
        if (tracedName && isValidIndianPersonName(tracedName)) updatePayload.name = tracedName
        if (tracedCity) {
          updatePayload.company = tracedCity
          updatePayload.city = tracedCity
        }
        await db.from('contacts').update(updatePayload).eq('id', contactId)
      } catch (err) {
        console.warn('[ai auto-reply] proactive contact update failed:', err)
      }
    }

    // Ground the reply in the account's knowledge base (best-effort).
    // Greetings and ad clicks automatically take the 0ms fast-path!
    const knowledge = await retrieveKnowledge(
      db,
      accountId,
      config,
      userMsg,
    )

    const targetLanguage = resolveConversationLanguage(userMsg, messages)
    const isEnglish = targetLanguage.code === 'en' || isEnglishMessage(userMsg)

    // For inbound images, inspect pixels via Vision to distinguish real medical reports
    // from personal photos/selfies/greetings before generating a reply.
    let imageReportStatus: 'verified_report' | 'non_medical_photo' | 'unverified_image' | null = null
    if (inboundContentType === 'image') {
      const captionMentionsReport =
        /\b(?:report|reports|ultrasound|sonography|usg|scan|blood\s*test|hsg|amh|semen|prescription|x-ray|mri)\b/i.test(
          inboundCaption || '',
        ) || /(?:रिपोर्ट|अल्ट्रासाउंड|जांच|पर्चा)/.test(inboundCaption || '')

      if (inboundMediaUrl) {
        const vision = await classifyInboundImageReport({
          config,
          db,
          accountId,
          mediaUrl: inboundMediaUrl,
          mediaType: inboundMediaType,
          caption: inboundCaption,
        })
        if (vision.evaluated) {
          imageReportStatus = vision.isMedicalReport ? 'verified_report' : 'non_medical_photo'
          console.log(
            `[ai auto-reply] vision media check for ${conversationId}: category=${vision.category}, medical=${vision.isMedicalReport}`,
          )
        } else {
          imageReportStatus = captionMentionsReport ? 'verified_report' : 'unverified_image'
        }
      } else {
        imageReportStatus = captionMentionsReport ? 'verified_report' : 'unverified_image'
      }
    }

    const systemPrompt = buildSystemPrompt({
      userPrompt: config.systemPrompt,
      mode: 'auto_reply',
      knowledge,
      contact: {
        name: effectiveName,
        city: effectiveCity,
        age: tracedAge,
        phone: effectivePhone,
        concern: tracedConcern,
      },
      isEnglish,
      targetLanguage,
      latestUserMsg:
        imageReportStatus === 'non_medical_photo'
          ? `${userMsg}\n[SYSTEM NOTE: The image the patient just sent is a personal/casual non-medical photo, NOT a medical report.]`
          : userMsg,
      diseaseVideos: managedVideos,
      existingBooking: existingActiveBooking,
    })

    const { text, handoff, usage, contactUpdate, bookingConfirmed } = await generateReply({
      config,
      systemPrompt,
      messages,
    })

    // If contact name or city was extracted, update the contact record
    const rawExtractedName = contactUpdate?.name || bookingConfirmed?.patient_name || tracedName
    const extractedName = rawExtractedName && isValidIndianPersonName(rawExtractedName) ? rawExtractedName : undefined
    const extractedCity = contactUpdate?.city || bookingConfirmed?.city || tracedCity
    if (extractedName || extractedCity) {
      try {
        const updatePayload: Record<string, unknown> = {
          updated_at: new Date().toISOString(),
        }
        if (extractedName && (!contact?.name || contact.name.trim() === '' || /puneet/i.test(contact.name))) {
          updatePayload.name = extractedName
          effectiveName = extractedName
        }
        if (extractedCity && (!contact?.company || contact.company.trim() === '' || contact.company.includes('['))) {
          updatePayload.company = extractedCity
          effectiveCity = extractedCity
        }
        if (Object.keys(updatePayload).length > 1) {
          if (extractedCity) {
            const res = await db
              .from('contacts')
              .update({ ...updatePayload, city: extractedCity })
              .eq('id', contactId)
            if (res.error) {
              await db
                .from('contacts')
                .update(updatePayload)
                .eq('id', contactId)
            }
          } else {
            await db
              .from('contacts')
              .update(updatePayload)
              .eq('id', contactId)
          }
        }
      } catch (err) {
        console.warn('[ai auto-reply] failed to update contact with extracted info:', err)
      }
    }

    let assignedQueryId: string | null = null
    let tuesdayBlockedCity: string | null = null
    let tuesdayBlockedDate: string | null = null
    let isBookingUpdateFlow = false
    let blockedDuplicateBooking = false

    const isModifyBookingIntent = isBookingModificationIntent(userMsg, messages)

    // Fallback: If model generated a booking receipt in text but bookingConfirmed tag was missing or truncated
    let effectiveBooking = bookingConfirmed
    const hasReceiptStructure =
      (/👤\s*(?:Patient Name|Name|मरीज का नाम):/i.test(text || '') &&
        /🗓️?\s*(?:Preferred Date|Date & Time|तारीख)/i.test(text || '')) ||
      /सफलतापूर्वक दर्ज|Booking ID:\s*#GYN|अपॉइंटमेंट विवरण इस प्रकार है|बुकिंग विवरण इस प्रकार है|(?:अपॉइंटमेंट|बुकिंग|appointment).{0,60}(?:बुक कर दी गई|कन्फर्म कर दी गई|booked|confirmed)/i.test(
        text || '',
      )
    if (!effectiveBooking && hasReceiptStructure) {
      const extractReceiptField = (pattern: RegExp) => {
        const m = (text || '').match(pattern)
        return m && m[1] ? m[1].trim() : undefined
      }

      const receiptName =
        extractReceiptField(/👤\s*(?:Patient Name|Name|मरीज का नाम):\s*([^\n]+)/i) ||
        effectiveName ||
        undefined
      const receiptPhone =
        extractReceiptField(/📱\s*(?:Mobile No|Mobile|Phone|मोबाइल):\s*([^\n]+)/i) ||
        effectivePhone ||
        undefined
      const receiptCity =
        extractReceiptField(/📍\s*(?:City|शहर):\s*([^\n]+)/i) ||
        effectiveCity ||
        undefined
      const receiptAge =
        extractReceiptField(/🎂\s*(?:Age|उम्र):\s*([^\n]+)/i) ||
        tracedAge ||
        undefined
      const receiptDateTime =
        extractReceiptField(/🗓️?\s*(?:Preferred Date & Time|Preferred Date|Date & Time|तारीख):\s*([^\n]+)/i) ||
        undefined
      const receiptConcern =
        extractReceiptField(/🩺\s*(?:स्वास्थ्य समस्या|Health Concern|Problem):\s*([^\n]+)/i) ||
        tracedConcern ||
        undefined
      const receiptType =
        extractReceiptField(/🏥\s*(?:Consultation Type|Mode):\s*([^\n]+)/i) ||
        undefined

      let pDate = receiptDateTime
      let pTime = undefined
      if (receiptDateTime && receiptDateTime.includes(',')) {
        const [d, ...t] = receiptDateTime.split(',')
        pDate = d.trim()
        pTime = t.join(',').trim()
      }

      effectiveBooking = {
        booking_query_id: '#GYN-001',
        patient_name: receiptName,
        phone: receiptPhone,
        city: receiptCity,
        age: receiptAge,
        preferred_date: pDate,
        preferred_time: pTime,
        health_concern: receiptConcern,
        consultation_type:
          receiptType && /(?:clinic|क्लिनिक)/i.test(receiptType)
            ? 'clinic_visit'
            : 'video_consultation',
      }
    }

    // No-Rebooking Enforcement:
    // If contact already has an active non-cancelled booking:
    // 1) If they did NOT ask to modify/reschedule/update details -> NEVER re-book or overwrite!
    // 2) If they DID ask to modify/reschedule/update date/time/location -> merge updates into existing booking!
    if (existingActiveBooking) {
      if (!isModifyBookingIntent) {
        if (effectiveBooking) {
          console.log(
            `[ai auto-reply] preventing duplicate booking for already-booked contact ${contactId} (${existingActiveBooking.booking_query_id})`,
          )
          blockedDuplicateBooking = true
          effectiveBooking = null
        }
      } else {
        isBookingUpdateFlow = true
        const msgClinic = findClinicByCity(userMsg)
        const msgCity = msgClinic?.city || extractCityFromMessages([{ role: 'user', content: userMsg }])
        const msgDateObj = parseCalendarDateIST(userMsg)
        const msgTimeMatch = userMsg.match(
          /\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)|(?:सुबह|शाम|दोपहर)\s*\d{1,2}(?::\d{2})?\s*(?:बजे)?|\d{1,2}(?::\d{2})?\s*(?:baje|बजे))\b/i,
        )
        const msgWantsClinic =
          /\b(?:clinic\s*visit|clinic\s*me|clinic\s*aana|clinic\s*jana)\b|क्लिनिक/i.test(userMsg) ||
          Boolean(msgClinic)
        const msgWantsVideo = /\b(?:online|video\s*(?:call|consult|consultation))\b|ऑनलाइन|वीडियो/i.test(
          userMsg,
        )

        const mergedCity =
          msgCity ||
          (effectiveBooking?.city && !isPlaceholderValue(effectiveBooking.city)
            ? effectiveBooking.city.trim()
            : null) ||
          existingActiveBooking.city ||
          effectiveCity ||
          undefined

        const mergedDate =
          (msgDateObj ? formatISTDateWithWeekday(msgDateObj) : null) ||
          (effectiveBooking?.preferred_date && !isPlaceholderValue(effectiveBooking.preferred_date)
            ? effectiveBooking.preferred_date.trim()
            : null) ||
          existingActiveBooking.preferred_date ||
          undefined

        const mergedTime =
          (msgTimeMatch ? msgTimeMatch[1].trim() : null) ||
          effectiveBooking?.preferred_time?.trim() ||
          existingActiveBooking.preferred_time ||
          undefined

        let mergedType: 'clinic_visit' | 'video_consultation' =
          existingActiveBooking.consultation_type === 'clinic_visit'
            ? 'clinic_visit'
            : 'video_consultation'
        if (msgWantsVideo && !msgWantsClinic) {
          mergedType = 'video_consultation'
        } else if (msgWantsClinic || (mergedCity && isClinicCity(mergedCity) && msgCity)) {
          mergedType = isClinicCity(mergedCity) ? 'clinic_visit' : 'video_consultation'
        } else if (effectiveBooking?.consultation_type) {
          mergedType =
            isClinicCity(mergedCity) &&
            effectiveBooking.consultation_type.toLowerCase().includes('clinic')
              ? 'clinic_visit'
              : 'video_consultation'
        }

        effectiveBooking = {
          booking_query_id: existingActiveBooking.booking_query_id || '#GYN-001',
          patient_name:
            (effectiveBooking?.patient_name && !isPlaceholderValue(effectiveBooking.patient_name)
              ? effectiveBooking.patient_name.trim()
              : null) ||
            existingActiveBooking.patient_name ||
            effectiveName ||
            undefined,
          phone:
            (effectiveBooking?.phone && !isPlaceholderValue(effectiveBooking.phone)
              ? effectiveBooking.phone.trim()
              : null) ||
            existingActiveBooking.phone ||
            effectivePhone ||
            undefined,
          city: mergedCity,
          age:
            effectiveBooking?.age ||
            (existingActiveBooking.notes?.replace(/^Age:\s*/i, '').trim() || undefined) ||
            tracedAge ||
            undefined,
          preferred_date: mergedDate,
          preferred_time: mergedTime,
          health_concern:
            (effectiveBooking?.health_concern && !isPlaceholderValue(effectiveBooking.health_concern)
              ? effectiveBooking.health_concern.trim()
              : null) ||
            existingActiveBooking.health_concern ||
            tracedConcern ||
            undefined,
          consultation_type: mergedType,
          clinic_location:
            mergedType === 'clinic_visit' && mergedCity && isClinicCity(mergedCity)
              ? `${mergedCity} Clinic`
              : undefined,
        }
      }
    }

    // Reconcile requested weekday (e.g. patient asked for "budhwar" = Wednesday,
    // prevent LLM from accidentally emitting a Tuesday date) and enforce Tuesday closure.
    let reconciledPreferredDate: string | null = null
    if (effectiveBooking) {
      const reconciled = reconcileRequestedWeekdayDate(
        messages,
        effectiveBooking.preferred_date,
      )
      if (reconciled) {
        effectiveBooking.preferred_date = reconciled
        reconciledPreferredDate = reconciled
      }

      const bookingCityCandidate =
        effectiveBooking.clinic_location?.trim() ||
        effectiveBooking.city?.trim() ||
        effectiveCity ||
        ''
      const normalizedBookingDate = normalizePreferredDate(effectiveBooking.preferred_date)
      const isTuesdayBooking =
        isDateOnTuesday(effectiveBooking.preferred_date) ||
        isDateOnTuesday(normalizedBookingDate)

      if (isTuesdayClosedCity(bookingCityCandidate) && isTuesdayBooking) {
        console.log(
          `[ai auto-reply] blocking Tuesday booking for closed clinic city: ${bookingCityCandidate} (${normalizedBookingDate || effectiveBooking.preferred_date})`,
        )
        tuesdayBlockedCity = bookingCityCandidate
        tuesdayBlockedDate = normalizedBookingDate || effectiveBooking.preferred_date || userMsg
        effectiveBooking = null
      }
    }

    // If an appointment booking was confirmed (or modified for an already-booked contact), save/update in `bookings`
    if (effectiveBooking) {
      try {
        assignedQueryId =
          isBookingUpdateFlow && existingActiveBooking?.booking_query_id
            ? existingActiveBooking.booking_query_id
            : await getNextBookingQueryId(db, accountId)
        const queryId = assignedQueryId

        let patientName =
          (effectiveBooking.patient_name && !isPlaceholderValue(effectiveBooking.patient_name))
            ? effectiveBooking.patient_name.trim()
            : (effectiveName || 'Patient')

        if (effectiveName && /^[a-zA-Z\s.]+$/.test(effectiveName) && /[\u0900-\u097F]/.test(patientName)) {
          patientName = effectiveName
        }

        const phone =
          (effectiveBooking.phone && !isPlaceholderValue(effectiveBooking.phone))
            ? effectiveBooking.phone.trim()
            : (effectivePhone || '')

        const rawCity = effectiveBooking.city?.trim() || ''
        const city =
          rawCity && !isPlaceholderValue(rawCity)
            ? rawCity
            : (effectiveCity || '')

        const preferredDate = normalizePreferredDate(effectiveBooking.preferred_date)
        const preferredTime = effectiveBooking.preferred_time?.trim() || ''
        const rawHealthConcern = effectiveBooking.health_concern?.trim() || ''
        const healthConcern =
          rawHealthConcern && !isPlaceholderValue(rawHealthConcern)
            ? rawHealthConcern
            : (tracedConcern || (contact?.ad_name ? `Consultation for ${contact.ad_name}` : 'Ayurvedic Health Consultation'))

        // If city is NOT one of the 9 clinic cities, consultationType MUST BE video_consultation!
        const consultationType =
          isClinicCity(city) && effectiveBooking.consultation_type?.toLowerCase().includes('clinic')
            ? 'clinic_visit'
            : 'video_consultation'

        const clinicLocation = isClinicCity(city) ? (effectiveBooking.clinic_location?.trim() || `${city} Clinic`) : null
        const notes = effectiveBooking.age || tracedAge ? `Age: ${effectiveBooking.age || tracedAge}` : null

        if (city && city.toLowerCase() !== 'naam' && city.toLowerCase() !== 'patient') {
          // Check if an existing booking already exists for this contact to prevent duplicate re-entries
          let existingBookingId: string | null = existingActiveBooking?.id ?? null
          let existingQueryId: string | null = existingActiveBooking?.booking_query_id ?? null

          if (!existingBookingId) {
            const { data: existingRows } = await db
              .from('bookings')
              .select('id, booking_query_id')
              .eq('account_id', accountId)
              .eq('contact_id', contactId)
              .neq('status', 'cancelled')
              .order('created_at', { ascending: false })
              .limit(1)

            if (existingRows && existingRows.length > 0) {
              existingBookingId = existingRows[0].id
              existingQueryId = existingRows[0].booking_query_id
            }
          }

          if (existingBookingId) {
            if (existingQueryId) {
              assignedQueryId = existingQueryId
            }
            // Update existing booking in-place instead of creating duplicate re-entry
            const updatePayload: Record<string, any> = {
              updated_at: new Date().toISOString(),
            }
            if (patientName && patientName !== 'Patient') updatePayload.patient_name = patientName
            if (phone) updatePayload.phone = phone
            if (city) updatePayload.city = city
            if (preferredDate) updatePayload.preferred_date = preferredDate
            if (preferredTime) updatePayload.preferred_time = preferredTime
            if (healthConcern) updatePayload.health_concern = healthConcern
            if (consultationType) updatePayload.consultation_type = consultationType
            updatePayload.clinic_location = clinicLocation
            if (notes) updatePayload.notes = notes

            const { error: updateErr } = await db
              .from('bookings')
              .update(updatePayload)
              .eq('id', existingBookingId)

            if (updateErr) {
              console.error('[ai auto-reply] failed to update existing booking:', updateErr)
            } else {
              console.log(
                `[ai auto-reply] updated existing booking ${existingQueryId} for contact ${contactId} without duplicate re-entry`
              )
              void syncBookingTag(db, accountId, contactId, true)
            }
          } else {
            // Fresh booking entry
            const { error: bookingErr } = await db.from('bookings').insert({
              account_id: accountId,
              contact_id: contactId,
              conversation_id: conversationId,
              booking_query_id: queryId,
              patient_name: patientName,
              phone: phone,
              city: city,
              preferred_date: preferredDate,
              preferred_time: preferredTime,
              health_concern: healthConcern,
              consultation_type: consultationType,
              clinic_location: clinicLocation,
              ad_name: contact?.ad_name || null,
              ad_id: contact?.ad_id || null,
              notes: notes,
              status: 'confirmed',
            })

            if (bookingErr) {
              console.error('[ai auto-reply] failed to record booking:', bookingErr)
            } else {
              console.log(`[ai auto-reply] recorded booking ${queryId} for contact ${contactId}`)
              void syncBookingTag(db, accountId, contactId, true)
            }
          }
        } else {
          console.log(`[ai auto-reply] booking confirmation delayed — city is missing or invalid for contact ${contactId}`)
        }
      } catch (bookingSaveErr) {
        console.warn('[ai auto-reply] booking save exception:', bookingSaveErr)
      }
    }

    // Record token spend on the account's BYO key. Fire-and-forget so it
    // never adds latency to the customer-facing send: `logAiUsage`
    // swallows its own errors, so the floating promise can't reject.
    void logAiUsage(db, {
      accountId,
      conversationId,
      mode: 'auto_reply',
      provider: config.provider,
      model: config.model,
      usage,
    })

    let replyText = text?.trim() ?? ''

    let finalPatientName =
      (effectiveBooking?.patient_name && !effectiveBooking.patient_name.includes('['))
        ? effectiveBooking.patient_name.trim()
        : (effectiveName || 'Patient')

    if (effectiveName && /^[a-zA-Z\s.]+$/.test(effectiveName) && /[\u0900-\u097F]/.test(finalPatientName)) {
      finalPatientName = effectiveName
    }
    const finalCity =
      (effectiveBooking?.city && !effectiveBooking.city.includes('[') && !effectiveBooking.city.includes('शहर') && effectiveBooking.city.toLowerCase() !== 'naam' && effectiveBooking.city.toLowerCase() !== 'patient')
        ? effectiveBooking.city.trim()
        : (effectiveCity || '')
    const finalAge = effectiveBooking?.age || tracedAge || ''
    const finalPhone =
      (effectiveBooking?.phone && !effectiveBooking.phone.includes('['))
        ? effectiveBooking.phone.trim()
        : (effectivePhone || '')
    const finalConcern =
      (effectiveBooking?.health_concern && !isPlaceholderValue(effectiveBooking.health_concern))
        ? effectiveBooking.health_concern.trim()
        : (tracedConcern || contact?.ad_name || 'Ayurvedic Health Consultation')

    // If a booking was confirmed, ensure the reply text has the exact assigned sequential ID
    if (assignedQueryId) {
      replyText = replyText.replace(/#GYN-[A-Za-z0-9_-]+/gi, assignedQueryId)
    }

    // Always fix any hallucinated weekday names (e.g. "8 December 2026 (शुक्रवार)" -> "8 December 2026 (Tuesday)")
    // everywhere in the reply text, and ensure receipt dates always reflect the true IST calendar weekday.
    replyText = fixExplicitDateWeekdaysIST(replyText)

    if (effectiveBooking && !tuesdayBlockedCity) {
      const targetDateLabel =
        reconciledPreferredDate ||
        (effectiveBooking.preferred_date && !isPlaceholderValue(effectiveBooking.preferred_date)
          ? normalizePreferredDate(effectiveBooking.preferred_date)
          : '')
      const timeSuffix = effectiveBooking.preferred_time?.trim()
        ? `, ${effectiveBooking.preferred_time.trim()}`
        : ''
      replyText = replyText.replace(
        /(🗓️\s*Preferred Date & Time:\s*)([^\n]+)/gi,
        (full, prefix, existingVal) => {
          const explicitParsed =
            parseExplicitNumericOrMonthDateIST(existingVal) ||
            (targetDateLabel ? parseCalendarDateIST(targetDateLabel) : null) ||
            parseCalendarDateIST(existingVal)
          if (reconciledPreferredDate && explicitParsed) {
            return `${prefix}${reconciledPreferredDate}${timeSuffix}`
          }
          if (explicitParsed) {
            const cleanedTime = existingVal
              .replace(/^.*?(?:\d{4}|january|february|march|april|may|june|july|august|september|october|november|december|जनवरी|फ़रवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|सितम्बर|अक्टूबर|अक्तूबर|नवंबर|नवम्बर|दिसंबर|दिसम्बर)\s*(?:\d{4})?/i, '')
              .replace(/^\s*\([^)]*\)/, '')
              .replace(/^[\s,]+/, '')
              .trim()
            const finalTime = cleanedTime || effectiveBooking.preferred_time?.trim() || ''
            return `${prefix}${formatISTDateWithWeekday(explicitParsed)}${finalTime ? (finalTime.startsWith('(') ? ` ${finalTime}` : `, ${finalTime}`) : ''}`
          }
          if (targetDateLabel) {
            return `${prefix}${targetDateLabel}${timeSuffix}`
          }
          return full
        },
      )
    }

    // Clean up any stray template placeholders so patients never see developer notes like "[आपने पहले बताया था]"
    replyText = replyText.replace(/\s*\(yahan aapka health concern[\s\S]*?\)/gi, '')
    replyText = replyText.replace(
      /\[(?:Takleef|Concern|Takleef\/Concern|Health Concern|Actual Takleef|Actual Problem|आपने पहले बताया था|समस्या[^\]]*)\]/gi,
      finalConcern,
    )
    replyText = replyText.replace(/(🩺\s*स्वास्थ्य समस्या:\s*)([^\n]+)/gi, (_m, prefix, val) => {
      return isPlaceholderValue(val) ? `${prefix}${finalConcern}` : `${prefix}${val.trim()}`
    })
    replyText = replyText.replace(/\[(?:Random 4 digits|Random 4 Digits|\.\.\.|XXXX)\]/gi, (assignedQueryId || '#GYN-001').replace('#GYN-', ''))
    replyText = replyText.replace(/\[(?:Actual Age \/ Umar|Actual Age|Age|Umar)\]/gi, finalAge)
    replyText = replyText.replace(/\[(?:Actual Phone|Phone|Mobile)\]/gi, finalPhone)
    replyText = replyText.replace(/\[(?:Actual City|City|आपका शहर|शहर)\]/gi, finalCity)

    // City Gating Rule: If booking was triggered without a valid city, prompt for city instead of emitting receipt
    if (!finalCity || finalCity.toLowerCase() === 'naam' || finalCity.toLowerCase() === 'patient') {
      if (replyText.includes('Booking ID:') || replyText.includes('सफलतापूर्वक दर्ज')) {
        replyText =
          'अपॉइंटमेंट कन्फर्म करने से पहले, कृपया हमें अपना शहर (City) बताएं ताकि हम आपकी बुकिंग में शहर की सही जानकारी दर्ज कर सकें।'
      }
    }

    // Clean up any leaked [Name] / [Patient Name] placeholders and ensure gender-aware titles
    if (effectiveName) {
      const isFemale = isLikelyFemaleName(effectiveName)
      const honorific = isFemale ? "Ma'am" : 'Sir'
      replyText = replyText.replace(/\[?(?:Name|Patient Name|Naam|Actual Name|Actual Patient Name|Patient)\]\s*(?:Sir\s*\/\s*Ma'am|Sir|Ma'am)/gi, `${effectiveName} ${honorific}`)
      replyText = replyText.replace(/\[?(?:Name|Patient Name|Naam|Actual Name|Actual Patient Name|Patient)\]\s*जी?/gi, `${effectiveName} जी`)
      replyText = replyText.replace(/\bName\s*जी\b/gi, `${effectiveName} जी`)
    } else {
      // If name is unknown, completely remove [Name] जी and fix punctuation
      replyText = replyText.replace(/,\s*\[?(?:Name|Patient Name|Naam|Actual Name|Actual Patient Name|Patient)\]\s*जी?!?/gi, '!')
      replyText = replyText.replace(/\[?(?:Name|Patient Name|Naam|Actual Name|Actual Patient Name|Patient)\]\s*जी?!?/gi, '')
      replyText = replyText.replace(/\bName\s*जी\b/gi, '')
      replyText = replyText.replace(/धन्यवाद,\s*!/gi, 'धन्यवाद!')
      replyText = replyText.replace(/,\s*!/g, '!')
    }

    // Ongoing chat: strip repeated first greeting if model emitted it mid-chat
    const userMessagesCount = messages.filter((m) => m.role === 'user').length
    const hasPriorAssistantReply = messages.some((m) => m.role === 'assistant')
    if (userMessagesCount > 1 || hasPriorAssistantReply) {
      replyText = replyText.replace(
        /^(?:नमस्ते!\s*Gynocci\s*Femtech\s*में\s*आपका\s*स्वागत\s*है।?\s*(?:🙏)?\s*(?:---\s*)?\n*)+/gi,
        '',
      )
      replyText = replyText.replace(
        /^(?:Hello!\s*Welcome\s*to\s*Gynocci\s*Femtech\.?\s*(?:🙏)?\s*(?:---\s*)?\n*)+/gi,
        '',
      )
      replyText = replyText.trim()
    }

    // If English was requested or inbound was English, prevent refusal or Hindi fallback
    const isExplicitEnglishRequest =
      /\b(?:talk\s+(?:with\s+me\s+)?in\s+eng[li]{1,3}sh?|speak\s+(?:in\s+)?eng[li]{1,3}sh?|chat\s+(?:in\s+)?eng[li]{1,3}sh?|reply\s+(?:in\s+)?eng[li]{1,3}sh?|in\s+eng[li]{1,3}sh?\s+please|eng[li]{1,3}sh?\s+please|can\s+(?:we|you)\s+(?:please\s+)?talk\s+(?:with\s+me\s+)?in\s+eng[li]{1,3}sh?|can\s+(?:we|you)\s+speak\s+in\s+eng[li]{1,3}sh?|english\s+(?:mein|me|mai)\s+baat)\b/i.test(
        userMsg,
      )

    if (isExplicitEnglishRequest) {
      replyText =
        'Yes, absolutely! I would be glad to assist you in English. How may I help you today? Could you please share your name, which city you are from, and what health concern you would like to consult our doctors about?'
    } else if (isEnglish) {
      replyText = replyText.replace(
        /(?:मैं हिंदी में ही बात कर सकती हूँ|main hindi me hi baat kar sakti hoon|i can only speak hindi)[^.\n]*[.\n]?/gi,
        'Yes, absolutely! I would be glad to assist you in English. How may I help you today?',
      )
    }

    // Dedicated Clinic Location & Google Maps Handler:
    // - If user asks "kahan kahan / all clinics" -> send all clinics list.
    // - If user specifies a clinic city in THIS message (or answers our "kis clinic ki location" prompt) -> send exact clinic card.
    // - If user asks for location WITHOUT specifying which clinic -> ask which clinic city they want FIRST!
    const isAskingAllClinics =
      /\b(?:kahan\s+kahan|sab\s+clinic|all\s+clinic|list\s+of\s+clinic|kaha\s+kaha|where\s+are\s+your\s+clinics|all\s+locations|saari\s+clinic)\b/i.test(userMsg) ||
      /(?:कहाँ\s*कहाँ|कहा\s*कहा|सब\s*क्लीनिक|क्लीनिक\s*कहाँ\s*कहाँ|कहाँ\s*पर\s*हैं)/.test(userMsg)

    const prevAssistantMsg =
      [...messages].reverse().find((m) => m.role === 'assistant')?.content || ''
    const prevAsstAskedWhichClinic =
      /(?:किस\s*Clinic\s*की\s*Location|kis\s*clinic\s*ki\s*location|which\s*of\s*our\s*clinics)/i.test(
        prevAssistantMsg,
      )

    const directClinicInMsg = findClinicByCity(userMsg)
    const cityInCurrentMsg =
      directClinicInMsg?.city || extractCityFromMessages([{ role: 'user', content: userMsg }])

    const isAskingClinicLocation =
      isAskingAllClinics ||
      /\b(?:location|locaiton|map|address|pata|kahan\s+hai|kahan\s+h|kidhar\s+hai|kidhar\s+h|clinic\s+kahan|kaha\s+hai|google\s+map|google\s+maps|kahan\s+par\s+hai|where\s+is)\b/i.test(userMsg) ||
      /(?:लोकेशन|पता|कहाँ|कहा|कहाँ\s*है|कहा\s*है|गूगल\s*मैप|एड्रेस)/.test(userMsg) ||
      Boolean(prevAsstAskedWhichClinic && cityInCurrentMsg)

    if (isAskingClinicLocation) {
      if (isAskingAllClinics) {
        replyText = formatAllClinicsList(isEnglish)
      } else if (cityInCurrentMsg) {
        const clinic = findClinicByCity(cityInCurrentMsg)
        if (clinic) {
          replyText = formatClinicCard(clinic.city, isEnglish)
        } else {
          replyText = formatNoClinicCityMessage(cityInCurrentMsg, isEnglish)
        }
      } else {
        replyText = isEnglish
          ? 'Sure! Which of our clinics would you like the location & address for? 🙏\n' +
            '---\n' +
            'Please share the city name (our Clinics are in **Jaipur, Delhi, Lucknow, Amritsar, Ludhiana, Patna, Ranchi, Hisar, and Rewari**) so I can send you the exact address and Google Maps link. 📍'
          : 'जी बिल्कुल! आप हमारे किस Clinic की Location / Address चाहते हैं? 🙏\n' +
            '---\n' +
            'कृपया शहर (City) का नाम बताइए — हमारे Clinics **Jaipur, Delhi, Lucknow, Amritsar, Ludhiana, Patna, Ranchi, Hisar और Rewari** में हैं। आप शहर बताएंगे तो मैं तुरंत वहाँ का exact Address और Google Maps Link भेज दूँगी। 📍'
      }
    }

    // Dedicated Inbound Media & Report Verification Handler:
    // - Non-medical personal photos / selfies / greetings must NOT receive the "Report" thank-you.
    // - Random videos must NOT receive the "Report" thank-you.
    // - Only verified medical report photos, PDFs/documents, or explicit report messages trigger STAGE 4.
    const isVideoInbound =
      inboundContentType === 'video' || userMsg.includes('[Patient sent a video]')
    const hasBookingReply =
      replyText.includes('Booking ID') ||
      replyText.includes('📋 Booking ID') ||
      replyText.includes('सफलतापूर्वक दर्ज')

    const explicitReportTextMention =
      /\b(?:reports?\s*(?:bhej\s*di|bheji|dekh|check|dekho|dekhna)|ye\s*dekho\s*report|ye\s*meri\s*report|shared?\s*reports?)\b/i.test(
        userMsg,
      ) ||
      /(?:रिपोर्ट\s*(?:भेज\s*दी|भेजी|देखें|देखिये|चेक\s*करें|शेयर\s*की)|ये\s*रिपोर्ट\s*है)/.test(
        userMsg,
      )

    const isReportShared =
      !isVideoInbound &&
      imageReportStatus !== 'non_medical_photo' &&
      imageReportStatus !== 'unverified_image' &&
      (imageReportStatus === 'verified_report' ||
        inboundContentType === 'document' ||
        userMsg.includes('[Document / Report') ||
        userMsg.includes('[Patient sent a report document') ||
        // Legacy callers without inboundContentType that pass '[Patient sent a report...'
        (!inboundContentType && userMsg.includes('[Patient sent a report')) ||
        (!inboundContentType && userMsg.includes('[Photo / Report')) ||
        explicitReportTextMention)

    if (isVideoInbound && !hasBookingReply) {
      const hasDetailedCaption =
        Boolean(inboundCaption?.trim()) && inboundCaption!.trim().length >= 25
      if (!hasDetailedCaption || replyText.includes('Report / details')) {
        replyText = isEnglish
          ? 'Thank you for sharing the video. 🙏\n' +
            '---\n' +
            'Could you please write and tell us what health concern you would like to discuss, or send a clear photo/PDF if you have any medical report? 🌸'
          : 'हमें आपका video मिला है। 🙏\n' +
            '---\n' +
            'कृपया लिखकर बताइए आपको क्या health problem आ रही है या आप किस बारे में जानना चाहते हैं? अगर आपके पास कोई Medical Report (Ultrasound, Blood Test आदि) है तो कृपया उसकी साफ photo या PDF भेजें। 🌸'
      }
    } else if (imageReportStatus === 'non_medical_photo' && !hasBookingReply) {
      const hasDetailedCaption =
        Boolean(inboundCaption?.trim()) && inboundCaption!.trim().length >= 25
      if (!hasDetailedCaption || replyText.includes('Report / details')) {
        replyText = isEnglish
          ? 'We received your photo, though it looks like a general photo rather than a medical report. 🙏\n' +
            '---\n' +
            'If you have any medical reports (Ultrasound, Blood Test, HSG, or Doctor Prescription), please share a clear photo or PDF — or write down your main health concern so our Senior Doctors team can help! 🌸'
          : 'हमें आपकी photo मिली है, लेकिन यह कोई Medical Report नहीं लग रही है। 🙏\n' +
            '---\n' +
            'अगर आपके पास कोई पुरानी Report (जैसे Ultrasound, Blood Test, HSG या Doctor Prescription) है तो कृपया उसकी साफ photo या PDF भेजें — या अपनी मुख्य health problem लिखकर बताएं ताकि हमारी Senior Doctors टीम आपकी सही मदद कर सके। 🌸'
      }
    } else if (imageReportStatus === 'unverified_image' && !hasBookingReply) {
      if (!inboundCaption?.trim() || replyText.includes('Report / details')) {
        replyText = isEnglish
          ? 'We received your image. 🙏 Could you please let us know what this is regarding, or share your main health concern / clear medical report photo or PDF? 🌸'
          : 'हमें आपकी photo मिल गई है। 🙏 कृपया बताइए इसके बारे में आप खास क्या पूछना चाहते हैं, या अपनी मुख्य health problem लिखें / Medical Report की साफ photo या PDF भेजें। 🌸'
      }
    } else if (isReportShared && !hasBookingReply) {
      const reportReplyHindi =
        'आपने जो हमारे साथ अपनी Report / details साझा की है, उसके लिए बहुत-बहुत धन्यवाद! 🙏\n' +
        '---\n' +
        'हमारी Medical team और Senior Doctors इसे अच्छे से check कर रहे हैं।\n' +
        '---\n' +
        'कृपया बताइए — इस Report के बारे में आप खास क्या जानना चाहते हैं या अभी आपको क्या main problem आ रही है? 🌸'

      const reportReplyEnglish =
        'Thank you so much for sharing your report and health details with us! 🙏\n' +
        '---\n' +
        'Our medical team and senior doctors are thoroughly reviewing your documents.\n' +
        '---\n' +
        'Could you please share — what specific guidance or questions do you have regarding this report, or what main symptoms are you experiencing? 🌸'

      if (
        imageReportStatus === 'verified_report' ||
        inboundContentType === 'document' ||
        userMsg.includes('[Patient sent a report') ||
        userMsg.includes('[Photo / Report') ||
        userMsg.includes('[Document / Report') ||
        (!replyText.includes('रिपोर्ट') && !replyText.toLowerCase().includes('report'))
      ) {
        replyText = isEnglish ? reportReplyEnglish : reportReplyHindi
      }
    }

    // Ensure any broken or hallucinated Google Maps links are replaced with verified official URLs
    for (const clinic of Object.values(GYNOCCI_CLINICS)) {
      if (replyText.includes(clinic.city) || replyText.includes(clinic.hindiCity)) {
        replyText = replyText.replace(
          /https?:\/\/(?:www\.)?(?:maps\.google\.com|goo\.gl\/maps|gynocci\.com)[^\s)]+/gi,
          clinic.googleMapsUrl,
        )
      }
    }

    // Fees payment timing correction: fees must be paid BEFORE consultation begins
    replyText = replyText.replace(
      /आपको\s*(?:ऑनलाइन\s*)?(?:वीडियो\s*)?कंसल्टेशन\s*का\s*भुगतान\s*अपॉइंटमेंट\s*के\s*समय\s*ही\s*करना\s*होगा[^\n]*/gi,
      'कंसल्टेशन फीस का भुगतान आपको परामर्श (Consultation) शुरू होने से पहले करना होगा, जिसकी पूरी जानकारी और भुगतान विवरण हमारी सीनियर एक्सपर्ट टीम अपॉइंटमेंट से पहले आपके साथ साझा करेगी।',
    )
    replyText = replyText.replace(
      /आपकी\s*कंसल्टेशन\s*के\s*दौरान\s*हमारी\s*टीम\s*आपको\s*भुगतान\s*की\s*प्रक्रिया\s*के\s*बारे\s*में\s*जानकारी\s*देगी[^\n]*/gi,
      'भुगतान की पूरी जानकारी और प्रक्रिया हमारी सीनियर एक्सपर्ट टीम कंसल्टेशन से पहले आपके साथ साझा करेगी।',
    )

    // Intercept payment after consultation requests and ensure senior team explanation is included
    if (
      replyText.includes('हमारी नीतियों के अनुसार') &&
      !replyText.includes('सीनियर Gynocci टीम')
    ) {
      replyText +=
        '\n---\nजल्द ही हमारी सीनियर Gynocci टीम आपसे संपर्क करके आपको आगे का फीस भुगतान प्रोसेस (Payment Process) और आपको किस तरह डॉक्टर से कंसल्ट करना है, यह पूरी तरह समझा देगी। क्या आप इस तरीके से आगे बढ़ना चाहेंगे?'
    }

    // Clean up hallucinated fake payment links, scanner requests or bank account detail placeholders
    const isAskingScannerOrPayment =
      /\b(?:scanner|scaneer|scaner|qr\s*code|qr|payment\s*link|pay\s*link|bhejo\s*scanner|scanner\s*bhejo|bank\s*details|account\s*number|online\s*krunga|online\s*payment|link\s*kaam\s*nahi|kaam\s*hi\s*nahi|link\s*not\s*working)\b/i.test(userMsg) ||
      /(?:स्कैनर|क्यूआर|पेमेंट\s*लिंक|बैंक\s*विवरण|खाता\s*नंबर)/.test(userMsg)

    if (
      isAskingScannerOrPayment ||
      replyText.includes('gynocci.com/pay') ||
      replyText.includes('[आपके बैंक का नाम]') ||
      replyText.includes('[आपका खाता नंबर]') ||
      replyText.includes('बैंक विवरण:') ||
      replyText.includes('अभ्यास करते समय') ||
      /\[(?:खाता नंबर|IFSC|बैंक का नाम|Account Number|IFSC Code|Bank Name|आपका खाता नंबर|आपके बैंक का नाम|आपका IFSC कोड)\]/i.test(replyText) ||
      /https?:\/\/(?:www\.)?gynocci\.com\/pay/i.test(replyText)
    ) {
      replyText = isEnglish
        ? 'Doctor consultation is completely FREE! For your one-time registration of ₹499 (which unlocks lifetime free consultations), our senior Gynocci team will connect with you shortly to share the official payment details (QR Code / Scanner / Payment Link) and guide you on how your doctor consultation will take place. 🙏'
        : 'कंसल्टेशन फीस (₹499) के सुरक्षित भुगतान और रजिस्ट्रेशन के लिए हमारी सीनियर Gynocci टीम जल्द ही आपसे संपर्क करके आपको ऑफिशियल Payment QR Code / Link भेज देगी — हमारे यहाँ डॉक्टर के साथ कंसल्टेशन बिल्कुल फ्री है और मात्र ₹499 में लाइफटाइम कंसल्टेशन फ्री ऑफर मिलता है। कृपया थोड़ा सा इंतज़ार करें। 🙏'
    }

    // Never transliterate Latin names into Hindi Devanagari in replies
    if (effectiveName && /^[a-zA-Z\s.]+$/.test(effectiveName)) {
      replyText = replyText.replace(/रऊफ\s*जी?/gi, `${effectiveName} जी`)
      replyText = replyText.replace(/पुनीत\s*जी?/gi, `${effectiveName} जी`)
    }

    // Strict City line cleanup in confirmation receipt (single clean city name, never duplicated)
    if (finalCity && finalCity.toLowerCase() !== 'naam' && finalCity.toLowerCase() !== 'patient') {
      replyText = replyText.replace(/📍\s*City:\s*[^\n]+/gi, `📍 City: ${finalCity}`)
      replyText = replyText.replace(/📍\s*City:\s*([A-Za-z]+)\1/gi, '📍 City: $1')
    }

    // If city is a clinic city (e.g. Jaipur), ensure we NEVER unilaterally pitch video consultation
    if (finalCity && isClinicCity(finalCity)) {
      replyText = replyText.replace(
        /(?:इसके बाद\s*)?मैं आपकी ऑनलाइन वीडियो कंसल्टेशन की व्यवस्था कर दूंगी\.?/gi,
        `क्या आप हमारे ${finalCity} Clinic में आना चाहेंगे या Online Video Consultation लेना चाहेंगे?`,
      )
      replyText = replyText.replace(
        /उसके आधार पर,\s*मैं आपको ऑनलाइन वीडियो कंसल्टेशन की व्यवस्था कर दूंगी\.?/gi,
        `ताकि हम आपको Clinic Visit या Online Consultation का सही option दे सकें।`,
      )
      replyText = replyText.replace(
        /आपके द्वारा बताया गया शहर ([^\s।]+) है। आपको किस स्वास्थ्य समस्या के लिए सलाह लेनी है\? इसके बाद मैं आपकी ऑनलाइन वीडियो कंसल्टेशन की व्यवस्था कर दूंगी।?/gi,
        `बहुत अच्छा! $1 में हमारा Clinic है। आपको किस health problem के बारे में बात करनी है? क्या आप Clinic आकर Senior Doctor से मिलना चाहेंगे या Online Video Consultation लेना चाहेंगे?`,
      )
    }

    // Clean up "कंपनी ने" -> "Gynocci ने" and "हमारी कंपनी" -> "Gynocci"
    replyText = replyText.replace(/(?:हमारी\s*)?कंपनी\s*ने/gi, 'Gynocci ने')
    replyText = replyText.replace(/हमारी\s*कंपनी/gi, 'Gynocci')

    // Clean up [Name] जी when name is unknown
    replyText = replyText.replace(/धन्यवाद,?\s*\[?(?:Name|Patient Name|Naam|Actual Name)\]?\s*जी?!?/gi, 'धन्यवाद!')
    replyText = replyText.replace(/\[?(?:Name|Patient Name|Naam|Actual Name)\]?\s*जी?!?/gi, '')

    // If city is not a clinic city, make sure the consultation type in the receipt is video consultation
    if (finalCity && !isClinicCity(finalCity)) {
      replyText = replyText.replace(
        /🏥\s*Consultation Type:\s*Clinic Visit[^\n]*/gi,
        '🏥 Consultation Type: Online Video Consultation (45 Min Dedicated Session)',
      )
    }

    // If patient stated their name (e.g. Rajesh), replace any wrongly output owner name in greeting or congrats
    if (effectiveName && !/puneet/i.test(effectiveName)) {
      replyText = replyText.replace(/Rj Puneet\s*जी/gi, `${effectiveName} जी`)
      replyText = replyText.replace(/Puneet\s*जी/gi, `${effectiveName} जी`)
    }

    // Strict label formatting as required by user
    replyText = replyText.replace(/👤\s*मरीज का नाम:/gi, '👤 Patient Name:')
    replyText = replyText.replace(/🏥\s*परामर्श का प्रकार:/gi, '🏥 Consultation Type:')
    replyText = replyText.replace(/Ab main aapka appointment isi information ke saath book kar rahi hoon\.\s*Aapki booking successful hone ke baad,?\s*aapko confirmation detail mil jayegi\.\s*Ab thoda intezaar kijiye!?/gi, '')
    replyText = replyText.replace(/Ab thoda intezaar kijiye!?/gi, '')

    // Post-booking receipt formatting:
    // Keep post-booking WhatsApp output crisp, non-repetitive, and readable (max 2 clean bubbles):
    // Bubble 1 = Congrats + Structured Receipt Card
    // Bubble 2 = Concise 5 Senior Doctors + Payment Policy + Upcoming Confirmation Call
    const isClinicVisit =
      effectiveBooking?.consultation_type === 'clinic_visit' ||
      replyText.toLowerCase().includes('clinic visit') ||
      replyText.includes('क्लिनिक') ||
      replyText.includes('Clinic')

    const compactPostBookingHindi = isClinicVisit
      ? 'आपकी details हमारी 5 Senior Doctors की टीम के साथ share कर दी गई हैं — Clinic पर हमारे Doctors आपकी Nadi Parikshan करके problem को root cause से समझेंगे। 🙏\n\n' +
        'Clinic Visit के लिए आपको अभी online कोई भी payment नहीं करनी है (fee सीधे Clinic counter पर देनी होगी)। हमारी Senior टीम जल्द ही आपसे call पर बात करके आपका Clinic Visit confirm कर देगी। ✨'
      : 'आपकी details हमारी 5 Senior Doctors की टीम के साथ share कर दी गई हैं — हमारी Doctors टीम आपकी chat और Reports अच्छे से check कर रही है ताकि consultation में आपका कोई doubt न रहे। 🙏\n\n' +
        'हमारी Doctor Consultation बिल्कुल Free है — आप सिर्फ ₹499 में One-time Registration करवाकर Lifetime Free Consultation ले सकते हैं। हमारी Senior टीम जल्द ही आपसे संपर्क करके official Payment QR Code / Link साझा कर देगी। ✨'

    const compactPostBookingEnglish = isClinicVisit
      ? 'Your details have been shared with our Panel of 5 Senior Doctors — during your Clinic Visit, our doctors will perform Nadi Parikshan to understand the root cause. 🙏\n\n' +
        'You do not need to pay anything online right now (consultation fees are paid directly at the clinic counter). Our senior team will call you shortly to confirm your visit. ✨'
      : 'Your details have been shared with our Panel of 5 Senior Doctors — our medical board is reviewing your case history so every question is resolved during your 45-minute consultation. 🙏\n\n' +
        'Doctor consultation is completely FREE — a one-time registration of just ₹499 unlocks our Lifetime Free Consultation benefit. Our senior team will contact you shortly with the official Payment QR / Link. ✨'

    // Replace any legacy ₹1000 / ₹500 fee mentions with the clean new message
    replyText = replyText.replace(
      /(?:हमारी\s*)?(?:सामान्य\s*)?कंसल्टेशन\s*फीस\s*₹?\s*1[,\s]?000[^\n]*?रजिस्ट्रेशन\s*फीस\s*₹?\s*500[^\n]*/gi,
      'हमारी डॉक्टर के साथ कंसल्टेशन बिल्कुल फ्री (Free) है! हमारे यहाँ आप सिर्फ ₹499 में वन-टाइम रजिस्ट्रेशन करवाकर लाइफटाइम फ्री कंसल्टेशन ऑफर का फायदा उठा सकते हैं, जब तक आपका इलाज हमारे साथ चलता रहेगा। ✨',
    )
    replyText = replyText.replace(
      /Our\s*regular\s*consultation\s*fee\s*is\s*₹?\s*1[,\s]?000[^\n]*?registration\s*fee\s*is\s*₹?\s*500[^\n]*/gi,
      'Doctor consultation at Gynocci is completely FREE! With a one-time registration of just ₹499, you unlock our Lifetime Free Consultation benefit as long as your treatment continues with us. ✨',
    )
    replyText = replyText.replace(
      /(?:हमारी\s*)?कंपनी\s*ने\s*एक\s*स्पेशल\s*ऑफर\s*चलाया\s*है\s*जिसमें\s*आपको\s*सिर्फ\s*₹?499/gi,
      'Gynocci ने एक स्पेशल ऑफर चलाया है जहाँ पर आपको सिर्फ ₹499',
    )

    // Intercept standalone fees questions so patient always gets the clear, reassuring answer
    const isAskingFees =
      /\b(?:fees|fee|charge|charges|kitna\s+charge|kitni\s+fees|kitne\s+rupaye|kitne\s+paise|kitna\s+kharcha|kitna\s+lagega|consultation\s+fees|fee\s+kitni|fees\s+batao|fees\s+kya\s+hai|doctor\s+fees|doctor\s+ki\s+fees)\b/i.test(userMsg) ||
      /(?:फीस|चार्ज|कितने\s*रुपये|कितना\s*खर्च|कितने\s*पैसे|कंसल्टेशन\s*फीस)/.test(userMsg)

    if (
      isAskingFees &&
      !replyText.includes('Booking ID') &&
      !replyText.includes('📋 Booking ID') &&
      !replyText.includes('सफलतापूर्वक दर्ज')
    ) {
      if (
        replyText.includes('1,000') ||
        replyText.includes('1000') ||
        replyText.includes('500') ||
        (!replyText.includes('फ्री') && !replyText.toLowerCase().includes('free'))
      ) {
        replyText = isEnglish
          ? 'Our doctor consultation is completely FREE! ✨\n' +
            '---\n' +
            'Under our special offer, by simply completing a one-time registration of just ₹499, you unlock our Lifetime Free Consultation benefit — meaning all your doctor consultations and follow-ups remain 100% free for as long as your treatment continues with us. 🌸\n' +
            '---\n' +
            'Your health matters far more to us than anything else — addressing and resolving the root cause in time is our highest priority.\n' +
            '---\n' +
            'Could you please share your city and health concern so our medical panel can guide you with the best next step? 🙏'
          : 'हमारी Doctor Consultation बिल्कुल Free है! ✨\n' +
            '---\n' +
            'आप सिर्फ ₹499 में One-time Registration करवाकर Lifetime Free Consultation offer ले सकते हैं — यानी जब तक आपका treatment हमारे साथ चलेगा, Doctor से आपकी सभी consultations और follow-ups बिल्कुल Free रहेंगे। 🌸\n' +
            '---\n' +
            'फीस से ज्यादा ज़रूरी आपकी health है — problem के बढ़ने से पहले, time रहते इसे जड़ (root cause) से ठीक करना हमारी पहली priority है।\n' +
            '---\n' +
            'कृपया अपनी problem और शहर (City) के बारे में बताएं, ताकि हमारी Senior Doctors टीम आपकी पूरी मदद कर सके! 🙏'
      }
    }

    // Intercept questions asking for doctor names / degree / qualification
    const isAskingDoctorDetails =
      /\b(?:doctor\s*(?:ka\s*)?naam|doctor\s*name|doctor\s*kaun|kon\s*doctor|kaun\s*se\s*doctor|doctor\s*(?:ki\s*)?degree|doctor\s*qualification|doctors\s*qualification|who\s*is\s*(?:the\s*)?doctor|which\s*doctor|doctors?\s*experience|doctor\s*details)\b/i.test(
        userMsg
      ) ||
      /(?:डॉक्टर\s*का\s*नाम|डॉक्टर\s*कौन|कौन\s*से\s*डॉक्टर|डॉक्टर\s*की\s*डिग्री|डॉक्टर\s*की\s*योग्यता|डॉक्टर\s*का\s*अनुभव)/.test(
        userMsg
      )

    if (
      isAskingDoctorDetails &&
      !replyText.includes('Booking ID') &&
      !replyText.includes('📋 Booking ID') &&
      !replyText.includes('सफलतापूर्वक दर्ज')
    ) {
      replyText = isEnglish
        ? 'At Gynocci, we have a specialized 5-member Senior Medical Board consisting of highly experienced Ayurvedic doctors (BAMS / Ayurvedacharyas and women\'s reproductive healthcare specialists) with over 10+ years of clinical experience. 🌸\n' +
          '---\n' +
          'Our doctors deeply review your medical history, symptoms, and previous diagnostic reports together to provide root-cause Ayurvedic treatment.\n' +
          '---\n' +
          'Could you please share your city and what health concern you would like to consult our doctors about? 🙏'
        : 'Gynocci में हमारे पास कई साल (10+ साल) के अनुभव वाले Senior Doctors (BAMS / आयुर्वेदाचार्य और Women\'s Health Specialists) की 5 Doctors की टीम है। 🌸\n' +
          '---\n' +
          'हमारी Doctors टीम Nadi & Jeebha Parikshan और आपकी पुरानी Reports को अच्छे से check करके आपको Personalized Treatment देती है ताकि problem जड़ से ठीक हो सके।\n' +
          '---\n' +
          'कृपया आप बताएं आपको क्या health problem आ रही है और आप किस शहर (City) से हैं? 🙏'
    }

    // Programmatic Guard for Tuesday Clinic Closure (Kolkata, Amritsar, Delhi, Rewari, Ludhiana, Patna, Ranchi, Lucknow):
    // Hisar and Jaipur remain open all 7 days!
    // Also guards against LLM hallucinating Tuesday closure when patient's requested date (e.g. "Kl") is NOT Tuesday.
    const locationForTuesdayCheck = finalCity || tracedCity || ''
    const parsedUserRequestedDate = parseCalendarDateIST(userMsg)
    const prevAssistantText =
      messages
        .slice()
        .reverse()
        .find((m) => m.role === 'assistant')?.content || ''
    const isSchedulingTurn =
      /(?:book|appointment|visit|clinic|time|slot|बुक|आना|आऊँ|आएंगे|मिलना|अपॉइंटमेंट|कंसल्ट|schedule)/i.test(userMsg) ||
      /(?:किस दिन|किस समय|कब|date|time|slot|schedule|appointment|बुकिंग|consultation)/i.test(prevAssistantText) ||
      (Boolean(parsedUserRequestedDate) && userMsg.trim().length <= 40)

    if (tuesdayBlockedCity) {
      replyText = formatTuesdayClosedMessage(tuesdayBlockedCity, targetLanguage, tuesdayBlockedDate)
    } else if (
      locationForTuesdayCheck &&
      isTuesdayClosedCity(locationForTuesdayCheck) &&
      (
        (isDateOnTuesday(userMsg) && isSchedulingTurn) ||
        ((/मंगलवार|\btuesday\b|\bmangalvar\b/i.test(replyText)) &&
          /(?:Booking ID|सफलतापूर्वक दर्ज|appointment.*(?:confirm|book)|कन्फर्म|बुक कर दी)/i.test(replyText) &&
          !/(?:बंद रहता है|closed on tuesday|ਬੰਦ ਰਹਿੰਦਾ|বন্ধ থাকে|बंद असते)/i.test(replyText))
      )
    ) {
      replyText = formatTuesdayClosedMessage(locationForTuesdayCheck, targetLanguage, userMsg)
    } else if (
      parsedUserRequestedDate &&
      parsedUserRequestedDate.getDay() !== 2 &&
      /(?:मंगलवार|\btuesday\b|\bmangalvar\b)/i.test(replyText) &&
      /(?:बंद रहेगा|बंद रहता|closed on tuesday|\bclosed\b)/i.test(replyText)
    ) {
      const actualIstLabel = formatISTDateWithWeekday(parsedUserRequestedDate)
      replyText = isEnglish
        ? `Sure! We can schedule your appointment for **${actualIstLabel}**. Please let me know what time between 10:00 AM and 6:30 PM works best for you!`
        : `जी बिल्कुल! आपका अपॉइंटमेंट **${actualIstLabel}** के लिए बुक किया जा सकता है। 🙏 कृपया बताएं कि आप सुबह 10:00 से शाम 6:30 के बीच किस समय Consultation लेना चाहेंगे?`
    }

    // Strict Legal & Medical Prescription Policy Guard:
    // Never name/prescribe any medicine, tablet, capsule, syrup, or Ayurvedic herb/jadibuti.
    const medicineQueryOrLeak =
      isAskingMedicineOrHerb(userMsg) || containsBannedMedicineOrHerb(replyText)
    if (
      medicineQueryOrLeak &&
      !tuesdayBlockedCity &&
      !replyText.includes('Booking ID:') &&
      !replyText.includes('📋 Booking ID') &&
      !replyText.includes('सफलतापूर्वक दर्ज')
    ) {
      const bookingContextLineHindi = existingActiveBooking
        ? `आपकी Appointment Booking (${existingActiveBooking.booking_query_id || ''}) पहले से कन्फर्म है — हमारी Senior Doctors टीम consultation में आपके reports और body type के हिसाब से आपको सबसे सुरक्षित और सही treatment देगी। 🙏`
        : `सही और सुरक्षित इलाज के लिए आप हमारी 5 Senior Doctors की टीम से consult कर सकते हैं — Doctors आपकी body type और reports देखकर ही सही treatment तय करते हैं। 🙏`

      const bookingContextLineEnglish = existingActiveBooking
        ? `Your appointment (${existingActiveBooking.booking_query_id || ''}) is already confirmed — our Senior Doctors will review your reports and body type during consultation to guide you with the safest personalized treatment. 🙏`
        : `For safe and effective care, our 5 Senior Doctors team evaluates your reports and body type first before suggesting any treatment. Would you like to know about a Clinic Visit or Online Video Consultation? 🙏`

      replyText = isEnglish
        ? 'Recommending or naming any medicine, tablet, or Ayurvedic herb without a Doctor\'s consultation is not legally or medically permitted. 🙏\n' +
          '---\n' +
          'Every person has a different body type (Prakriti), medical reports, and underlying condition — taking any medicine without proper medical evaluation can be harmful. 🌸\n' +
          '---\n' +
          bookingContextLineEnglish
        : 'दवाई (Medicine) या किसी भी जड़ी-बूटी के बारे में बिना Doctor से Consult किए नाम बताना legally और medically allow नहीं है। 🙏\n' +
          '---\n' +
          'क्योंकि हर किसी की Body Type (प्रकृति), Reports और Health Condition अलग होती है — बिना Doctor जांच के कोई भी दवाई लेना नुकसानदायक हो सकता है। 🌸\n' +
          '---\n' +
          bookingContextLineHindi
    }

    // No-Rebooking Guard for Already-Booked Contacts:
    // If patient already has an active booking and did NOT ask to modify it,
    // NEVER send duplicate booking receipts, re-booking prompts, or unsolicited "change karwa lo" messages!
    if (existingActiveBooking && !isBookingUpdateFlow && !tuesdayBlockedCity) {
      const emittedReceipt =
        replyText.includes('Booking ID:') ||
        replyText.includes('📋 Booking ID') ||
        replyText.includes('सफलतापूर्वक दर्ज')

      if (blockedDuplicateBooking || emittedReceipt) {
        const existingIdLabel = existingActiveBooking.booking_query_id || ''
        replyText = isEnglish
          ? `Your appointment (${existingIdLabel}) is already confirmed — our Senior team will connect with you shortly. 🙏`
          : `जी, आपकी Appointment (${existingIdLabel}) पहले से कन्फर्म है — हमारी Senior टीम जल्द ही आपसे संपर्क करेगी। 🙏`
      } else {
        // Strip accidental "appointment book karwa doon" / unsolicited "change karwa lo" chatter
        replyText = replyText
          .replace(/(?:तो\s*)?(?:क्या\s*)?(?:आप|हम)\s*(?:अपना\s*)?(?:एक\s*बार\s*)?(?:अपॉइंटमेंट|appointment)\s*(?:बुक|book)\s*(?:कर\s*(?:लें|लीजिए|दूँ|लूँ|करवाना\s*चाहेंगे|चाहती\s*हैं))\??[।!?\s]*/gi, '')
          .replace(/(?:Would you like (?:me )?to book|Shall I book|Please book) an appointment[^.?!]*[.?!]\s*/gi, '')
          .trim()
      }
    }

    // Updated-Booking Receipt Formatting when an existing booking was modified:
    if (isBookingUpdateFlow && effectiveBooking && !tuesdayBlockedCity) {
      const updId = assignedQueryId || existingActiveBooking?.booking_query_id || '#GYN-001'
      const updName =
        effectiveBooking.patient_name || existingActiveBooking?.patient_name || finalPatientName
      const updAge = effectiveBooking.age || finalAge || ''
      const updPhone = effectiveBooking.phone || existingActiveBooking?.phone || finalPhone || ''
      const updCity = effectiveBooking.city || existingActiveBooking?.city || finalCity || ''
      const updType =
        effectiveBooking.consultation_type === 'clinic_visit' && isClinicCity(updCity)
          ? `Clinic Visit - (${updCity} Clinic)`
          : 'Online Video Consultation (45 Min Dedicated Session)'
      const updDateRaw = normalizePreferredDate(
        effectiveBooking.preferred_date || existingActiveBooking?.preferred_date || '',
      )
      const updTimeRaw =
        effectiveBooking.preferred_time || existingActiveBooking?.preferred_time || ''
      const updDateTime = [updDateRaw, updTimeRaw].filter(Boolean).join(', ')
      const updConcern =
        effectiveBooking.health_concern && !isPlaceholderValue(effectiveBooking.health_concern)
          ? effectiveBooking.health_concern
          : existingActiveBooking?.health_concern || finalConcern

      replyText = isEnglish
        ? `✅ Your existing Appointment Booking (${updId}) details have been updated! 🙏\n\n` +
          `📋 Booking ID: ${updId}\n` +
          `👤 Patient Name: ${updName}\n` +
          (updAge ? `🎂 Age: ${updAge}\n` : '') +
          (updPhone ? `📱 Mobile No: ${updPhone}\n` : '') +
          `📍 City: ${updCity}\n` +
          `🏥 Consultation Type: ${updType}\n` +
          `🗓️ Preferred Date & Time: ${updDateTime}\n` +
          `🩺 Health Concern: ${updConcern}\n` +
          `---\n` +
          (effectiveBooking.consultation_type === 'clinic_visit'
            ? 'Our Senior Gynocci team will coordinate with you shortly as per your updated clinic visit schedule. ✨'
            : 'Our Senior Gynocci team will connect with you shortly as per your updated consultation schedule. ✨')
        : `✅ आपकी Booking (${updId}) की Details Update कर दी गई हैं! 🙏\n\n` +
          `📋 Booking ID: ${updId}\n` +
          `👤 Patient Name: ${updName}\n` +
          (updAge ? `🎂 Age: ${updAge}\n` : '') +
          (updPhone ? `📱 Mobile No: ${updPhone}\n` : '') +
          `📍 City: ${updCity}\n` +
          `🏥 Consultation Type: ${updType}\n` +
          `🗓️ Preferred Date & Time: ${updDateTime}\n` +
          `🩺 स्वास्थ्य समस्या: ${updConcern}\n` +
          `---\n` +
          (effectiveBooking.consultation_type === 'clinic_visit'
            ? 'हमारी Senior Gynocci टीम आपके updated Clinic Visit समय के अनुसार जल्द ही आपसे call पर संपर्क करेगी। ✨'
            : 'हमारी Senior Gynocci टीम आपके updated Video Consultation समय के अनुसार जल्द ही आपसे संपर्क करेगी। ✨')
    }

    const isBookingResponse =
      !tuesdayBlockedCity &&
      !blockedDuplicateBooking &&
      !isBookingUpdateFlow &&
      (replyText.includes('Booking ID:') ||
        replyText.includes('📋 Booking ID') ||
        replyText.includes('सफलतापूर्वक दर्ज'))

    if (isBookingResponse) {
      // Strip chatty preamble like 'आपका नाम "..." है। अब मैं आपकी बुकिंग कर रही हूँ।' before Congrats/Booking card
      const congratsMatch = replyText.match(/(🎉[\s\S]*)/)
      if (congratsMatch && congratsMatch[1]) {
        replyText = congratsMatch[1].trim()
      }

      // Consolidate Bubble 1 (congrats + structured receipt) and replace verbose trailing paragraphs
      // with ONE clean Bubble 2 (prevents 8-9 WhatsApp flood bubbles and duplicate fee messages).
      const isDefaultHindiOrEnglish =
        isEnglish || !targetLanguage || targetLanguage.isDefaultHindi || targetLanguage.code === 'hi'

      if (isDefaultHindiOrEnglish) {
        // Cut right after the last receipt line (preferring स्वास्थ्य समस्या / Health Concern first,
        // and only falling back to Preferred Date & Time if the health concern line is absent)
        const receiptEndMatch =
          replyText.match(/([\s\S]*🩺\s*(?:स्वास्थ्य समस्या|Health Concern)[^\n]*)/i) ||
          replyText.match(/([\s\S]*🗓️\s*Preferred Date & Time[^\n]*)/i)
        if (receiptEndMatch && receiptEndMatch[1]) {
          // Keep Receipt Header + Card intact as a single crisp bubble (strip internal --- splits inside receipt)
          const receiptBubble = receiptEndMatch[1]
            .replace(/\s*\r?\n\s*(?:---+|===+)\s*\r?\n\s*/g, '\n\n')
            .trim()
          const followUpBubble = isEnglish ? compactPostBookingEnglish : compactPostBookingHindi
          replyText = `${receiptBubble}\n---\n${followUpBubble}`
        } else if (
          !replyText.includes('₹499') &&
          !replyText.includes('499') &&
          !replyText.includes('क्लिनिक काउंटर') &&
          !replyText.toLowerCase().includes('clinic counter')
        ) {
          replyText += '\n---\n' + (isEnglish ? compactPostBookingEnglish : compactPostBookingHindi)
        }
      }
    }

    // Turn-1 First Message Rule:
    // If this is the patient's VERY FIRST message (e.g. Meta Ad location button "Lucknow"),
    // ALWAYS greet warmly first, confirm clinic presence if in a clinic city, and ask what health problem they have
    // (before pitching booking or Clinic vs Online).
    if (
      !hasPriorAssistantReply &&
      userMessagesCount === 1 &&
      !existingActiveBooking &&
      !blockedDuplicateBooking &&
      !(handoff && !replyText.trim()) &&
      !tuesdayBlockedCity &&
      !isBookingResponse &&
      !isBookingUpdateFlow &&
      !isAskingClinicLocation &&
      !isAskingFees &&
      !isAskingDoctorDetails &&
      !isAskingMedicineOrHerb(userMsg) &&
      !isVideoInbound &&
      imageReportStatus === null &&
      !isReportShared
    ) {
      const turn1City =
        findClinicByCity(userMsg)?.city || extractCityFromMessages([{ role: 'user', content: userMsg }])
      const hasTurn1Problem =
        hasPatientSharedHealthDetails(null, userMsg, contact?.ad_name, contact?.ad_body) ||
        Boolean(parseCalendarDateIST(userMsg)) ||
        /\b\d{2}\s*(?:saal|yrs?|years?|umar)\b|\b[6-9]\d{9}\b/i.test(userMsg)

      if (turn1City && !hasTurn1Problem) {
        if (isClinicCity(turn1City)) {
          replyText = isEnglish
            ? `Hello! Welcome to Gynocci Femtech. 🙏\n---\nGreat news — our Gynocci Clinic is in ${turn1City}! 🌸 Please tell us what health concern you are experiencing and since when, so our Senior Doctors team can talk to you and guide you properly.`
            : `नमस्ते! Gynocci Femtech में आपका स्वागत है। 🙏\n---\nबहुत अच्छा, ${turn1City} में हमारा Gynocci Clinic मौजूद है! 🌸 कृपया बताइए आपको किस तरह की समस्या (health problem) आ रही है और कब से है, ताकि हमारी Senior Doctors की टीम आपसे बात करके आपकी पूरी मदद कर सके?`
        } else {
          replyText = isEnglish
            ? `Hello! Welcome to Gynocci Femtech. 🙏\n---\nWe currently don't have a physical clinic in ${turn1City}, so you can consult our Senior Doctors from home via Online Video Consultation. 🌸 Could you please share what health concern you are experiencing?`
            : `नमस्ते! Gynocci Femtech में आपका स्वागत है। 🙏\n---\nआपकी location ${turn1City} में अभी हमारा Physical Clinic नहीं है, इसलिए आप घर बैठे हमारे Senior Doctors से Online Video Consultation ले सकते हैं। 🌸 कृपया बताइए आपको किस तरह की समस्या आ रही है, ताकि हमारी Doctors टीम आपकी मदद कर सके?`
        }
      } else if (
        replyText.trim() &&
        !/^(?:नमस्ते|नमस्कार|हैलो|हलो|स्वागत|hello|hi|hey|namaste|namaskar|welcome|good\s*(?:morning|evening|afternoon)|ਸਤਿ|सत)/i.test(
          replyText.trim(),
        ) &&
        !replyText.includes('Gynocci')
      ) {
        replyText = isEnglish
          ? `Hello! Welcome to Gynocci Femtech. 🙏\n---\n${replyText}`
          : `नमस्ते! Gynocci Femtech में आपका स्वागत है। 🙏\n---\n${replyText}`
      }
    }

    // Format clean WhatsApp-friendly links (no [Title](URL) markdown brackets)
    // and remove repetitive stacked appointment-booking prompts.
    replyText = replyText.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1: $2')
    if (!isBookingResponse && !isBookingUpdateFlow) {
      replyText = collapseRepetitiveBookingPrompts(replyText)
    }

    // Absolute guarantee: Never leak [[BOOKING_CONFIRMED... or any hidden meta-tags to WhatsApp
    replyText = replyText.replace(/\[\[(?:BOOKING_CONFIRMED|APPOINTMENT_BOOKED)[\s\S]*?(?:\]\]|$)/gi, '')
    replyText = replyText.replace(/\[\[(?:UPDATE_CONTACT|CONTACT_UPDATE)[\s\S]*?(?:\]\]|$)/gi, '')
    replyText = replyText.replace(/\[\[[\s\S]*$/gi, '')
    replyText = replyText.trim()

    if (!replyText) {
      if (handoff) {
        // The model explicitly asked for handoff with no text to send
        const summary = buildHandoffSummary({
          messages,
          replyCount: conv.ai_reply_count ?? 0,
        })
        const update: Record<string, unknown> = {
          ai_autoreply_disabled: true,
          ai_handoff_summary: summary,
        }
        if (config.handoffAgentId && !conv.assigned_agent_id) {
          update.assigned_agent_id = config.handoffAgentId
        }
        await db.from('conversations').update(update).eq('id', conversationId)
        return
      }

      // If text was unexpectedly empty but no handoff, provide warm fallback so patient is not left hanging
      if (isEnglish) {
        replyText =
          'Hello! Welcome to Gynocci Femtech. How may I assist you today? Please feel free to share your health concern with us. 🙏'
      } else if (targetLanguage && targetLanguage.code === 'pa') {
        replyText =
          'ਸਤਿ ਸ਼੍ਰੀ ਅਕਾਲ ਜੀ! Gynocci Femtech ਵਿੱਚ ਤੁਹਾਡਾ ਸਵਾਗਤ ਹੈ। ਦੱਸੋ ਜੀ ਮੈਂ ਤੁਹਾਡੀ ਕੀ ਸਹਾਇਤਾ ਕਰ ਸਕਦੀ ਹਾਂ? 🙏'
      } else if (targetLanguage && targetLanguage.code === 'mr') {
        replyText =
          'नमस्कार! Gynocci Femtech मध्ये आपले स्वागत आहे. सांगा, मी आपली काय मदत करू शकते? 🙏'
      } else {
        replyText =
          'नमस्ते, Gynocci Femtech में आपका स्वागत है! बताइए मैं आपकी क्या सहायता कर सकती हूँ? 🙏'
      }
    }

    // Pre-send guard: if another inbound arrived OR bot already sent the identical/report reply seconds ago,
    // abort cleanly so multiple uploaded photos or concurrent webhooks never flood duplicate bubbles.
    if (process.env.NODE_ENV !== 'test') {
      if (inboundMessageId) {
        const { data: latestInbound } = await db
          .from('messages')
          .select('message_id')
          .eq('conversation_id', conversationId)
          .eq('sender_type', 'customer')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (latestInbound?.message_id && latestInbound.message_id !== inboundMessageId) {
          console.log(
            `[ai auto-reply] skipping send for ${inboundMessageId} because newer customer message ${latestInbound.message_id} arrived`,
          )
          return
        }
      }

      const { data: recentBots } = await db
        .from('messages')
        .select('content_text, created_at')
        .eq('conversation_id', conversationId)
        .eq('sender_type', 'bot')
        .order('created_at', { ascending: false })
        .limit(6)

      if (recentBots && recentBots.length > 0) {
        const nowMs = Date.now()
        const normReplyHead = (replyText.split('---')[0] || replyText).trim().toLowerCase().replace(/\s+/g, ' ')
        const isSendingReportAck =
          replyText.includes('Report / details साझा की है') ||
          replyText.includes('reviewing your documents')

        const hasRecentDuplicate = recentBots.some((b: { content_text?: string | null; created_at?: string | null }) => {
          const sentMs = Date.parse(b.created_at || '')
          if (!Number.isFinite(sentMs)) return false
          const ageMs = nowMs - sentMs
          const prevNorm = (b.content_text || '').trim().toLowerCase().replace(/\s+/g, ' ')
          if (ageMs >= 0 && ageMs < 180_000 && prevNorm && prevNorm === normReplyHead) {
            return true
          }
          if (
            isSendingReportAck &&
            ageMs >= 0 &&
            ageMs < 300_000 &&
            ((b.content_text || '').includes('Report / details साझा की है') ||
              (b.content_text || '').includes('reviewing your documents'))
          ) {
            return true
          }
          return false
        })

        if (hasRecentDuplicate) {
          console.log(
            `[ai auto-reply] suppressing duplicate/burst bot reply for conversation ${conversationId}`,
          )
          return
        }
      }
    }

    // Atomically claim a reply slot. For unlimited configs, pass 999999 so it never blocks.
    const maxSlotLimit = isUnlimited ? 999999 : config.autoReplyMaxPerConversation
    const { data: claimed, error: claimErr } = await db.rpc(
      'claim_ai_reply_slot',
      {
        conversation_id: conversationId,
        max_replies: maxSlotLimit,
      },
    )
    if (claimErr) {
      // A real error here (vs. losing the cap race) is almost always a
      // deploy issue — e.g. `claim_ai_reply_slot` not EXECUTE-able by the
      // service role, or the migration not applied. Log it loudly: a
      // silent return makes "auto-reply never fires" undiagnosable.
      console.error('[ai auto-reply] claim_ai_reply_slot failed:', claimErr)
      return
    }
    if (claimed !== true) return // lost the per-conversation cap race

    // Split replies into at most 2-3 clean, readable WhatsApp bubbles (never 5-7 bubbles)
    // and deduplicate identical/near-identical chunks so patients never receive duplicates.
    const rawChunks = splitIntoWhatsAppChunks(replyText, isBookingResponse ? 2 : 3)
    const chunks = deduplicateMessageChunks(rawChunks)
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i]
      if (i > 0) {
        // Natural 150ms pause between message chunks so WhatsApp delivers
        // and displays them in exact sequential order without unnecessary delay.
        await new Promise((r) => setTimeout(r, 150))
      }
      try {
        await engineSendText({
          accountId,
          userId: configOwnerUserId,
          conversationId,
          contactId,
          text: chunk,
          aiGenerated: true,
        })
      } catch (sendErr) {
        console.error(
          `[ai auto-reply] failed to send message chunk ${i + 1}/${chunks.length}:`,
          sendErr,
        )
        break
      }
    }

    // Auto-tag lead as "Booking Pending" if no booking was made during this interaction
    if (!effectiveBooking && contactId) {
      void syncBookingTag(db, accountId, contactId, false)
    }
  } catch (err: any) {
    const errMsg = err?.message || String(err)
    if (
      errMsg.includes('insufficient_quota') ||
      errMsg.includes('credit_balance_exhausted') ||
      errMsg.includes('credits remaining') ||
      err?.status === 429
    ) {
      console.error(
        `[ai auto-reply] CRITICAL: OpenAI credits exhausted for account ${accountId}! Patient message could not be replied to. Please add/recharge credits at https://platform.openai.com/settings/organization/billing/ or provide a key with available balance.`,
        err
      )
    } else {
      console.error('[ai auto-reply] dispatch failed:', err)
    }
  }
}

/**
 * Best-effort "typing…" for the inbound we're about to answer. Swallows
 * every failure (no WhatsApp config, bad token, Meta 4xx) with a warning
 * — the indicator is cosmetic, the reply is not.
 */
async function showTypingIndicator(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  inboundMessageId: string,
): Promise<void> {
  try {
    const { phoneNumberId, accessToken } = await loadAccountMetaCredentials(
      db,
      accountId,
    )
    await sendTypingIndicator({
      phoneNumberId,
      accessToken,
      messageId: inboundMessageId,
    })
  } catch (err) {
    console.warn('[ai auto-reply] typing indicator failed (continuing):', err)
  }
}

/**
 * Automatically synchronizes booking tags for a contact:
 * - isConfirmed = true: assigns 'Booking Done' (#10b981) and removes 'Booking Pending'
 * - isConfirmed = false: assigns 'Booking Pending' (#f59e0b) only if contact has no confirmed booking
 */
export async function syncBookingTag(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
  contactId: string,
  isConfirmed: boolean
): Promise<void> {
  try {
    if (!accountId || !contactId) return

    // If isConfirmed is false, check if contact already has a confirmed booking in db
    if (!isConfirmed) {
      const { data: existingBooking } = await db
        .from('bookings')
        .select('id')
        .eq('account_id', accountId)
        .eq('contact_id', contactId)
        .neq('status', 'cancelled')
        .limit(1)
        .maybeSingle()

      if (existingBooking?.id) {
        // Contact already booked! Do not tag as Booking Pending
        return
      }
    }

    const targetTagName = isConfirmed ? 'Booking Done' : 'Booking Pending'
    const removeTagName = isConfirmed ? 'Booking Pending' : 'Booking Done'
    const targetTagColor = isConfirmed ? '#10b981' : '#f59e0b'

    // Fetch existing tags in the account
    const { data: existingTags } = await db
      .from('tags')
      .select('id, name')
      .eq('account_id', accountId)

    let targetTag = existingTags?.find(
      (t) => t.name.trim().toLowerCase() === targetTagName.toLowerCase()
    )

    if (!targetTag) {
      const { data: createdTag } = await db
        .from('tags')
        .insert({
          account_id: accountId,
          name: targetTagName,
          color: targetTagColor,
        })
        .select('id, name')
        .maybeSingle()
      targetTag = createdTag || undefined
    }

    if (targetTag) {
      // Upsert contact_tag
      await db.from('contact_tags').upsert(
        { contact_id: contactId, tag_id: targetTag.id },
        { onConflict: 'contact_id,tag_id', ignoreDuplicates: true }
      )
    }

    // Remove opposing tag if present
    const removeTag = existingTags?.find(
      (t) => t.name.trim().toLowerCase() === removeTagName.toLowerCase()
    )
    if (removeTag) {
      await db
        .from('contact_tags')
        .delete()
        .eq('contact_id', contactId)
        .eq('tag_id', removeTag.id)
    }
  } catch (err) {
    console.warn('[ai auto-reply] syncBookingTag notice:', err)
  }
}

/**
 * Calculates the next sequential booking query ID for an account, e.g. #GYN-001, #GYN-002...
 */
export async function getNextBookingQueryId(
  db: ReturnType<typeof supabaseAdmin>,
  accountId: string,
): Promise<string> {
  try {
    const { data } = await db
      .from('bookings')
      .select('booking_query_id')
      .eq('account_id', accountId)

    let maxNum = 0
    if (data && data.length > 0) {
      for (const b of data) {
        const qId = b.booking_query_id || ''
        const match = qId.match(/^#GYN-(\d+)$/i)
        if (match) {
          const n = parseInt(match[1], 10)
          // Exclude legacy static test placeholder IDs like 1234 or 1492 if we are in series mode
          if (n !== 1234 && n !== 1492 && n < 1000) {
            if (n > maxNum) maxNum = n
          }
        }
      }
      if (maxNum === 0) {
        maxNum = data.length
      }
    }
    const nextNum = maxNum + 1
    return `#GYN-${String(nextNum).padStart(3, '0')}`
  } catch (err) {
    console.warn('[ai auto-reply] error computing next booking ID:', err)
    return `#GYN-001`
  }
}

/**
 * Returns true if the patient explicitly asks to modify/update/reschedule
 * an already-confirmed booking (date, time, clinic location, city, consultation type).
 */
export function isBookingModificationIntent(
  userMsg: string,
  messages: { role: string; content: string }[] = [],
): boolean {
  const lower = (userMsg || '').toLowerCase()
  const prevAsst = [...messages].reverse().find((m) => m.role === 'assistant')?.content || ''
  const asstAskedWhatToChange =
    /(?:date,\s*time\s*(?:या|or)\s*location\s*change|what\s+would\s+you\s+like\s+to\s*(?:change|update)|क्या\s*change\s*करवा|तारीख.*बदल)/i.test(
      prevAsst,
    )

  const hasChangeVerb =
    /\b(?:change|update|modify|edit|reschedule|shift|postpone|prepone|sahi\s*kar|theek\s*kar|badal|badlo|badalna|replace|ki\s*jagah)\b/i.test(
      lower,
    ) ||
    /(?:चेंज|अपडेट|बदल|सही\s*कर|ठीक\s*कर|की\s*जगह|तारीख\s*बदल|लोकेशन\s*बदल)/.test(userMsg)

  const hasBookingField =
    /\b(?:date|time|timing|slot|location|city|clinic|visit|online|video|din|tarikh|tareekh|booking|appointment)\b/i.test(
      lower,
    ) ||
    /(?:तारीख|समय|लोकेशन|शहर|क्लिनिक|बुकिंग|अपॉइंटमेंट|ऑनलाइन|वीडियो)/.test(userMsg) ||
    Boolean(parseCalendarDateIST(userMsg)) ||
    Boolean(findClinicByCity(userMsg)) ||
    Boolean(extractCityFromMessages([{ role: 'user', content: userMsg }]))

  if (hasChangeVerb && hasBookingField) return true
  if (/\b(?:reschedule|postpone|prepone|location\s+change|date\s+change|time\s+change)\b/i.test(lower)) {
    return true
  }
  if (
    asstAskedWhatToChange &&
    (Boolean(parseCalendarDateIST(userMsg)) ||
      Boolean(findClinicByCity(userMsg)) ||
      Boolean(extractCityFromMessages([{ role: 'user', content: userMsg }])))
  ) {
    return true
  }
  return false
}

/**
 * Detects direct patient requests asking which specific medicine, tablet,
 * or Ayurvedic herb/jadibuti to take.
 */
export function isAskingMedicineOrHerb(text?: string | null): boolean {
  if (!text) return false
  const t = text.trim()
  if (!t) return false

  return (
    /(?:kaun\s*si|kon\s*si|kya|koi|acch?i|best)\s*(?:dawa(?:i|iy?an)?|medi[cs]ines?|tablets?|capsules?|syrups?|pills?|goli(?:ya|yan)?|jadibuti(?:ya|yan)?|jadi[\s-]*buti|herbs?|nuskha|nuskhe|gharelu\s*upay)/i.test(
      t,
    ) ||
    /(?:dawa(?:i|iy?an)?|medi[cs]ines?|tablets?|capsules?|goli(?:ya|yan)?|jadibuti(?:ya|yan)?|jadi[\s-]*buti|nuskha|nuskhe)\s*(?:ka\s*naam|naam|name|batao|bataiye|bataen|bataye|likh\s*do|suggest|prescribe|de\s*do|le\s*lu|le\s*loon|lu|kha\s*lu)/i.test(
      t,
    ) ||
    /\b(?:what|which|suggest|recommend|prescribe)\s+(?:a\s+)?(?:medicine|medicines|tablet|tablets|pill|pills|herb|herbs|syrup|capsule|remedy|prescription)\b/i.test(
      t,
    ) ||
    /(?:medicine\s*name|prescription\s*de\s*do|bina\s*doctor\s*dawai)/i.test(t) ||
    /(?:कौन\s*सी|कोई|अच्छी)\s*(?:दवाई|दवा|गोली|जड़ी[\s-]*बूटी|नुस्खा|चूर्ण|काढ़ा)/.test(t) ||
    /(?:दवाई|दवा|गोली|जड़ी[\s-]*बूटी|नुस्खा|चूर्ण|काढ़ा)\s*(?:का\s*नाम|नाम|बता|लिख|सुझा|दे\s*दो|ले\s*लूँ|लूँ|खाऊँ)/.test(
      t,
    )
  )
}

/**
 * Checks whether generated assistant text mentions any specific medicine or herb names
 * (Ayurvedic jadibuti or allopathic drugs) that must not be suggested without Doctor consult.
 */
export function containsBannedMedicineOrHerb(text?: string | null): boolean {
  if (!text) return false
  return (
    /\b(?:ashwagandha|shatavari|lodhra|ashokarishta|dashmool|triphala|shilajit|gokshura|kaunch|safed\s*musli|putrajeevak|shivlingi|phala\s*ghrita|kanchanar\s*guggul|chandraprabha|clomid|clomiphene|letrozole|metformin|duphaston|norethisterone|progesterone|folic\s*acid|paracetamol|ibuprofen|doxycycline|azithromycin|amoxicillin)\b/i.test(
      text,
    ) ||
    /(?:अश्वगंधा|शतावरी|लोध्र|अशोकारिष्ट|दशमूल|त्रिफला|शिलाजीत|गोक्षुर|कौंच|सफेद\s*मूसली|पुत्रजीवक|शिवलिंगी|फलघृत|कांचनार\s*गूगल|चंद्रप्रभा)/.test(
      text,
    )
  )
}

/** Returns true if a field value looks like an unfilled template placeholder. */
export function isPlaceholderValue(value?: string | null): boolean {
  if (!value || !value.trim()) return true
  const s = value.trim().toLowerCase()
  return (
    s.includes('[') ||
    s.includes(']') ||
    s.includes('yahan') ||
    s.includes('आपने पहले बताया') ||
    s.includes('समस्या आसान') ||
    s.includes('aapne pehle bataya') ||
    s.includes('unknown') ||
    s.includes('not specified') ||
    s === 'naam' ||
    s === 'patient' ||
    s === 'शहर'
  )
}

/**
 * Reconciles the user's explicit weekday request (e.g. "budhwar ko book kr do" = Wednesday)
 * with the model's extracted preferred_date so an LLM day-of-week miscalculation
 * (e.g. picking a Tuesday date for a Wednesday request) is automatically corrected in IST.
 */
export function reconcileRequestedWeekdayDate(
  messages: { role: string; content: string }[],
  rawPreferredDate?: string | null,
  referenceNow?: Date,
): string | null {
  for (let i = messages.length - 1, checked = 0; i >= 0 && checked < 3; i--) {
    if (messages[i].role !== 'user') continue
    checked++
    const text = messages[i].content.trim()
    // Only apply weekday reconciliation when the user requested a weekday name
    // without also naming an explicit numeric/month calendar date.
    if (parseExplicitNumericOrMonthDateIST(text, referenceNow)) continue

    const reqWeekday = extractWeekdayFromText(text)
    if (!reqWeekday) continue

    const parsedBooked = parseCalendarDateIST(rawPreferredDate, referenceNow)
    if (!parsedBooked || parsedBooked.getDay() !== reqWeekday.dayIndex) {
      const expected = resolveUpcomingWeekdayIST(
        reqWeekday.dayIndex,
        referenceNow,
        reqWeekday.explicitNextWeek,
      )
      return formatISTDateWithWeekday(expected)
    }
    return null
  }
  return null
}

/**
 * Removes duplicate stacked appointment-booking prompt sentences (e.g. asking to book
 * AND asking if serious AND asking for name in the same turn) so at most one clear prompt stays.
 */
function collapseRepetitiveBookingPrompts(text: string): string {
  const hasBookOffer = /(?:अपॉइंटमेंट\s*बुक\s*(?:करवाना|करा|कर)|appointment\s*book)/i.test(text)
  const hasNameAsk = /(?:किसके\s*नाम\s*से|अपना\s*नाम\s*बता|in\s+whose\s+name)/i.test(text)
  if (!hasBookOffer && !hasNameAsk) return text

  let cleaned = text
  // If both a Stage 3 "serious हैं... बुक करा सकते हैं" AND a direct book/name ask appear together,
  // remove the redundant filler lines so the patient sees one clean question.
  if (hasNameAsk && hasBookOffer) {
    cleaned = cleaned
      .replace(/अगर\s*हाँ,?\s*तो\s*आप\s*एक\s*बार\s*अपना\s*अपॉइंटमेंट\s*बुक\s*कर(?:ा|वा)?\s*सकते\s*हैं।?\s*✨?/gi, '')
      .replace(/क्या\s*आप\s*इस\s*समस्या\s*के\s*लिए\s*अपॉइंटमेंट\s*बुक\s*करवाना\s*चाहेंगी\??/gi, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/(?:---\s*){2,}/g, '---\n')
  }
  return cleaned.trim()
}

/** Deduplicates identical or near-identical outbound WhatsApp chunks while preserving order. */
function deduplicateMessageChunks(chunks: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const chunk of chunks) {
    const key = chunk.trim().toLowerCase().replace(/\s+/g, ' ')
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(chunk)
  }
  return out
}

/**
 * Normalizes relative conversational dates like "aaj", "kal", "parso", "budhwar"
 * into real calendar dates with weekday names in IST.
 */
export function normalizePreferredDate(inputDate?: string | null, referenceNow?: Date): string {
  if (!inputDate || !inputDate.trim()) return ''
  let trimmed = inputDate.trim()

  // 1. Convert Hindi digits to English
  const hindiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
  trimmed = trimmed.replace(/[०-९]/g, (char) => String(hindiDigits.indexOf(char)))

  // 2. Convert Hindi months to English
  const hindiMonthMap: Record<string, string> = {
    'जनवरी': 'January',
    'फ़रवरी': 'February',
    'फरवरी': 'February',
    'मार्च': 'March',
    'अप्रैल': 'April',
    'मई': 'May',
    'जून': 'June',
    'जुलाई': 'July',
    'अगस्त': 'August',
    'सितंबर': 'September',
    'सितम्बर': 'September',
    'अक्टूबर': 'October',
    'अक्तूबर': 'October',
    'नवंबर': 'November',
    'नवम्बर': 'November',
    'दिसंबर': 'December',
    'दिसम्बर': 'December',
  }
  for (const [hMonth, engMonth] of Object.entries(hindiMonthMap)) {
    if (trimmed.includes(hMonth)) {
      trimmed = trimmed.replace(new RegExp(hMonth, 'g'), engMonth)
      break
    }
  }

  const lower = trimmed.toLowerCase()

  // Asia/Kolkata date
  const now = referenceNow || new Date()
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  })
  const parts = formatter.formatToParts(now)
  let year = now.getFullYear()
  let month = now.getMonth() + 1
  let day = now.getDate()
  for (const p of parts) {
    if (p.type === 'year') year = parseInt(p.value, 10)
    if (p.type === 'month') month = parseInt(p.value, 10)
    if (p.type === 'day') day = parseInt(p.value, 10)
  }
  const todayIST = new Date(year, month - 1, day)

  const MONTHS = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

  const formatDate = (d: Date) => {
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()} (${DAYS[d.getDay()]})`
  }

  if (lower === 'aaj' || lower === 'aj' || lower === 'today' || trimmed === 'आज') {
    return `${formatDate(todayIST)} - Aaj`
  }
  if (lower === 'kal' || lower === 'kl' || lower === 'kll' || lower === 'tomorrow' || trimmed === 'कल') {
    const tom = new Date(todayIST)
    tom.setDate(tom.getDate() + 1)
    return `${formatDate(tom)} - Kal`
  }
  if (lower === 'parso' || lower === 'parson' || lower === 'prso' || lower === 'day after tomorrow' || trimmed === 'परसों') {
    const parso = new Date(todayIST)
    parso.setDate(parso.getDate() + 2)
    return `${formatDate(parso)} - Parso`
  }

  if (/\b(?:narso|narson|nrso)\b/i.test(lower) || /नरसों/.test(trimmed)) {
    const narso = new Date(todayIST)
    narso.setDate(narso.getDate() + 3)
    return formatDate(narso)
  }
  if (/\b(?:parso|parson|prso)\b/i.test(lower) || /परसों/.test(trimmed)) {
    const parso = new Date(todayIST)
    parso.setDate(parso.getDate() + 2)
    return formatDate(parso)
  }
  if ((/\b(?:kal|kl|kll)\b/i.test(lower) || /कल/.test(trimmed)) && !/\b(?:aaj|aj)\b/i.test(lower)) {
    const tom = new Date(todayIST)
    tom.setDate(tom.getDate() + 1)
    return formatDate(tom)
  }
  if (/\b(?:aaj|aj)\b/i.test(lower) || /आज/.test(trimmed)) {
    return formatDate(todayIST)
  }

  // If no explicit numeric/month date is present, resolve weekday names like "budhwar" / "wednesday"
  if (!parseExplicitNumericOrMonthDateIST(trimmed, now)) {
    const parsedWeekday = parseCalendarDateIST(trimmed, now)
    if (parsedWeekday) {
      return formatDate(parsedWeekday)
    }
  } else {
    // Clean any wrong parenthesized weekday on an explicit date (e.g. "8 December 2026 (शुक्रवार)" -> "8 December 2026 (Tuesday)")
    trimmed = fixExplicitDateWeekdaysIST(trimmed, now)
  }

  // Remove any legacy trailing Hindi or conversational tags like " - Aaj", " - Kal"
  const cleaned = trimmed
    .replace(/\s*-\s*Aaj\b/i, '')
    .replace(/\s*-\s*Kal\b/i, '')
    .replace(/\s*-\s*Parso\b/i, '')
    .trim()

  return cleaned
}

export const CLINIC_CITIES = [
  'Jaipur',
  'Delhi',
  'Lucknow',
  'Amritsar',
  'Ludhiana',
  'Patna',
  'Ranchi',
  'Hisar',
  'Rewari',
] as const

export function isClinicCity(city?: string | null): boolean {
  if (!city) return false
  const c = city.trim().toLowerCase()
  return CLINIC_CITIES.some(
    (cc) => cc.toLowerCase() === c || (c === 'new delhi' && cc === 'Delhi'),
  )
}

const KNOWN_INDIAN_CITIES: { name: string; aliases: string[] }[] = [
  { name: 'Jaipur', aliases: ['jaipur', 'जयपुर'] },
  { name: 'Delhi', aliases: ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली'] },
  { name: 'Lucknow', aliases: ['lucknow', 'लखनऊ'] },
  { name: 'Amritsar', aliases: ['amritsar', 'अमृतसर'] },
  { name: 'Ludhiana', aliases: ['ludhiana', 'लुधियाना'] },
  { name: 'Patna', aliases: ['patna', 'पटना'] },
  { name: 'Ranchi', aliases: ['ranchi', 'रांची'] },
  { name: 'Hisar', aliases: ['hisar', 'हिसार'] },
  { name: 'Rewari', aliases: ['rewari', 'रेवाड़ी'] },
  { name: 'Kanpur', aliases: ['kanpur', 'कानपुर'] },
  { name: 'Bikaner', aliases: ['bikaner', 'बीकानेर'] },
  { name: 'Kota', aliases: ['kota', 'कोटा'] },
  { name: 'Jodhpur', aliases: ['jodhpur', 'जोधपुर'] },
  { name: 'Udaipur', aliases: ['udaipur', 'उदयपुर'] },
  { name: 'Ajmer', aliases: ['ajmer', 'अजमेर'] },
  { name: 'Sikar', aliases: ['sikar', 'सीकर'] },
  { name: 'Alwar', aliases: ['alwar', 'अलवर'] },
  { name: 'Agra', aliases: ['agra', 'आगरा'] },
  { name: 'Bareilly', aliases: ['bareilly', 'बरेली'] },
  { name: 'Varanasi', aliases: ['varanasi', 'बनारस', 'वाराणसी', 'kashi'] },
  { name: 'Meerut', aliases: ['meerut', 'मेरठ'] },
  { name: 'Ghaziabad', aliases: ['ghaziabad', 'गाजियाबाद'] },
  { name: 'Noida', aliases: ['noida', 'नोएडा'] },
  { name: 'Gurgaon', aliases: ['gurgaon', 'gurugram', 'गुड़गांव', 'गुरुग्राम'] },
  { name: 'Faridabad', aliases: ['faridabad', 'फरीदाबाद'] },
  { name: 'Chandigarh', aliases: ['chandigarh', 'चंडीगढ़'] },
  { name: 'Jalandhar', aliases: ['jalandhar', 'जालंधर'] },
  { name: 'Bathinda', aliases: ['bathinda', 'बठिंडा'] },
  { name: 'Rohtak', aliases: ['rohtak', 'रोहतक'] },
  { name: 'Panipat', aliases: ['panipat', 'पानीपत'] },
  { name: 'Karnal', aliases: ['karnal', 'करनाल'] },
  { name: 'Sonipat', aliases: ['sonipat', 'सोनीपत'] },
  { name: 'Indore', aliases: ['indore', 'इंदौर'] },
  { name: 'Bhopal', aliases: ['bhopal', 'भोपाल'] },
  { name: 'Gwalior', aliases: ['gwalior', 'ग्वालियर'] },
  { name: 'Jabalpur', aliases: ['jabalpur', 'जबलपुर'] },
  { name: 'Raipur', aliases: ['raipur', 'रायपुर'] },
  { name: 'Bilaspur', aliases: ['bilaspur', 'बिलासपुर'] },
  { name: 'Kolkata', aliases: ['kolkata', 'calcutta', 'कोलकाता'] },
  { name: 'Ahmedabad', aliases: ['ahmedabad', 'अहमदाबाद'] },
  { name: 'Surat', aliases: ['surat', 'सूरत'] },
  { name: 'Vadodara', aliases: ['vadodara', 'baroda', 'वडोदरा'] },
  { name: 'Rajkot', aliases: ['rajkot', 'राजकोट'] },
  { name: 'Mumbai', aliases: ['mumbai', 'bombay', 'मुंबई'] },
  { name: 'Pune', aliases: ['pune', 'poona', 'पुणे'] },
  { name: 'Nagpur', aliases: ['nagpur', 'नागपुर'] },
  { name: 'Nashik', aliases: ['nashik', 'नासिक'] },
  { name: 'Hyderabad', aliases: ['hyderabad', 'हैदराबाद'] },
  { name: 'Bengaluru', aliases: ['bengaluru', 'bangalore', 'बेंगलुरु', 'बैंगलोर'] },
  { name: 'Chennai', aliases: ['chennai', 'madras', 'चेन्नई'] },
  { name: 'Dehradun', aliases: ['dehradun', 'देहरादून'] },
  { name: 'Haridwar', aliases: ['haridwar', 'हरिद्वार'] },
  { name: 'Gaya', aliases: ['gaya', 'गया'] },
  { name: 'Muzaffarpur', aliases: ['muzaffarpur', 'मुजफ्फरपुर'] },
  { name: 'Dhanbad', aliases: ['dhanbad', 'धनबाद'] },
  { name: 'Jamshedpur', aliases: ['jamshedpur', 'जमशेदपुर'] },
  { name: 'Prayagraj', aliases: ['prayagraj', 'allahabad', 'प्रयागराज', 'इलाहाबाद'] },
  { name: 'Gorakhpur', aliases: ['gorakhpur', 'गोरखपुर'] },
  { name: 'Ayodhya', aliases: ['ayodhya', 'अयोध्या'] },
  { name: 'Mathura', aliases: ['mathura', 'मथुरा'] },
  { name: 'Aligarh', aliases: ['aligarh', 'अलीगढ़'] },
  { name: 'Moradabad', aliases: ['moradabad', 'मुरादाबाद'] },
  { name: 'Saharanpur', aliases: ['saharanpur', 'सहारनपुर'] },
  { name: 'Jhansi', aliases: ['jhansi', 'झांसी'] },
  { name: 'Ujjain', aliases: ['ujjain', 'उज्जैन'] },
  { name: 'Bhilwara', aliases: ['bhilwara', 'भीलवाड़ा'] },
  { name: 'Bharatpur', aliases: ['bharatpur', 'भरतपुर'] },
  { name: 'Pali', aliases: ['pali', 'पाली'] },
  { name: 'Tonk', aliases: ['tonk', 'टोंक'] },
  { name: 'Jhunjhunu', aliases: ['jhunjhunu', 'झुंझुनू'] },
  { name: 'Churu', aliases: ['churu', 'चूरू'] },
  { name: 'Sri Ganganagar', aliases: ['sri ganganagar', 'ganganagar', 'गंगानगर'] },
]

export function extractCityFromMessages(messages: { role: string; content: string }[]): string | null {
  const nonCities = new Set([
    'aap', 'yaha', 'waha', 'ghar', 'subah', 'shaam', 'online', 'doctor', 'clinic', 'hospital',
    'mein', 'hum', 'sir', 'maam', 'theek', 'kaha', 'kahan', 'hai', 'paas', 'sabse', 'kripya',
    'shuru', 'bhi', 'kuch', 'bahut', 'pareshan', 'shadi', 'pehle', 'baad', 'conusltation', 'consultation',
    'naam', 'name', 'kiske', 'apne', 'apna', 'apni', 'mere', 'mera', 'meri', 'wife', 'husband',
    'pati', 'patni', 'bache', 'bacha', 'dil', 'dawa', 'dawai', 'ilaaj', 'treatment', 'madhyam',
    'tarah', 'rupaye', 'rupees', 'fees', 'paise', 'humare', 'hamare', 'unke', 'inka', 'sab',
    'yeh', 'ye', 'woh', 'wo', 'aise', 'baat', 'start', 'kare', 'karna', 'karein', 'patient',
    'kisse', 'isse', 'usse', 'kaise', 'karo', 'karen', 'dena', 'deni', 'lena', 'leni',
    'bhejo', 'bhejiye', 'bhejna', 'batao', 'bataiye', 'bataye', 'batana', 'send',
    'chahiye', 'chaiye', 'chahte', 'chahti', 'address', 'pata', 'map', 'maps', 'google',
    'link', 'kidhar', 'kaun', 'konsi', 'kaunsi', 'kis', 'please', 'pls', 'plz',
    'dijiye', 'dedo', 'kardo', 'rakh', 'milega', 'milegi', 'change', 'update',
    'भेजो', 'भेजिये', 'बताओ', 'बताइए', 'बताएं', 'चाहिए', 'चाहते', 'लोकेशन', 'पता', 'कहाँ', 'कहा'
  ])

  // PASS 1: Check known Indian cities (newest user message to oldest)
  // Ensures recognized cities like Surat, Aligarh, Jaipur ALWAYS win over accidental regex matches!
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].content.trim()

    for (const kc of KNOWN_INDIAN_CITIES) {
      for (const alias of kc.aliases) {
        const wReg = new RegExp(`(^|[^a-zA-Z\u0900-\u097F])${alias}([^a-zA-Z\u0900-\u097F]|$)`, 'i')
        if (wReg.test(text)) {
          return kc.name
        }
      }
    }
  }

  // PASS 2: Conversational patterns for any other unlisted city
  const cityRegexes = [
    /(?:mein\s+to\s+|hum\s+|main\s+|me\s+|rehta\s+|rehti\s+)?([a-zA-Z\u0900-\u097F]{3,20})\s+se(?:\s+(?:hu|hoon|hai|h|hain|rehta|rehti|aaya|aayi))?\b/i,
    /(?:shehar|city|location|from)\s*(?::|=|-)?\s*([a-zA-Z\u0900-\u097F]{3,20})/i,
  ]

  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].content.trim()

    for (const reg of cityRegexes) {
      const match = text.match(reg)
      if (match && match[1]) {
        const candidate = match[1].trim()
        if (!nonCities.has(candidate.toLowerCase()) && candidate.length >= 3) {
          return candidate.charAt(0).toUpperCase() + candidate.slice(1)
        }
      }
    }
  }

  return null
}

const NON_NAME_WORDS = new Set([
  'kya', 'bhi', 'nahi', 'nahin', 'hai', 'hu', 'hoon', 'h', 'theek', 'thik',
  'yes', 'no', 'ha', 'haa', 'haan', 'han', 'ok', 'okay', 'ji', 'sir', 'maam', 'mam',
  'pcod', 'pcos', 'tubal', 'blockage', 'sperm', 'infertility', 'periods',
  'jaipur', 'delhi', 'lucknow', 'aligarh', 'amritsar', 'ludhiana', 'patna', 'ranchi', 'hisar', 'rewari', 'kanpur', 'bikaner', 'kota',
  'surat', 'mumbai', 'pune', 'indore', 'bhopal', 'agra', 'ahmedabad', 'vadodara', 'rajkot', 'meerut', 'ghaziabad', 'noida', 'gurgaon', 'gurugram',
  'today', 'tomorrow', 'aaj', 'kal', 'parso', 'clinic', 'video', 'consultation', 'doctor'
])

const ASST_NAME_ASK_REGEX = /(?:शुभ\s*नाम|shubh\s*naam|aapka\s*naam|आपका\s*नाम|kiske\s*naam|किसके\s*नाम|उनका\s*नाम|unka\s*naam|patient\s*name|know\s*your\s*name|provide\s*their\s*name)/i

export function extractNameFromMessages(messages: { role: string; content: string }[]): string | null {
  const isMereNaamPhrase = (text: string) =>
    /\b(mere\s+hi\s+naam|mere\s+naam|apne\s+naam|jo\s+pehle\s+bataya|jo\s+bataya\s+tha|mene\s+jo\s+bataya|mera\s+hi|same\s+name|my\s+name|mere\s+se)\b/i.test(text) ||
    /(?:मेरे\s*ही\s*नाम|मेरे\s*नाम|अपने\s*नाम|जो\s*पहले\s*बताया|मेरा\s*ही)/.test(text)

  function cleanCandidate(raw?: string | null): string | null {
    if (!raw) return null
    let s = raw.trim().replace(/^[:=\-\s]+/, '').replace(/\s+(?:hai|hoon|hu|h|ji|sir|maam|madam)$/i, '').trim()
    if (!isValidIndianPersonName(s)) return null
    const words = s.split(/\s+/)
    if (words.length > 3 || words.length === 0) return null
    return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
  }

  // Check from newest to oldest
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].content.trim()

    // Check if user said "mere hi naam se kar do"
    if (isMereNaamPhrase(text)) {
      // Find the earlier name stated by the user
      for (let j = 0; j < i; j++) {
        if (messages[j].role !== 'user') continue
        const earlierText = messages[j].content.trim()
        const explicitMatch = earlierText.match(/(?:mera\s+naam|naam|patient\s+name|my\s+name\s+is)\s*(?::|=|-)?\s*([a-zA-Z\u0900-\u097F]+(?:\s+[a-zA-Z\u0900-\u097F]+)?)/i)
        if (explicitMatch && explicitMatch[1]) {
          const c = cleanCandidate(explicitMatch[1])
          if (c) return c
        }
        if (j > 0 && messages[j - 1].role === 'assistant') {
          if (ASST_NAME_ASK_REGEX.test(messages[j - 1].content)) {
            const c = cleanCandidate(earlierText)
            if (c) return c
          }
        }
      }
    }

    // Direct answer to assistant asking for name (e.g. "kiske naam se appointment book karwana chahte hain" -> "Rauf")
    if (i > 0 && messages[i - 1].role === 'assistant') {
      if (ASST_NAME_ASK_REGEX.test(messages[i - 1].content)) {
        const c = cleanCandidate(text)
        if (c) return c
      }
    }

    // Explicit name pattern: "Mera naam Rauf hai", "Name: Priya Sharma"
    const explicitMatch = text.match(/(?:mera\s+naam|patient\s+name|my\s+name\s+is|naam\s+hai)\s*(?::|=|-)?\s*([a-zA-Z\u0900-\u097F]+(?:\s+[a-zA-Z\u0900-\u097F]+)?)/i)
    if (explicitMatch && explicitMatch[1]) {
      const c = cleanCandidate(explicitMatch[1])
      if (c) return c
    }
  }

  return null
}

export function extractAgeFromMessages(messages: { role: string; content: string }[]): string | null {
  const ageRegexes = [
    /\b(\d{2})\s*(?:saal|year|years|yr|yrs|umar|age)\b/i,
    /(?:umar|age)\s*(?::|=|-)?\s*(\d{2})\b/i,
    /\b(\d{2})\s*(?:ka\s+hu|ki\s+hu|saal\s+ka)\b/i,
  ]
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].content.trim()
    for (const reg of ageRegexes) {
      const match = text.match(reg)
      if (match && match[1]) {
        const ageNum = parseInt(match[1], 10)
        if (ageNum >= 15 && ageNum <= 90) return match[1]
      }
    }
  }
  return null
}

export function extractPhoneFromMessages(messages: { role: string; content: string }[]): string | null {
  const phoneRegex = /\b([6-9]\d{9})\b/
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role !== 'user') continue
    const text = messages[i].content.trim()
    const match = text.match(phoneRegex)
    if (match && match[1]) return match[1]
  }
  return null
}

export function extractConcernFromMessages(messages: { role: string; content: string }[]): string | null {
  const text = messages
    .filter((m) => m.role === 'user')
    .map((m) => m.content)
    .join(' ')
    .toLowerCase()

  if (/\b(sperm|nil sperm|azoospermia|shukranu)\b/i.test(text)) {
    if (/\b(baccha|conceive|pregnancy)\b/i.test(text)) {
      return 'स्पर्म की कमी एवं गर्भधारण में समस्या (Male Infertility & Difficulty Conceiving)'
    }
    return 'लो स्पर्म काउंट / स्पर्म समस्या (Male Infertility & Low Sperm Count)'
  }
  if (/\b(tube block|tubal block|fallopian)\b/i.test(text)) {
    return 'फैलोपियन ट्यूबल ब्लॉकेज (Fallopian Tubal Blockage)'
  }
  if (/\b(pcod|pcos|irregular period|period)\b/i.test(text)) {
    return 'PCOD / अनियमित पीरियड्स (PCOD & Irregular Periods)'
  }
  if (/\b(miscarriage|garbhpaat|abortion)\b/i.test(text)) {
    return 'बार-बार गर्भपात (Recurrent Miscarriage)'
  }
  if (/\b(low amh|amh)\b/i.test(text)) {
    return 'लो एएमएच (Low AMH)'
  }
  if (/\b(baccha|conceive|infertility|pregnancy|santana)\b/i.test(text)) {
    return 'गर्भधारण न होना / इनफर्टिलिटी (Difficulty Conceiving & Infertility)'
  }
  return null
}
