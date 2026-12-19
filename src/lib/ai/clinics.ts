export interface ClinicDetails {
  city: string
  hindiCity: string
  aliases: string[]
  titleHindi: string
  addressHindi: string
  addressEnglish: string
  landmarkHindi: string
  googleMapsUrl: string
  timings: string
  helpline: string
}

export const GYNOCCI_CLINICS: Record<string, ClinicDetails> = {
  jaipur: {
    city: 'Jaipur',
    hindiCity: 'जयपुर',
    aliases: ['jaipur', 'जयपुर', 'head office', 'rajasthan'],
    titleHindi: 'Gynocci Clinic - जयपुर (Head Office)',
    addressHindi: '45, हनुमान वाटिका, चित्रकूट मार्ग, टैगोर नगर, वैशाली नगर, जयपुर, राजस्थान 302021',
    addressEnglish: '45, Hanuman Vatika, Chitrakoot Marg, Tagore Nagar, Vaishali Nagar, Jaipur, Rajasthan 302021',
    landmarkHindi: 'चित्रकूट मार्ग, वैशाली नगर',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Tagore+Nagar+Vaishali+Nagar+Jaipur',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (सभी 7 दिन खुला / Open all 7 days)',
    helpline: '+91 8450000845',
  },
  delhi: {
    city: 'Delhi',
    hindiCity: 'दिल्ली',
    aliases: ['delhi', 'new delhi', 'दिल्ली', 'नई दिल्ली', 'rajouri garden'],
    titleHindi: 'Gynocci Clinic - नई दिल्ली (राजौरी गार्डन)',
    addressHindi: 'Ground Floor, A-11, Block A2, मेट्रो पिलर नंबर 388 के पास, राजौरी गार्डन, नई दिल्ली 110027',
    addressEnglish: 'Ground Floor, A-11, Block A2, Near Metro Pillar No. 388, Rajouri Garden, New Delhi, Delhi 110027',
    landmarkHindi: 'मेट्रो पिलर नंबर 388 के पास, राजौरी गार्डन',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Rajouri+Garden+New+Delhi',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  lucknow: {
    city: 'Lucknow',
    hindiCity: 'लखनऊ',
    aliases: ['lucknow', 'लखनऊ', 'gomti nagar', 'up', 'uttar pradesh'],
    titleHindi: 'Gynocci Clinic - लखनऊ (गोमती नगर)',
    addressHindi: 'DLF MyPAD, 1st Floor (Titan Eye+ के ऊपर), विभूति खंड, गोमती नगर, लखनऊ 226010',
    addressEnglish: 'DLF MyPAD, 1st Floor (Above Titan Eye+), Vibhuti Khand, Gomti Nagar, Lucknow, Uttar Pradesh 226010',
    landmarkHindi: 'Titan Eye+ के ऊपर, विभूति खंड, गोमती नगर',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+DLF+MyPAD+Gomti+Nagar+Lucknow',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  amritsar: {
    city: 'Amritsar',
    hindiCity: 'अमृतसर',
    aliases: ['amritsar', 'अमृतसर', 'ranjit avenue', 'punjab'],
    titleHindi: 'Gynocci Clinic - अमृतसर (रंजीत एवेन्यू)',
    addressHindi: 'SCO 138, 2nd Floor, D Block, रंजीत एवेन्यू, अमृतसर, पंजाब 143001',
    addressEnglish: 'SCO 138, 2nd Floor, D Block, Ranjit Avenue, Amritsar, Punjab 143001',
    landmarkHindi: 'D Block, रंजीत एवेन्यू',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Ranjit+Avenue+Amritsar',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  ludhiana: {
    city: 'Ludhiana',
    hindiCity: 'लुधियाना',
    aliases: ['ludhiana', 'लुधियाना', 'circuit house', 'pau'],
    titleHindi: 'Gynocci Clinic - लुधियाना (सर्किट हाउस रोड)',
    addressHindi: '1905, सर्किट हाउस रोड, गोबिंद नगर, PAU के पास, लुधियाना, पंजाब 141001',
    addressEnglish: '1905, Circuit House Road, Gobind Nagar, Near PAU, Ludhiana, Punjab 141001',
    landmarkHindi: 'सर्किट हाउस रोड, PAU के पास, गोबिंद नगर',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Circuit+House+Road+Ludhiana',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  patna: {
    city: 'Patna',
    hindiCity: 'पटना',
    aliases: ['patna', 'पटना', 'kankarbagh', 'bihar'],
    titleHindi: 'Gynocci Clinic - पटना (कंकड़बाग)',
    addressHindi: 'साईं स्वर्णिका, 3rd Floor, कुम्हरार, कंकड़बाग मेन रोड (सदर ब्लॉक के सामने), पटना 800026',
    addressEnglish: 'Sai Swarnika, 3rd Floor, Kumhrar, Kankarbagh Main Road (Opposite Sadar Block), Patna, Bihar 800026',
    landmarkHindi: 'सदर ब्लॉक के सामने, कंकड़बाग मेन रोड',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Kankarbagh+Main+Road+Patna',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  ranchi: {
    city: 'Ranchi',
    hindiCity: 'रांची',
    aliases: ['ranchi', 'रांची', 'kanke road', 'jharkhand'],
    titleHindi: 'Gynocci Clinic - रांची (कांके रोड)',
    addressHindi: 'मित्तल हाइट, 1st Floor, कांके रोड (CMPDI गेट के पास), रांची, झारखंड 834008',
    addressEnglish: 'Mittal Height, 1st Floor, Kanke Road (Near CMPDI Gate), Ranchi, Jharkhand 834008',
    landmarkHindi: 'CMPDI गेट के पास, मित्तल हाइट, कांके रोड',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Mittal+Height+Kanke+Road+Ranchi',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
  hisar: {
    city: 'Hisar',
    hindiCity: 'हिसार',
    aliases: ['hisar', 'हिसार', 'sector 14', 'haryana'],
    titleHindi: 'Gynocci Clinic - हिसार (सेक्टर 14)',
    addressHindi: 'DSS 234P, 1st Floor, Pocket-A, सेक्टर 14, हिसार, हरियाणा 125001',
    addressEnglish: 'DSS 234P, 1st Floor, Pocket-A, Sector 14, Hisar, Haryana 125001',
    landmarkHindi: 'Pocket-A, सेक्टर 14',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Sector+14+Hisar',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (सभी 7 दिन खुला / Open all 7 days)',
    helpline: '+91 8450000845',
  },
  rewari: {
    city: 'Rewari',
    hindiCity: 'रेवाड़ी',
    aliases: ['rewari', 'रेवाड़ी', 'model town'],
    titleHindi: 'Gynocci Clinic - रेवाड़ी (मॉडल टाउन)',
    addressHindi: '112 L, मॉडल टाउन, रेवाड़ी, हरियाणा 123401',
    addressEnglish: '112 L, Model Town, Rewari, Haryana 123401',
    landmarkHindi: 'मॉडल टाउन',
    googleMapsUrl: 'https://maps.google.com/?q=Gynocci+Model+Town+Rewari',
    timings: 'सुबह 10:00 से शाम 6:30 बजे तक (Wednesday से Monday खुला — Tuesday बंद)',
    helpline: '+91 8450000845',
  },
}

export function findClinicByCity(cityName?: string | null): ClinicDetails | null {
  if (!cityName) return null
  const cleaned = cityName.trim().toLowerCase()
  if (GYNOCCI_CLINICS[cleaned]) {
    return GYNOCCI_CLINICS[cleaned]
  }
  for (const clinic of Object.values(GYNOCCI_CLINICS)) {
    if (
      clinic.city.toLowerCase() === cleaned ||
      clinic.hindiCity === cityName.trim() ||
      clinic.aliases.some((alias) => alias.toLowerCase() === cleaned)
    ) {
      return clinic
    }
  }
  // Substring check (e.g. "new delhi", "delhi ncr")
  for (const clinic of Object.values(GYNOCCI_CLINICS)) {
    if (
      cleaned.includes(clinic.city.toLowerCase()) ||
      clinic.aliases.some((alias) => cleaned.includes(alias.toLowerCase()))
    ) {
      return clinic
    }
  }
  return null
}

export function formatClinicCard(clinicKeyOrCity: string, isEnglish: boolean = false): string {
  const clinic = findClinicByCity(clinicKeyOrCity)
  if (!clinic) return ''

  const sevenDays = ALL_SEVEN_DAYS_CLINICS.includes(clinic.city.toLowerCase() as any)
  const timingEnglish = sevenDays
    ? '10:00 AM to 6:30 PM (Monday to Sunday - Open all 7 days)'
    : '10:00 AM to 6:30 PM (Wednesday to Monday Open — Closed on Tuesdays)'

  if (isEnglish) {
    return (
      `🏥 **${clinic.city} Clinic (Gynocci Femtech)**\n` +
      `📍 **Address:** ${clinic.addressEnglish}\n` +
      `🗺️ **Google Maps Location:** ${clinic.googleMapsUrl}\n` +
      `⏰ **Timings:** ${timingEnglish}\n` +
      `📞 **Helpline:** ${clinic.helpline}\n\n` +
      `Would you like to visit our ${clinic.city} clinic to meet our senior doctor in-person, or would you prefer an online video consultation?`
    )
  }

  return (
    `🏥 **${clinic.titleHindi}**\n` +
    `📍 **Address:** ${clinic.addressHindi}\n` +
    `🗺️ **Google Maps Location:** ${clinic.googleMapsUrl}\n` +
    `⏰ **Timing:** ${clinic.timings}\n` +
    `📞 **Helpline:** ${clinic.helpline}\n\n` +
    `क्या आप हमारे ${clinic.hindiCity} Clinic आकर Senior Doctor से मिलना चाहेंगे या घर बैठे Online Video Consultation लेना चाहेंगे?`
  )
}

export function formatAllClinicsList(isEnglish: boolean = false): string {
  if (isEnglish) {
    return (
      'Gynocci physical clinics are currently available in these cities across India:\n' +
      '1. Jaipur (Head Office) — Open all 7 days\n' +
      '2. Hisar (Sector 14) — Open all 7 days\n' +
      '3. New Delhi (Rajouri Garden) — Closed on Tuesdays\n' +
      '4. Lucknow (Gomti Nagar) — Closed on Tuesdays\n' +
      '5. Amritsar (Ranjit Avenue) — Closed on Tuesdays\n' +
      '6. Ludhiana (Circuit House Road) — Closed on Tuesdays\n' +
      '7. Patna (Kankarbagh) — Closed on Tuesdays\n' +
      '8. Ranchi (Kanke Road) — Closed on Tuesdays\n' +
      '9. Rewari (Model Town) — Closed on Tuesdays\n\n' +
      'Timings: 10:00 AM to 6:30 PM (Note: Jaipur & Hisar are open all 7 days; other locations remain closed on Tuesdays).\n\n' +
      'Which city\'s clinic would you like to visit? Please let us know, and we will share the full address and Google Maps location.'
    )
  }

  return (
    'Gynocci के Physical Clinics इन शहरों में हैं:\n' +
    '1. जयपुर (Jaipur) - Head Office (सभी 7 दिन खुला)\n' +
    '2. हिसार (Hisar - सेक्टर 14) (सभी 7 दिन खुला)\n' +
    '3. नई दिल्ली (New Delhi - राजौरी गार्डन) (Tuesday बंद)\n' +
    '4. लखनऊ (Lucknow - गोमती नगर) (Tuesday बंद)\n' +
    '5. अमृतसर (Amritsar - रंजीत एवेन्यू) (Tuesday बंद)\n' +
    '6. लुधियाना (Ludhiana - सर्किट हाउस रोड) (Tuesday बंद)\n' +
    '7. पटना (Patna - कंकड़बाग) (Tuesday बंद)\n' +
    '8. रांची (Ranchi - कांके रोड) (Tuesday बंद)\n' +
    '9. रेवाड़ी (Rewari - मॉडल टाउन) (Tuesday बंद)\n\n' +
    'Timing: सुबह 10:00 से शाम 6:30 बजे तक (Hisar और Jaipur Clinic सभी 7 दिन खुलते हैं; बाकी Clinics Tuesday / मंगलवार को बंद रहते हैं)।\n\n' +
    'आप इनमें से किस शहर के Clinic में visit करना चाहते हैं? बता दीजिए, हम आपको पूरा Address और Google Maps Location भेज देंगे।'
  )
}

export function formatNoClinicCityMessage(city: string, isEnglish: boolean = false): string {
  return formatLocationAndDoctorPitch(city, isEnglish)
}

export interface NearbyClinicMatch {
  clinic: ClinicDetails
  isExactCity: boolean
  patientCity: string
}

export const NEARBY_CLINIC_MAPPING: Record<string, string[]> = {
  delhi: [
    'noida', 'greater noida', 'ghaziabad', 'meerut', 'gurgaon', 'gurugram', 'faridabad',
    'sonipat', 'panipat', 'rohtak', 'karnal', 'muzaffarnagar', 'bulandshahr', 'hapur',
    'aligarh', 'mathura', 'moradabad', 'bareilly', 'ncr', 'delhi ncr', 'saharanpur',
    'shamli', 'baghpat', 'modinagar', 'dadri', 'palwal'
  ],
  jaipur: [
    'ajmer', 'sikar', 'alwar', 'dausa', 'tonk', 'kota', 'bhilwara', 'bikaner', 'jodhpur',
    'bharatpur', 'jhunjhunu', 'churu', 'sawai madhopur', 'nagaur', 'pali', 'udaipur',
    'rajasthan', 'kishangarh', 'beawar', 'sujangarh', 'chittorgarh', 'shahpura'
  ],
  rewari: [
    'bawal', 'dharuhera', 'narnaul', 'bhiwadi', 'neemrana', 'mahendragarh', 'manesar',
    'jhajjar', 'charkhi dadri', 'behror', 'kotputli', 'tijara', 'kosli', 'taoru', 'pataudi'
  ],
  hisar: [
    'sirsa', 'fatehabad', 'jind', 'bhiwani', 'hansi', 'tohana', 'narwana', 'kaithal',
    'barwala', 'mandi adampur', 'ellinabad', 'uchana'
  ],
  amritsar: [
    'tarn taran', 'gurdaspur', 'batala', 'pathankot', 'kapurthala', 'hoshiarpur',
    'firozpur', 'firozepur', 'fazilka', 'jammu', 'kathua'
  ],
  ludhiana: [
    'jalandhar', 'moga', 'khanna', 'phagwara', 'nawanshahr', 'fatehgarh sahib', 'patiala',
    'sangrur', 'barnala', 'bathinda', 'malerkotla', 'chandigarh', 'mohali', 'panchkula',
    'ambala', 'samrala', 'raikot', 'jagraon', 'mandi gobindgarh', 'sirhind'
  ],
  lucknow: [
    'kanpur', 'ayodhya', 'barabanki', 'unnao', 'rae bareli', 'sitapur', 'hardoi',
    'sultanpur', 'gonda', 'bahraich', 'prayagraj', 'allahabad', 'varanasi', 'gorakhpur',
    'jhansi', 'fatehpur', 'lakhimpur', 'amethi', 'faizabad', 'basti', 'azamgarh'
  ],
  patna: [
    'gaya', 'muzaffarpur', 'bhagalpur', 'darbhanga', 'bihar sharif', 'arrah', 'bhojpur',
    'chapra', 'saran', 'begusarai', 'samastipur', 'hajipur', 'vaishali', 'nalanda',
    'purnia', 'motihari', 'siwan', 'sasaram', 'buxar', 'madhubani'
  ],
  ranchi: [
    'jamshedpur', 'dhanbad', 'bokaro', 'hazaribagh', 'ramgarh', 'deoghar', 'giridih',
    'chaibasa', 'medininagar', 'daltonganj', 'purulia', 'rourkela', 'koderma', 'khunti',
    'lohardaga', 'gumla', 'simdega'
  ],
}

/**
 * Finds if a given patient city matches one of our 9 physical clinic cities directly,
 * or is in the immediate geographic proximity of one of our clinics.
 */
export function findNearbyClinic(cityName?: string | null): NearbyClinicMatch | null {
  if (!cityName) return null
  const cleaned = cityName.trim().toLowerCase()

  // 1. Direct match with official 9 clinic cities
  const direct = findClinicByCity(cityName)
  if (direct) {
    return {
      clinic: direct,
      isExactCity: true,
      patientCity: direct.city,
    }
  }

  // 2. Proximity check in nearby cities / regions
  for (const [clinicKey, nearbyList] of Object.entries(NEARBY_CLINIC_MAPPING)) {
    const isNearby = nearbyList.some(
      (nc) => cleaned === nc || cleaned.includes(nc) || nc.includes(cleaned),
    )
    if (isNearby) {
      const clinic = GYNOCCI_CLINICS[clinicKey]
      if (clinic) {
        return {
          clinic,
          isExactCity: false,
          patientCity: cityName.trim(),
        }
      }
    }
  }

  return null
}

/**
 * Formats a location acknowledgment that:
 * 1. Analyzes proximity to Gynocci's 9 clinics and highlights the nearest clinic (with Google Maps link).
 * 2. Contrasts in-person Nadi Parikshan with online Jeebha Parikshan + reports analysis.
 * 3. Highlights the Panel of 5 Senior Doctors deep study and discussion to establish deep patient trust.
 */
export function formatLocationAndDoctorPitch(cityName: string, isEnglish: boolean = false): string {
  const match = findNearbyClinic(cityName)

  if (isEnglish) {
    if (match?.isExactCity) {
      const timingNote = ALL_SEVEN_DAYS_CLINICS.includes(match.clinic.city.toLowerCase() as any)
        ? '10:00 AM to 6:30 PM (All 7 Days Open)'
        : '10:00 AM to 6:30 PM (Wednesday to Monday Open — Closed on Tuesdays)'
      return (
        `🏥 **Gynocci Clinic - ${match.clinic.city}**\n` +
        `📍 Address: ${match.clinic.addressEnglish}\n` +
        `🗺️ Google Maps: ${match.clinic.googleMapsUrl}\n` +
        `⏰ Timings: ${timingNote}\n` +
        `---\n` +
        `🌿 **Consultation Options:**\n` +
        `• **Clinic Visit:** In-person **Nadi Parikshan (Pulse Examination)** by senior doctors to detect internal dosha imbalances without side-effects.\n` +
        `• **Online Video Consultation:** Dedicated 45-minute consultation including **Jeebha Parikshan (Tongue Examination)** and thorough review of all your previous medical reports.\n` +
        `• **5 Senior Doctors Panel:** Our dedicated board of 5 senior doctors deeply studies your case together before consultation so you get complete, unhurried guidance!\n` +
        `---\n` +
        `Would you like to book a Clinic Visit at ${match.clinic.city} or an Online Video Consultation?`
      )
    }

    if (match && !match.isExactCity) {
      return (
        `Nearest to your location (${match.patientCity}), our **${match.clinic.city} Clinic** is available:\n` +
        `📍 Address: ${match.clinic.addressEnglish}\n` +
        `🗺️ Google Maps: ${match.clinic.googleMapsUrl}\n` +
        `---\n` +
        `• If you wish to visit the clinic, you can come to our ${match.clinic.city} clinic for in-person **Nadi Parikshan (Pulse Examination)**.\n` +
        `• You can also take a detailed 45-minute **Online Video Consultation** from home where doctors perform **Jeebha Parikshan (Tongue Examination)** and report analysis.\n` +
        `• Our panel of 5 Senior Doctors reviews your case history so that your doubts are completely addressed.\n` +
        `---\n` +
        `Which option would you prefer: a Clinic Visit at ${match.clinic.city} or an Online Video Consultation?`
      )
    }

    return (
      `Gynocci currently does not have a physical clinic in ${cityName}. However, you can consult our senior doctors from the comfort of home via a dedicated 45-minute **Online Video Consultation**!\n` +
      `---\n` +
      `Our doctors perform **Jeebha Parikshan (Tongue Examination)**, facial analysis, and an extensive review of all your prior reports. Furthermore, our panel of 5 Senior Doctors deeply studies your case together.\n` +
      `---\n` +
      `Shall I book your Online Video Consultation appointment?`
    )
  }

  // Hindi (Default - simple natural Hindi + common English/Hinglish words)
  if (match?.isExactCity) {
    return (
      `🏥 **${match.clinic.titleHindi}**\n` +
      `📍 Address: ${match.clinic.addressHindi}\n` +
      `🗺️ Google Maps: ${match.clinic.googleMapsUrl}\n` +
      `⏰ Timing: ${match.clinic.timings}\n` +
      `---\n` +
      `🌿 **Doctor Consultation के 2 आसान options:**\n` +
      `1. **Clinic Visit:** Clinic पर हमारे Senior Doctors आपकी **Nadi Parikshan (नाड़ी जांच)** करके body के अंदर के root cause को समझते हैं और बिना किसी side-effect के natural इलाज करते हैं।\n` +
      `2. **Online Video Consultation:** अगर आप Clinic नहीं आ सकते, तो घर बैठे 45 मिनट की Video Call में Doctors **Jeebha Parikshan (जीभ देखकर जांच)** और आपकी पुरानी Reports को अच्छे से check करते हैं।\n` +
      `---\n` +
      `✨ खास बात: हमारी **5 Senior Doctors की टीम** आपका case पहले से अच्छे से discuss करती है ताकि आपका कोई भी doubt न बचे।\n` +
      `क्या आप हमारे ${match.clinic.hindiCity} Clinic में आना चाहेंगे या घर बैठे Online Video Consultation लेना चाहेंगे?`
    )
  }

  if (match && !match.isExactCity) {
    return (
      `आपकी location **${match.patientCity}** के सबसे पास हमारा **${match.clinic.titleHindi}** है:\n` +
      `📍 Address: ${match.clinic.addressHindi}\n` +
      `🗺️ Google Maps: ${match.clinic.googleMapsUrl}\n` +
      `⏰ Timing: ${match.clinic.timings}\n` +
      `---\n` +
      `• **Clinic Visit:** आप चाहें तो ${match.clinic.hindiCity} Clinic आ सकते हैं, जहाँ Doctors आपकी **Nadi Parikshan (नाड़ी जांच)** करके problem को root cause से समझेंगे।\n` +
      `• **Online Video Consultation:** या फिर आप घर बैठे 45 मिनट का **Online Video Consultation** ले सकते हैं, जिसमें Doctors **Jeebha Parikshan** और आपकी पिछली Reports check करेंगे।\n` +
      `---\n` +
      `हमारी **5 Senior Doctors की टीम** आपकी problem को अच्छे से देखकर सही solution बनाती है। आप किस option से Appointment लेना चाहेंगे?`
    )
  }

  return (
    `आपकी location **${cityName}** में अभी हमारा Physical Clinic नहीं है, इसलिए आप घर बैठे हमारे Senior Doctors के साथ 45 मिनट का **ऑनलाइन वीडियो कंसल्टेशन (Online Video Consultation)** ले सकते हैं।\n` +
    `---\n` +
    `Video Consultation में Doctors **Jeebha Parikshan (जीभ देखकर जांच)** और आपकी पुरानी सभी Reports को अच्छे से check करते हैं। साथ ही हमारी **5 Senior Doctors की टीम** मिलकर आपका case discuss करती है।\n` +
    `---\n` +
    `क्या मैं आपका Online Video Consultation Appointment book कर दूँ?`
  )
}

/**
 * Clinic locations that remain CLOSED on Tuesdays.
 * Only Hisar and Jaipur clinics are open all 7 days (including Tuesday).
 */
export const TUESDAY_CLOSED_CLINICS = [
  'kolkata',
  'calcutta',
  'कोलकाता',
  'amritsar',
  'अमृतसर',
  'delhi',
  'new delhi',
  'दिल्ली',
  'नई दिल्ली',
  'rewari',
  'रेवाड़ी',
  'ludhiana',
  'लुधियाना',
  'patna',
  'पटना',
  'ranchi',
  'रांची',
  'lucknow',
  'लखनऊ',
] as const

export const ALL_SEVEN_DAYS_CLINICS = ['hisar', 'jaipur', 'हिसार', 'जयपुर'] as const

/**
 * Returns true if the specified city/clinic location is closed on Tuesdays.
 * Kolkata, Amritsar, Delhi, Rewari, Ludhiana, Patna, Ranchi, Lucknow -> Closed on Tuesday (true).
 * Hisar, Jaipur -> Open all 7 days (false).
 */
export function isTuesdayClosedCity(cityOrLocation?: string | null): boolean {
  if (!cityOrLocation) return false
  const cleaned = cityOrLocation.trim().toLowerCase()
  if (!cleaned) return false

  // Hisar & Jaipur are open all 7 days including Tuesday
  if (ALL_SEVEN_DAYS_CLINICS.some((c) => cleaned === c || cleaned.includes(c))) {
    return false
  }

  return TUESDAY_CLOSED_CLINICS.some((c) => cleaned === c || cleaned.includes(c))
}

function getTodayIST(referenceNow?: Date): Date {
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
  return new Date(year, month - 1, day)
}

const MONTH_INDEX_MAP: Record<string, number> = {
  jan: 0, january: 0, 'जनवरी': 0,
  feb: 1, february: 1, 'फरवरी': 1, 'फ़रवरी': 1,
  mar: 2, march: 2, 'मार्च': 2,
  apr: 3, april: 3, 'अप्रैल': 3,
  may: 4, 'मई': 4,
  jun: 5, june: 5, 'जून': 5,
  jul: 6, july: 6, 'जुलाई': 6,
  aug: 7, august: 7, 'अगस्त': 7,
  sep: 8, sept: 8, september: 8, 'सितंबर': 8, 'सितम्बर': 8,
  oct: 9, october: 9, 'अक्टूबर': 9, 'अक्तूबर': 9,
  nov: 10, november: 10, 'नवंबर': 10, 'नवम्बर': 10,
  dec: 11, december: 11, 'दिसंबर': 11, 'दिसम्बर': 11,
}

const WEEKDAY_PATTERNS: { dayIndex: number; patterns: RegExp[] }[] = [
  {
    dayIndex: 0,
    patterns: [/\b(?:sun|sunday|ravivar|raviwar|itvar|itwar|etwar)\b/i, /रविवार|इतवार|ऐतवार/],
  },
  {
    dayIndex: 1,
    patterns: [/\b(?:mon|monday|somwar|somvar)\b/i, /सोमवार|सोम/],
  },
  {
    dayIndex: 2,
    patterns: [/\b(?:tue|tues|tuesday|mangalvar|mangalwar|mangal)\b/i, /मंगलवार|मंगल/],
  },
  {
    dayIndex: 3,
    patterns: [/\b(?:wed|weds|wednesday|budhwar|budhvar|budh)\b/i, /बुधवार|बुध/],
  },
  {
    dayIndex: 4,
    patterns: [/\b(?:thu|thur|thurs|thursday|guruwar|guruvar|veerwar|virwar|brihaspatiwar|brihaspativar)\b/i, /गुरुवार|वीरवार|बृहस्पतिवार/],
  },
  {
    dayIndex: 5,
    patterns: [/\b(?:fri|friday|shukrawar|shukravar|shukravaar)\b/i, /शुक्रवार|शुक्र/],
  },
  {
    dayIndex: 6,
    patterns: [/\b(?:sat|saturday|shanivar|shaniwar)\b/i, /शनिवार|शनीवार|शनि/],
  },
]

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const HINDI_DAY_NAMES = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार']

/** Formats an IST calendar date as e.g. "9 December 2026 (Wednesday)". */
export function formatISTDateWithWeekday(d: Date): string {
  return `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()} (${DAY_NAMES[d.getDay()]})`
}

/**
 * Finds any "<day> <month> [year] (<weekday>)" mentions in text and fixes any
 * LLM-hallucinated weekday (e.g. "8 December 2026 (शुक्रवार)") to match the
 * true IST calendar day (e.g. "8 December 2026 (Tuesday)").
 */
export function fixExplicitDateWeekdaysIST(text: string, referenceNow?: Date): string {
  if (!text) return text
  const monthNamesRegex = Object.keys(MONTH_INDEX_MAP).join('|')
  const hindiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
  const toAsciiDigits = (s: string) => s.replace(/[०-९]/g, (c) => String(hindiDigits.indexOf(c)))

  const todayIST = getTodayIST(referenceNow)
  const dateWithParenDayRegex = new RegExp(
    `([\\d०-९]{1,2})(?:st|nd|rd|th)?\\s+(${monthNamesRegex})(?:[\\s,]+([\\d०-९]{4}))?\\s*\\(([^)\\n]{2,35})\\)`,
    'gi',
  )

  return text.replace(dateWithParenDayRegex, (full, rawDay, rawMonth, rawYear, rawParen) => {
    const isDayMention =
      WEEKDAY_PATTERNS.some((w) => w.patterns.some((p) => p.test(rawParen))) ||
      /(?:var|war|day|वार)/i.test(rawParen)
    if (!isDayMention) return full

    const d = parseInt(toAsciiDigits(rawDay), 10)
    const m = MONTH_INDEX_MAP[rawMonth.toLowerCase()]
    const y = rawYear ? parseInt(toAsciiDigits(rawYear), 10) : todayIST.getFullYear()
    if (m === undefined || Number.isNaN(d) || Number.isNaN(y)) return full

    const dt = new Date(y, m, d)
    if (isNaN(dt.getTime()) || dt.getMonth() !== m) return full

    return formatISTDateWithWeekday(dt)
  })
}

/**
 * Extracts a weekday index (0=Sun..6=Sat) from Hindi, Hinglish, or English text.
 * Returns null if no weekday is mentioned or multiple conflicting weekdays exist.
 */
export function extractWeekdayFromText(input?: string | null): { dayIndex: number; explicitNextWeek: boolean } | null {
  if (!input || !input.trim()) return null
  const text = input.trim()
  const matched: number[] = []

  for (const entry of WEEKDAY_PATTERNS) {
    if (entry.patterns.some((re) => re.test(text))) {
      matched.push(entry.dayIndex)
    }
  }

  if (matched.length !== 1) return null

  const explicitNextWeek =
    /\b(?:next\s+week|agle\s+hafte|agla\s+hafte)\b/i.test(text) ||
    /(?:अगले\s*हफ्ते|आने\s*वाले\s*हफ्ते)/.test(text) ||
    (/\b(?:next|agla|agle)\b/i.test(text) || /अगले|अगला/.test(text))

  return { dayIndex: matched[0], explicitNextWeek }
}

/** Resolves the upcoming IST calendar Date for a given weekday index (0=Sun..6=Sat). */
export function resolveUpcomingWeekdayIST(
  dayIndex: number,
  referenceNow?: Date,
  explicitNextWeek = false,
): Date {
  const todayIST = getTodayIST(referenceNow)
  const diff = (dayIndex - todayIST.getDay() + 7) % 7
  const offset = diff === 0 && explicitNextWeek ? 7 : diff
  const target = new Date(todayIST)
  target.setDate(target.getDate() + offset)
  return target
}

/**
 * Checks whether the string contains an explicit calendar date (ISO, DD/MM/YYYY, or "8 December [2026]")
 * as opposed to relative words or pure weekday mentions.
 */
export function parseExplicitNumericOrMonthDateIST(dateInput?: string | null, referenceNow?: Date): Date | null {
  if (!dateInput || !dateInput.trim()) return null
  let text = dateInput.trim()

  // Convert Hindi digits to ASCII
  const hindiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
  text = text.replace(/[०-९]/g, (c) => String(hindiDigits.indexOf(c)))

  const todayIST = getTodayIST(referenceNow)

  // ISO format: YYYY-MM-DD
  const isoMatch = text.match(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/)
  if (isoMatch) {
    const y = parseInt(isoMatch[1], 10)
    const m = parseInt(isoMatch[2], 10) - 1
    const d = parseInt(isoMatch[3], 10)
    const dt = new Date(y, m, d)
    if (!isNaN(dt.getTime())) return dt
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})\b/)
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10)
    const m = parseInt(dmyMatch[2], 10) - 1
    let y = parseInt(dmyMatch[3], 10)
    if (y < 100) y += 2000
    const dt = new Date(y, m, d)
    if (!isNaN(dt.getTime()) && dt.getMonth() === m) return dt
  }

  // "8 December 2026" / "8 Dec" / "December 8, 2026"
  const monthNamesRegex = Object.keys(MONTH_INDEX_MAP).join('|')
  const dayFirst = text.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?\\s+(${monthNamesRegex})(?:[\\s,]+(\\d{4}))?`, 'i'))
  if (dayFirst) {
    const d = parseInt(dayFirst[1], 10)
    const m = MONTH_INDEX_MAP[dayFirst[2].toLowerCase()]
    const y = dayFirst[3] ? parseInt(dayFirst[3], 10) : todayIST.getFullYear()
    if (m !== undefined) {
      const dt = new Date(y, m, d)
      if (!isNaN(dt.getTime())) return dt
    }
  }

  const monthFirst = text.match(new RegExp(`(${monthNamesRegex})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:[\\s,]+(\\d{4}))?`, 'i'))
  if (monthFirst) {
    const m = MONTH_INDEX_MAP[monthFirst[1].toLowerCase()]
    const d = parseInt(monthFirst[2], 10)
    const y = monthFirst[3] ? parseInt(monthFirst[3], 10) : todayIST.getFullYear()
    if (m !== undefined) {
      const dt = new Date(y, m, d)
      if (!isNaN(dt.getTime())) return dt
    }
  }

  return null
}

/**
 * Attempts to parse an explicit, relative, or weekday conversational date string
 * into a local calendar Date (IST).
 */
export function parseCalendarDateIST(dateInput?: string | null, referenceNow?: Date): Date | null {
  if (!dateInput || !dateInput.trim()) return null
  let text = dateInput.trim()

  // Convert Hindi digits to ASCII
  const hindiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९']
  text = text.replace(/[०-९]/g, (c) => String(hindiDigits.indexOf(c)))

  const lower = text.toLowerCase()
  const todayIST = getTodayIST(referenceNow)

  // 1. Explicit numeric or month calendar date (e.g. "9 December 2026", "2026-12-08", "08/12/2026")
  const explicitDate = parseExplicitNumericOrMonthDateIST(text, referenceNow)
  if (explicitDate) return explicitDate

  // 2. Explicit relative words (strict IST priority, including Indian Hinglish shorthands kl/aj/prso)
  if (/\b(?:narso|narson|nrso)\b/i.test(lower) || /नरसों/.test(text)) {
    const d = new Date(todayIST)
    d.setDate(d.getDate() + 3)
    return d
  }
  if (/\b(?:parso|parson|prso|day\s+after\s+tomorrow)\b/i.test(lower) || /परसों/.test(text)) {
    const d = new Date(todayIST)
    d.setDate(d.getDate() + 2)
    return d
  }
  if ((/\b(?:kal|kl|kll|tomorrow)\b/i.test(lower) || /कल/.test(text)) && !/\b(?:aaj|aj)\b/i.test(lower)) {
    const d = new Date(todayIST)
    d.setDate(d.getDate() + 1)
    return d
  }
  if (/\b(?:aaj|aj|today)\b/i.test(lower) || /आज/.test(text)) {
    return todayIST
  }

  // 3. Weekday mention (e.g. "budhwar", "wednesday", "बुधवार", "somwar", "mangalvar")
  const weekday = extractWeekdayFromText(text)
  if (weekday) {
    return resolveUpcomingWeekdayIST(weekday.dayIndex, referenceNow, weekday.explicitNextWeek)
  }

  return null
}

/**
 * Returns true if the given date string / user message explicitly refers to a Tuesday.
 */
export function isDateOnTuesday(dateInput?: string | null, referenceNow?: Date): boolean {
  if (!dateInput || !dateInput.trim()) return false
  const text = dateInput.trim()

  // When an explicit numeric/month date is present (e.g. "9 December 2026"), trust the real IST calendar day
  const explicitDate = parseExplicitNumericOrMonthDateIST(text, referenceNow)
  if (explicitDate) {
    return explicitDate.getDay() === 2
  }

  // Explicit weekday mention without a conflicting explicit numeric date
  if (/\b(?:tue|tues|tuesday|mangalvar|mangalwar|mangal)\b/i.test(text) || /मंगलवार|मंगल/.test(text)) {
    return true
  }

  const parsed = parseCalendarDateIST(text, referenceNow)
  if (parsed) {
    return parsed.getDay() === 2 // 2 === Tuesday
  }

  return false
}

/**
 * Generates a 14-day calendar schedule in IST so the LLM always knows exact weekdays
 * (specifically which dates fall on Tuesdays and how Hindi/English weekdays map to IST dates).
 */
export function getUpcomingCalendarContext(days: number = 14, referenceNow?: Date): string {
  const start = getTodayIST(referenceNow)
  const lines: string[] = []
  const tuesdays: string[] = []

  for (let i = 0; i < days; i++) {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    const label = `${d.getDate()} ${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
    const dayIdx = d.getDay()
    const dayName = DAY_NAMES[dayIdx]
    const hindiDay = HINDI_DAY_NAMES[dayIdx]
    const relTag = i === 0 ? ' [TODAY / आज]' : i === 1 ? ' [TOMORROW / कल]' : i === 2 ? ' [DAY AFTER TOMORROW / परसों]' : ''
    const closedTag = dayIdx === 2 ? ' [CLOSED IN KOLKATA, AMRITSAR, DELHI, REWARI, LUDHIANA, PATNA, RANCHI, LUCKNOW]' : ''
    lines.push(`${label} = ${dayName} (${hindiDay})${relTag}${closedTag}`)
    if (dayIdx === 2) tuesdays.push(label)
  }

  return (
    `Upcoming 14 Days Calendar (Asia/Kolkata IST):\n` +
    lines.map((l) => `  • ${l}`).join('\n') +
    `\n  • UPCOMING TUESDAYS (CLOSED in Kolkata, Amritsar, Delhi, Rewari, Ludhiana, Patna, Ranchi, Lucknow): ${tuesdays.join(', ')}`
  )
}

