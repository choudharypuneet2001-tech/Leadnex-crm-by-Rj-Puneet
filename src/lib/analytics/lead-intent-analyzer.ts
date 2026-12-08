import { checkNearbyClinic } from './analytics-service';
import type { LeadAiAnalysis, LeadIntentStage } from './types';
import { findDiseaseVideo } from '../ai/disease-video-links';

export interface LeadAnalysisInput {
  name?: string | null;
  phone?: string | null;
  city?: string | null;
  healthConcern?: string | null;
  concernCategory?: string | null;
  adName?: string | null;
  adBody?: string | null;
  hasBooking: boolean;
  bookingStatus?: string | null;
  lastMessageText?: string | null;
  /** Number of inbound messages sent by the customer in the thread. */
  customerMessageCount?: number;
  /** Combined chronological inbound text messages sent by the customer. */
  customerMessagesText?: string | null;
  /** True when the customer sent an image/PDF report attachment. */
  hasMediaOrReport?: boolean;
}

const GREETING_WORDS = new Set([
  'hi',
  'hii',
  'hiii',
  'hello',
  'hey',
  'heyy',
  'hlo',
  'hlw',
  'helo',
  'namaste',
  'namaskar',
  'pranam',
  'radhe',
  'ram',
  'jai',
  'shree',
  'krishna',
  'sir',
  'mam',
  'maam',
  'madam',
  'bhai',
  'ji',
  'good',
  'morning',
  'evening',
  'afternoon',
  'gm',
  'ge',
  'ga',
  'ok',
  'okay',
  'ha',
  'haan',
  'han',
  'yes',
  'kya',
  'haal',
  'hai',
  'kese',
  'ho',
  'kaise',
]);

export function isPureGreeting(text?: string | null): boolean {
  if (!text || !text.trim()) return true;
  const cleaned = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .trim();
  if (!cleaned) return true;
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.every((w) => GREETING_WORDS.has(w));
}

const HEALTH_SYMPTOM_KEYWORDS = [
  'tube',
  'tubes',
  'tubal',
  'fallopian',
  'block',
  'blockage',
  'hsg',
  'laparoscopy',
  'uttarbasti',
  'उत्तर बस्ती',
  'ट्यूब',
  'pcod',
  'pcos',
  'period',
  'periods',
  'mahvari',
  'mahwari',
  'माहवारी',
  'irregular',
  'delay',
  'menses',
  'cramps',
  'bleeding',
  'conceive',
  'bacha',
  'baccha',
  'pregnancy',
  'pregnant',
  'santan',
  'संतान',
  'garbhdharan',
  'गर्भधारण',
  'infertility',
  'बांझपन',
  'amh',
  'low amh',
  'egg',
  'fertility',
  'aulad',
  'shadi ko',
  'discharge',
  'safed pani',
  'safed paani',
  'सफेद पानी',
  'leucorrhea',
  'likoriya',
  'yoni',
  'pelvic',
  'sperm',
  'motility',
  'semen',
  'shukranu',
  'शुक्राणु',
  'nil sperm',
  'azoospermia',
  'report',
  'reports',
  'ultrasound',
  'usg',
  'dawa',
  'dawai',
  'medicine',
  'treatment',
  'ilaj',
  'doctor',
  'consultation',
  'appointment',
  'cyst',
  'rasoli',
  'रसौली',
  'fibroid',
  'endometriosis',
  'infection',
  'dard',
  'pain',
  'pareshan',
  'dikkat',
  'takleef',
  'problem',
  'bimari',
];

/**
 * Checks if patient actually shared medical symptoms or serious interest,
 * rather than just clicking an ad or saying "Hi/Hello".
 */
