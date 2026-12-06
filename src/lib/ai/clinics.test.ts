import { describe, it, expect } from 'vitest'
import {
  GYNOCCI_CLINICS,
  findClinicByCity,
  formatClinicCard,
  formatAllClinicsList,
  formatNoClinicCityMessage,
  findNearbyClinic,
  isTuesdayClosedCity,
  isDateOnTuesday,
  formatTuesdayClosedMessage,
  parseCalendarDateIST,
  formatISTDateWithWeekday,
} from './clinics'

describe('clinics directory and formatting', () => {
  it('contains exactly 9 physical clinic locations with valid Google Maps URLs', () => {
    const keys = Object.keys(GYNOCCI_CLINICS)
    expect(keys).toHaveLength(9)

    for (const key of keys) {
      const clinic = GYNOCCI_CLINICS[key]
      expect(clinic.googleMapsUrl).toMatch(/^https:\/\/maps\.google\.com\/\?q=Gynocci\+/)
      expect(clinic.helpline).toBe('+91 8450000845')
      expect(clinic.timings).toContain('10:00')
      expect(clinic.timings).toContain('6:30')
    }
  })

  it('correctly finds clinics by english name, hindi name, or aliases', () => {
    expect(findClinicByCity('jaipur')?.city).toBe('Jaipur')
    expect(findClinicByCity('जयपुर')?.city).toBe('Jaipur')
    expect(findClinicByCity('Delhi')?.city).toBe('Delhi')
    expect(findClinicByCity('New Delhi')?.city).toBe('Delhi')
    expect(findClinicByCity('नई दिल्ली')?.city).toBe('Delhi')
    expect(findClinicByCity('Rajouri Garden')?.city).toBe('Delhi')
    expect(findClinicByCity('Lucknow')?.city).toBe('Lucknow')
    expect(findClinicByCity('Amritsar')?.city).toBe('Amritsar')
    expect(findClinicByCity('Ludhiana')?.city).toBe('Ludhiana')
    expect(findClinicByCity('Patna')?.city).toBe('Patna')
    expect(findClinicByCity('Ranchi')?.city).toBe('Ranchi')
    expect(findClinicByCity('Hisar')?.city).toBe('Hisar')
    expect(findClinicByCity('Rewari')?.city).toBe('Rewari')
    expect(findClinicByCity('Surat')).toBeNull()
  })

  it('formats clinic card with exact verified Google Maps URL in Hindi and English', () => {
    const jaipurCardHindi = formatClinicCard('Jaipur', false)
    expect(jaipurCardHindi).toContain('Gynocci Clinic - जयपुर (Head Office)')
    expect(jaipurCardHindi).toContain('45, हनुमान वाटिका, चित्रकूट मार्ग')
    expect(jaipurCardHindi).toContain('https://maps.google.com/?q=Gynocci+Tagore+Nagar+Vaishali+Nagar+Jaipur')
    expect(jaipurCardHindi).toContain('+91 8450000845')

    const delhiCardEng = formatClinicCard('Delhi', true)
    expect(delhiCardEng).toContain('Delhi Clinic')
    expect(delhiCardEng).toContain('https://maps.google.com/?q=Gynocci+Rajouri+Garden+New+Delhi')
  })

  it('formats no-clinic message for non-clinic cities correctly', () => {
    const suratMsg = formatNoClinicCityMessage('Surat', false)
    expect(suratMsg).toContain('Surat')
    expect(suratMsg).toContain('45 मिनट का')
    expect(suratMsg).toContain('ऑनलाइन वीडियो कंसल्टेशन')
  })

  it('enforces Tuesday closure only on Kolkata, Amritsar, Delhi, Rewari, Ludhiana, Patna, Ranchi, Lucknow and keeps Hisar & Jaipur open all 7 days', () => {
    const closedCities = ['Kolkata', 'Amritsar', 'Delhi', 'New Delhi', 'Rewari', 'Ludhiana', 'Patna', 'Ranchi', 'Lucknow']
    for (const c of closedCities) {
      expect(isTuesdayClosedCity(c)).toBe(true)
    }

    expect(isTuesdayClosedCity('Hisar')).toBe(false)
    expect(isTuesdayClosedCity('Jaipur')).toBe(false)
    expect(isTuesdayClosedCity('हिसार')).toBe(false)
    expect(isTuesdayClosedCity('जयपुर')).toBe(false)
  })

  it('detects Tuesday calendar dates and relative dates accurately in IST', () => {
    // 2026-12-01 is Tuesday in IST
    const tuesdayIST = new Date('2026-12-01T10:00:00+05:30')
    expect(isDateOnTuesday('1 December 2026')).toBe(true)
    expect(isDateOnTuesday('8 December 2026')).toBe(true)
    expect(isDateOnTuesday('2026-12-08')).toBe(true)
    expect(isDateOnTuesday('Tuesday')).toBe(true)
    expect(isDateOnTuesday('मंगलवार')).toBe(true)
    expect(isDateOnTuesday('aaj', tuesdayIST)).toBe(true)
    expect(isDateOnTuesday('kal', tuesdayIST)).toBe(false) // Wednesday Dec 2

    // Monday 2026-11-30 -> kal is Tuesday Dec 1
    const mondayIST = new Date('2026-11-30T10:00:00+05:30')
    expect(isDateOnTuesday('kal', mondayIST)).toBe(true)
    expect(isDateOnTuesday('aaj', mondayIST)).toBe(false)

    // Explicit non-Tuesday date
    expect(isDateOnTuesday('2 December 2026')).toBe(false)
  })

  it('formats polite Tuesday closed reply across Hindi, English, Punjabi, and Bengali', () => {
    const hiMsg = formatTuesdayClosedMessage('Delhi', { code: 'hi' }, '8 December 2026')
    expect(hiMsg).toContain('Delhi Clinic')
    expect(hiMsg).toContain('Tuesday')
    expect(hiMsg).toContain('9 December 2026')
    expect(hiMsg).toContain('Hisar')
    expect(hiMsg).toContain('Jaipur')

    const enMsg = formatTuesdayClosedMessage('Kolkata', { code: 'en' }, '8 December 2026')
    expect(enMsg).toContain('closed on Tuesdays')
    expect(enMsg).toContain('Wednesday (9 December 2026)')

    const paMsg = formatTuesdayClosedMessage('Amritsar', { code: 'pa' }, '8 December 2026')
    expect(paMsg).toContain('Amritsar Clinic')

    const bnMsg = formatTuesdayClosedMessage('Kolkata', { code: 'bn' }, '8 December 2026')
    expect(bnMsg).toContain('Kolkata Clinic')
  })

  it('correctly detects nearby clinics for surrounding cities', () => {
    const noidaMatch = findNearbyClinic('Noida')
    expect(noidaMatch?.clinic.city).toBe('Delhi')
    expect(noidaMatch?.isExactCity).toBe(false)

    const ajmerMatch = findNearbyClinic('Ajmer')
    expect(ajmerMatch?.clinic.city).toBe('Jaipur')

    const kanpurMatch = findNearbyClinic('Kanpur')
    expect(kanpurMatch?.clinic.city).toBe('Lucknow')

    const jalandharMatch = findNearbyClinic('Jalandhar')
    expect(jalandharMatch?.clinic.city).toBe('Ludhiana')
  })

  it('formats all-clinics list with 9 cities', () => {
    const allList = formatAllClinicsList(false)
    expect(allList).toContain('जयपुर (Jaipur)')
    expect(allList).toContain('नई दिल्ली (New Delhi')
    expect(allList).toContain('लखनऊ (Lucknow')
    expect(allList).toContain('रेवाड़ी (Rewari')
  })

  it('resolves Hindi and English weekdays like Budhwar accurately in IST', () => {
    // Sunday 6 Dec 2026 IST -> Budhwar (Wednesday) MUST be 9 Dec 2026, never Tuesday 8 Dec
    const sundayIST = new Date('2026-12-06T12:00:00+05:30')
    const budhwar = parseCalendarDateIST('budhwar ko book kr do', sundayIST)
    expect(budhwar).not.toBeNull()
    expect(formatISTDateWithWeekday(budhwar!)).toBe('9 December 2026 (Wednesday)')
    expect(isDateOnTuesday('budhwar', sundayIST)).toBe(false)
    expect(isDateOnTuesday('बुधवार', sundayIST)).toBe(false)
    expect(isDateOnTuesday('mangalvar', sundayIST)).toBe(true)
    expect(isDateOnTuesday('सोमवार', sundayIST)).toBe(false)
  })
})