/**
 * Formats a polite reply in the patient's active language explaining that the clinic
 * in that city is closed on Tuesdays, while offering another day (such as Wednesday)
 * and noting Hisar & Jaipur are open all 7 days.
 */
export function formatTuesdayClosedMessage(
  cityName: string,
  targetLang?: { code: string; name?: string } | null,
  requestedDate?: string | null,
  referenceNow?: Date
): string {
  const cleanCity = cityName.trim()
  const parsed = parseCalendarDateIST(requestedDate, referenceNow)
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ]
  let nextDayTextEn = 'Wednesday (or any other day from Wednesday to Monday)'
  let nextDayTextHi = 'बुधवार (Wednesday) या कोई और दिन'
  if (parsed && parsed.getDay() === 2) {
    const wed = new Date(parsed)
    wed.setDate(wed.getDate() + 1)
    const wedLabel = `${wed.getDate()} ${monthNames[wed.getMonth()]} ${wed.getFullYear()}`
    nextDayTextEn = `Wednesday (${wedLabel}) or another convenient day`
    nextDayTextHi = `बुधवार (${wedLabel}) या कोई दूसरा दिन`
  }

  const code = targetLang?.code || 'hi'

  if (code === 'en') {
    return (
      `Sorry, our **${cleanCity} Clinic** remains **closed on Tuesdays**. 🙏\n` +
      `---\n` +
      `We would be happy to book your appointment for **${nextDayTextEn}** (10:00 AM to 6:30 PM). Please let us know which day and time works best for you!\n` +
      `*(Note: Only our **Hisar** and **Jaipur** clinics are open all 7 days including Tuesday, or you can also opt for an Online Video Consultation.)*`
    )
  }

  if (code === 'pa') {
    return (
      `ਮਾਫ਼ ਕਰਨਾ ਜੀ, **ਮੰਗਲਵਾਰ (Tuesday)** ਨੂੰ ਸਾਡਾ **${cleanCity} Clinic** ਬੰਦ ਰਹਿੰਦਾ ਹੈ। 🙏\n` +
      `---\n` +
      `ਤੁਸੀਂ **${nextDayTextEn}** (ਸਵੇਰੇ 10:00 ਤੋਂ ਸ਼ਾਮ 6:30 ਵਜੇ) ਕਿਸੇ ਵੀ ਦਿਨ ਦੀ Appointment book ਕਰਵਾ ਸਕਦੇ ਹੋ। ਦੱਸੋ ਜੀ ਤੁਹਾਨੂੰ ਕਿਹੜਾ ਦਿਨ ਅਤੇ time ਸਹੀ ਰਹੇਗਾ? 🌸`
    )
  }

  if (code === 'bn') {
    return (
      `দুঃখিত, **মঙ্গলবার (Tuesday)** আমাদের **${cleanCity} Clinic** বন্ধ থাকে। 🙏\n` +
      `---\n` +
      `আপনি চাইলে **${nextDayTextEn}** (সকাল 10:00 থেকে সন্ধ্যা 6:30) অন্য যেকোনো দিনের Appointment নিতে পারেন। আপনার কোন দিন এবং সময় সুবিধা হবে জানাবেন প্লিজ! 🌸`
    )
  }

  if (code === 'mr') {
    return (
      `माफ करा, **मंगळवारी (Tuesday)** आमचे **${cleanCity} Clinic** बंद असते। 🙏\n` +
      `---\n` +
      `तुम्ही **${nextDayTextEn}** (सकाळी 10:00 ते संध्याकाळी 6:30) इतर कोणत्याही दिवसाची Appointment घेऊ शकता. कृपया तुम्हाला कोणता दिवस आणि वेळ सोयीची आहे ते सांगा! 🌸`
    )
  }

  if (code === 'gu') {
    return (
      `માફ કરશો, **મંગળવારે (Tuesday)** અમારું **${cleanCity} Clinic** બંધ રહે છે. 🙏\n` +
      `---\n` +
      `તમે **${nextDayTextEn}** (સવારે 10:00 થી સાંજે 6:30) બીજા કોઈપણ દિવસની Appointment બુક કરાવી શકો છો. તમને કયો દિવસ અને સમય અનુકૂળ રહેશે તે જણાવશો! 🌸`
    )
  }

  // Default Hindi (natural conversational Hindi + easy English words)
  return (
    `माफ़ कीजिए जी, **Tuesday (मंगलवार)** को हमारा **${cleanCity} Clinic** बंद रहता है। 🙏\n` +
    `---\n` +
    `आप **${nextDayTextHi}** (सुबह 10:00 से शाम 6:30 बजे के बीच) के लिए Appointment book करवा सकते हैं। बताइए आपको कौन सा दिन और time सूट करेगा? 🌸\n` +
    `*(Note: हमारे **Hisar** और **Jaipur** Clinic सभी 7 दिन खुले रहते हैं, बाकी शहरों में Clinic Tuesday को बंद रहते हैं।)*`
  )
}