export function hasPatientSharedHealthDetails(
  healthConcern?: string | null,
  lastMsgText?: string | null,
  adName?: string | null,
  adBody?: string | null
): boolean {
  const lastMsg = (lastMsgText || '').toLowerCase().trim();

  // If patient message has health keywords, they shared symptoms
  if (HEALTH_SYMPTOM_KEYWORDS.some((kw) => lastMsg.includes(kw))) {
    return true;
  }

  // If healthConcern is present and is not merely the ad title or ad body copy
  if (healthConcern && healthConcern.trim()) {
    const hcLower = healthConcern.trim().toLowerCase();
    const adLower = (adName || '').trim().toLowerCase();
    const bodyLower = (adBody || '').trim().toLowerCase();

    // Must not be identical to the ad name/body
    if (hcLower !== adLower && hcLower !== bodyLower) {
      if (HEALTH_SYMPTOM_KEYWORDS.some((kw) => hcLower.includes(kw))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks if patient asked for clinic location/address or stated they will visit a clinic directly
 * (even without creating a booking).
 */
export function hasClinicVisitOrLocationIntent(text?: string | null): boolean {
  if (!text || !text.trim()) return false;
  const t = text.toLowerCase();
  return (
    /(?:clinic\s*(?:ki\s*|ka\s*)?(?:location|address|pata|map|kahan|kidhar|visit|aana|aaunga|aaungi|jaunga|jaungi|aayenge|aayege)|sidh[ae]\s*clinic|direct\s*clinic|branch\s*(?:location|address|kahan)|google\s*maps?)/i.test(
      t,
    ) ||
    /(?:क्लिनिक\s*(?:की\s*|का\s*)?(?:लोकेशन|पता|एड्रेस|कहाँ|कहा|आना|आऊँ|जाऊँ|विजिट)|सीधा\s*क्लिनिक|सीधे\s*क्लिनिक)/.test(
      text,
    )
  );
}

/**
 * Checks if patient shared concrete booking details in chat (phone number, age, preferred date/time,
 * or explicit booking request).
 */
export function hasBookingDetailsIntent(text?: string | null): boolean {
  if (!text || !text.trim()) return false;
  const t = text.toLowerCase();
  return (
    /\b[6-9]\d{9}\b/.test(t) ||
    /\b\d{2}\s*(?:saal|year|years|yr|yrs|umar|age)\b/i.test(t) ||
    /\b(?:appointment|book\s*(?:kar|kro|kr|karna|karwana|karni)|booking\s*kar)\b/i.test(t) ||
    /\b(?:aaj|kal|parso|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|somwar|mangalvar|budhwar|guruwar|shukrawar|shanivar|ravivar)\b/i.test(
      t,
    ) ||
    /(?:अपॉइंटमेंट|बुक\s*कर|बुकिंग\s*कर|तारीख|कल|परसों|सोमवार|मंगलवार|बुधवार|गुरुवार|शुक्रवार|शनिवार)/.test(
      text,
    )
  );
}

const AD_BUTTON_PRESET_REGEX =
  /^(?:others|other|अन्य|learn\s*more|get\s*started|know\s*more|pcod|pcos|low\s*amh|tubal\s*blockage|infertility|sperm\s*problem|white\s*discharge|ट्युब\s*ब्लॉकेज|ट्यूबल\s*ब्लॉकेज|गर्भपात\/कंसीव|स्पर्म\s*समस्या|सफेद\s*पानी|mujhe\s*(?:is|iske)\s*(?:bare|baare)\s*(?:me|mein)\s*jann?a\s*hai|i\s*want\s*to\s*know\s*more(?:\s*about\s*this)?|hello\s*i\s*want\s*to\s*know\s*more)$/i;

/**
 * Detects a single one-tap Meta Ad button message or short greeting with zero personal follow-up.
 */
export function isMetaAdButtonAutoMessage(
  text?: string | null,
  adName?: string | null,
  adBody?: string | null,
): boolean {
  const cleaned = (text || '').trim();
  if (!cleaned) return true;
  if (isPureGreeting(cleaned)) return true;

  const normalized = cleaned.toLowerCase().replace(/[.!?🙏🌸✨]+$/g, '').trim();
  if (AD_BUTTON_PRESET_REGEX.test(normalized)) return true;

  const adLower = (adName || '').trim().toLowerCase();
  const bodyLower = (adBody || '').trim().toLowerCase();
  if (adLower && normalized === adLower) return true;
  if (bodyLower && normalized === bodyLower) return true;

  // Typical Meta CTWA pre-filled one-tap phrase like "Can I get more info on this?"
  if (
    /^(?:hi[,!\s]*)?(?:can\s*i\s*get\s*more\s*info|more\s*details|jankari\s*chahiye|info\s*please|details\s*please|price|fees\?)/i.test(
      normalized,
    )
  ) {
    return true;
  }

  return false;
}

/**
 * Analyzes chat history and lead data to evaluate drop-off reason,
 * intent priority, clinical root-cause insight, and actionable telecalling pitch guidance.
 */
export function analyzeLeadIntent(input: LeadAnalysisInput): LeadAiAnalysis {
  // 1. If already booked
  if (input.hasBooking && input.bookingStatus !== 'cancelled') {
    return {
      intent_stage: 'booked',
      intent_label: '✅ Booking Confirmed',
      intent_badge_color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
      dropout_reason: 'Appointment pehle se book ho chuka hai (#GYN Query ID generated).',
      calling_pitch:
        'Patient ki booking already confirmed hai. Doctor consultation se pehle date, time aur mode (Clinic visit ya Video call) confirm karein aur reports ready rakhne ko kahein.',
      urgency: 'low',
    };
  }

  const concern = (input.healthConcern || input.concernCategory || '').toLowerCase();
  const customerText = (input.customerMessagesText || input.lastMessageText || '').trim();
  const lastMsg = customerText.toLowerCase();
  const adInfo = `${input.adName || ''} ${input.adBody || ''}`.toLowerCase();
  const allText = `${concern} ${lastMsg} ${adInfo}`.toLowerCase();

  const clinicCheck = checkNearbyClinic(input.city);
  const effectiveConcernName =
    input.concernCategory && input.concernCategory !== 'General Gynaecological Care'
      ? input.concernCategory
      : input.healthConcern || 'Gynaecological & Infertility';

  // Check matching disease video
  const matchedVideo = findDiseaseVideo(allText);

  // Clinical root-cause helper in friendly Hinglish
  let diseaseCause = 'Hormonal imbalance, stress ya lifestyle disturbances ki wajah se yeh issue develop hota hai.';
  let diseaseTreatment = 'Ayurvedic tridosha balance, natural detoxification aur customized diet plan se yeh naturally theek ho jata hai.';

  if (allText.includes('tube') || allText.includes('ट्यूब') || allText.includes('block')) {
    diseaseCause =
      'Fallopian tube blockage pelvic inflammation (PID), infection ya mucus plug ki wajah se hota hai jisse egg aur sperm mil nahi paate.';
    diseaseTreatment =
      'Ayurveda mein bina surgery ke, natural root-cause Ayurvedic treatment aur diet plan se tubes ki recovery mein madad milti hai.';
  } else if (allText.includes('pcod') || allText.includes('pcos') || allText.includes('सिस्ट') || allText.includes('माहवारी') || allText.includes('period')) {
    diseaseCause =
      'PCOD/PCOS mein hormonal imbalance aur insulin resistance ki wajah se eggs timely mature nahi hote aur cysts ban jaate hain.';
    diseaseTreatment =
      'Bina harmful hormonal pills ke, personalized Ayurvedic care aur targeted diet plan se periods regular hone mein madad milti hai.';
  } else if (allText.includes('conceive') || allText.includes('गर्भधारण') || allText.includes('infertility') || allText.includes('amh')) {
    diseaseCause =
      'Conceiving mein delay aksar low AMH, weak uterine lining ya poor egg quality ki wajah se hota hai.';
    diseaseTreatment =
      'Ayurveda mein personalized consultation ke baad root-cause care aur diet correction se natural conception ke chances improve hote hain.';
  } else if (allText.includes('discharge') || allText.includes('सफेद पानी') || allText.includes('ल्यूकोरिया')) {
    diseaseCause =
      'White discharge pelvic congestion, vaginal infection ya body mein pitta/kapha dosha badhne se hota hai.';
    diseaseTreatment =
      'Senior Doctors ke personalized Ayurvedic guidance se infection root cause se theek hota hai aur weakness door hoti hai.';
  } else if (allText.includes('sperm') || allText.includes('शुक्राणु') || allText.includes('motility')) {
    diseaseCause =
      'Men mein sperm count ya motility ki kami stress, faulty diet ya shukra dhatu weakness se hoti hai.';
    diseaseTreatment =
      'Ayurvedic consultation aur lifestyle/diet guidance se sperm count aur active motility naturally improve hoti hai.';
  }

  // 2. Fees / Pricing Hesitation
  const isFeesDropoff =
    lastMsg.includes('499') ||
    lastMsg.includes('fees') ||
    lastMsg.includes('fee') ||
    lastMsg.includes('फीस') ||
    lastMsg.includes('charges') ||
    lastMsg.includes('cost') ||
    lastMsg.includes('payment') ||
    lastMsg.includes('rupaye') ||
    lastMsg.includes('rs.') ||
    lastMsg.includes('paise') ||
    lastMsg.includes('पैसे');

  if (isFeesDropoff) {
    const feesPitch =
      `Call par politely samjhayein:\n` +
      `"Namaste ji! Main Gynocci doctor panel se baat kar rahi hoon. Sir/Ma'am, zaroori nahi hai ki aapko koi mehenga treatment lena pade. Bahut baar sirf right diet plan aur lifestyle correction se hi issue solve ho jata hai.\n\n` +
      `Isliye aap treatment ya cost ki chinta na karein—pehle hamare senior doctors se consult karke apni reports discuss karein. Hamare yahan doctor consultation bilkul free hai! Sirf ₹499 mein one-time registration karwake aap lifetime free consultation offer ka fayda utha sakte hain, jisme aage bhi sabhi follow-ups bilkul free rahenge.\n\n` +
      `Aur agar aap clinic aakar doctor se milna chahein toh online koi fee nahi deni, sab clinic par hi hoga. Kya main aapka appointment schedule kar doon?"`;

    return {
      intent_stage: 'fees_hesitation',
      intent_label: '⚠️ Fees Hesitation (High Convert)',
      intent_badge_color: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
      dropout_reason: 'Patient ₹499 consultation fees dekh kar ruk gaye aur aage reply band kar diya.',
      calling_pitch: feesPitch,
      urgency: 'high',
      disease_cause: diseaseCause,
      disease_treatment: diseaseTreatment,
      video_recommendation: matchedVideo ? matchedVideo.youtubeUrl : undefined,
    };
  }

  const msgCount = input.customerMessageCount;
  const isSingleTapAdPreset =
    (msgCount === 1 || (msgCount === undefined && Boolean(input.adName || input.adBody))) &&
    isMetaAdButtonAutoMessage(customerText, input.adName, input.adBody);

  // 3. Detect High Convert signals: symptoms discussed, report shared, booking details shared, or direct clinic location/visit intent
  const clinicVisitOrLocation = hasClinicVisitOrLocationIntent(customerText);
  const bookingDetailsShared = hasBookingDetailsIntent(customerText);
  const hasMediaReport = Boolean(input.hasMediaOrReport);
  const hasSharedSymptoms =
    !isSingleTapAdPreset &&
    hasPatientSharedHealthDetails(
      input.healthConcern,
      customerText,
      input.adName,
      input.adBody,
    );

  const isHighConvertSignal =
    clinicVisitOrLocation || bookingDetailsShared || hasMediaReport || hasSharedSymptoms;

  // 4. Direct Clinic Visit / Clinic Location Inquiry OR Symptoms near Clinic Branch -> High Convert (Clinic Pitch / Visit)
  if (clinicVisitOrLocation || (clinicCheck.hasClinic && isHighConvertSignal)) {
    const clinicPitch = clinicVisitOrLocation
      ? `Call par follow-up karein:\n` +
        `"Namaste ji! Aapne WhatsApp par ${clinicCheck.clinicName || input.city || 'hamare'} clinic ki location / visit ke baare mein pucha tha. Hamare senior doctors clinic par Nadi Parikshan karke root cause samajhte hain (online ₹0 payment hai). Aap kis din aur kis time clinic aane ka plan kar rahe hain taaki main aapka slot reserve kar doon?"`
      : `Call par batayein:\n` +
        `"Namaste ji! Aapne ${effectiveConcernName} ke baare mein pucha tha. Yeh problem ${diseaseCause.toLowerCase()}\n\n` +
        `Achi baat yeh hai ki aapke paas ${clinicCheck.clinicName || input.city} mein hamara specialist clinic available hai. Clinic par senior doctor naadi parikshan karke root cause check karenge aur ${diseaseTreatment.toLowerCase()}\n\n` +
        `Clinic visit ke liye online ₹0 pay karna hai, consultation fee clinic par hi jama hogi. Kya main kal ke liye aapka time book kar doon?"`;

    return {
      intent_stage: 'clinic_opportunity',
      intent_label: clinicVisitOrLocation
        ? '🏥 Clinic Location / Direct Visit (High Convert)'
        : '🏥 Clinic Pitch (Near Branch)',
      intent_badge_color: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20',
      dropout_reason: clinicVisitOrLocation
        ? 'Patient ne Clinic ki location maangi ya sidhe clinic visit karne ke liye bola, bina CRM booking complete kiye.'
        : `Patient ${effectiveConcernName} se pareshan hain aur clinic (${clinicCheck.clinicName || input.city}) ke paas hain, par chat mein booking complete nahi hui.`,
      calling_pitch: clinicPitch,
      urgency: 'high',
      disease_cause: diseaseCause,
      disease_treatment: diseaseTreatment,
      video_recommendation: matchedVideo ? matchedVideo.youtubeUrl : undefined,
    };
  }

  // 5. High Convert - Ready to Convert (Symptoms, Reports, or Booking Details Shared)
  if (isHighConvertSignal) {
    const reasonDetail = hasMediaReport
      ? 'Patient ne apni Medical Report / Photo share ki hai — report explain karke consultation book karwayein.'
      : bookingDetailsShared && !hasSharedSymptoms
        ? 'Patient ne booking ke liye details / preferred timing share ki, lekin confirmation pending hai.'
        : `Patient ki problem genuine hai (${effectiveConcernName}) aur unhone symptoms share kiye hain. Inko bas ek caring telecalling call ki zaroorat hai.`;

    const convertPitch =
      `Call par empathy ke saath batayein:\n` +
      `"Namaste ji! Aapne WhatsApp par ${effectiveConcernName} ke baare mein bataya tha. Hum samajh sakte hain ki aap pareshan hain. Actually, ${diseaseCause}\n\n` +
      `Ghabraiye nahi, ${diseaseTreatment} Kai baar sirf right diet plan se bhi problem solve ho jati hai.\n\n` +
      `Hamari senior doctors ki team aapki reports study karke personalized guidance degi. Hamare yahan doctor consultation bilkul free hai, sirf ₹499 mein lifetime consultation offer available hai. Kya main kal ke liye aapki video call ya clinic appointment book kar doon?"`;

    return {
      intent_stage: 'ready_to_convert',
      intent_label: '🔥 Ready to Convert (High Intent Lead)',
      intent_badge_color: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20',
      dropout_reason: reasonDetail,
      calling_pitch: convertPitch,
      urgency: 'high',
      disease_cause: diseaseCause,
      disease_treatment: diseaseTreatment,
      video_recommendation: matchedVideo ? matchedVideo.youtubeUrl : undefined,
    };
  }

  // 6. NEW CATEGORY: Ad Click — No Reply (Clicked Ad button / 1st auto-message or greeting only, zero reply after AI greeting)
  const hasAdOrigin = Boolean((input.adName && input.adName.trim()) || (input.adBody && input.adBody.trim()));
  if (
    isSingleTapAdPreset ||
    (msgCount === 1 && (hasAdOrigin || isPureGreeting(lastMsg) || customerText.split(/\s+/).length <= 5))
  ) {
    return {
      intent_stage: 'ad_click_no_reply',
      intent_label: '👆 Ad Click — No Reply',
      intent_badge_color: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/20',
      dropout_reason:
        'Lead ne Meta Ad button par tap karke sirf pehla auto-message/greeting bheja, uske baad AI greeting ka koi jawab nahi diya.',
      calling_pitch:
        `Warm follow-up call ya message karein:\n` +
        `"Namaste ji! Aapne hamare Facebook/Instagram Ad par message kiya tha. Kya aap ya family mein kisi health problem (periods, PCOD, conceiving ya reports) ke baare mein senior doctors se guidance chahte hain?"`,
      urgency: 'low',
      disease_cause: diseaseCause,
      disease_treatment: diseaseTreatment,
      video_recommendation: matchedVideo ? matchedVideo.youtubeUrl : undefined,
    };
  }

  // 7. Awareness Only (Engaged in chat only for general info, no symptoms/reports/booking/clinic-visit intent)
  return {
    intent_stage: 'awareness_only',
    intent_label: '💡 Awareness Only (General Info)',
    intent_badge_color: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
    dropout_reason: 'Lead sirf general jankari lene aayi thi — symptoms, reports ya appointment booking share nahi ki.',
    calling_pitch:
      'Politely puchein ki kya unhe ya family mein kisi ko specific health concern hai jiske liye senior doctors se baat karni ho.',
    urgency: 'low',
    disease_cause: diseaseCause,
    disease_treatment: diseaseTreatment,
    video_recommendation: matchedVideo ? matchedVideo.youtubeUrl : undefined,
  };
}
