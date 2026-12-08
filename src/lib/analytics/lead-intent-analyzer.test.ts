import { describe, it, expect } from 'vitest';
import { analyzeLeadIntent } from './lead-intent-analyzer';

describe('lead-intent-analyzer', () => {
  it('identifies confirmed bookings', () => {
    const analysis = analyzeLeadIntent({
      name: 'Sunita Sharma',
      phone: '+919876543210',
      city: 'Jaipur',
      hasBooking: true,
      bookingStatus: 'confirmed',
    });

    expect(analysis.intent_stage).toBe('booked');
    expect(analysis.intent_label).toContain('Booking Confirmed');
    expect(analysis.urgency).toBe('low');
  });

  it('identifies fees hesitation drop-off', () => {
    const analysis = analyzeLeadIntent({
      name: 'Pooja Verma',
      phone: '+919876543211',
      city: 'Bikaner',
      healthConcern: 'PCOD and periods irregular',
      hasBooking: false,
      lastMessageText: 'Registration fees 499 Rs pay karna hoga.',
    });

    expect(analysis.intent_stage).toBe('fees_hesitation');
    expect(analysis.intent_label).toContain('Fees Hesitation');
    expect(analysis.dropout_reason).toContain('499');
    expect(analysis.urgency).toBe('high');
  });

  it('identifies clinic branch opportunity when patient shares symptoms near clinic city', () => {
    const analysis = analyzeLeadIntent({
      name: 'Komal Gupta',
      phone: '+919876543212',
      city: 'Jaipur',
      healthConcern: 'Dono fallopian tube block hai',
      hasBooking: false,
      lastMessageText: 'reports dekh ke batao tubes open ho sakti hain kya',
    });

    expect(analysis.intent_stage).toBe('clinic_opportunity');
    expect(analysis.intent_label).toContain('Clinic Pitch');
    expect(analysis.urgency).toBe('high');
  });

  it('identifies ready to convert hot lead for remote patient with serious condition', () => {
    const analysis = analyzeLeadIntent({
      name: 'Anjali Devi',
      phone: '+919876543213',
      city: 'Gorakhpur',
      healthConcern: 'Conceive nahi ho raha 4 saal se',
      concernCategory: 'Infertility & Conceiving',
      hasBooking: false,
      lastMessageText: 'kya conceiving ka ilaj sambhav hai',
    });

    expect(analysis.intent_stage).toBe('ready_to_convert');
    expect(analysis.intent_label).toContain('Ready to Convert');
    expect(analysis.urgency).toBe('high');
  });

  it('classifies lead as ad_click_no_reply when they only sent Hi/Hello or ad button tap from Meta Ad without replying after greeting', () => {
    const analysis = analyzeLeadIntent({
      name: 'Sidhu',
      phone: '+919813705930',
      city: 'Rewari',
      adName: 'Conceive Karne Mein Dikkat? Wajah Samjhiye',
      adBody: 'Conceive Karne Mein Dikkat',
      concernCategory: 'Infertility & Conceiving (संतान प्राप्ति)',
      hasBooking: false,
      customerMessageCount: 1,
      customerMessagesText: 'Hi',
      lastMessageText: 'Hi',
    });

    expect(analysis.intent_stage).toBe('ad_click_no_reply');
    expect(analysis.intent_label).toContain('Ad Click — No Reply');
    expect(analysis.urgency).toBe('low');
  });

  it('classifies one-tap ad button text like Others or PCOD with zero follow-up as ad_click_no_reply', () => {
    const analysis = analyzeLeadIntent({
      name: 'Ramesh',
      phone: '+919813705931',
      adName: 'सफेद पानी से जुड़ी समस्या? सही सलाह लें',
      concernCategory: 'White Discharge (सफेद पानी)',
      hasBooking: false,
      customerMessageCount: 1,
      customerMessagesText: 'PCOD',
      lastMessageText: 'नमस्ते! Gynocci Femtech में आपका स्वागत है।',
    });

    expect(analysis.intent_stage).toBe('ad_click_no_reply');
    expect(analysis.intent_label).toContain('Ad Click — No Reply');
  });

  it('classifies leads who ask for clinic location or plan direct clinic visit as High Convert (clinic_opportunity)', () => {
    const analysis = analyzeLeadIntent({
      name: 'Meena',
      phone: '+919813705932',
      city: 'Patna',
      hasBooking: false,
      customerMessageCount: 2,
      customerMessagesText: 'Patna clinic ki location bhejo | main sidha clinic jaungi kal',
    });

    expect(analysis.intent_stage).toBe('clinic_opportunity');
    expect(analysis.intent_label).toContain('High Convert');
    expect(analysis.urgency).toBe('high');
  });

  it('classifies leads who send report images or share booking details as High Convert (ready_to_convert)', () => {
    const withReport = analyzeLeadIntent({
      name: 'Kavita',
      phone: '+919813705933',
      city: 'Surat',
      hasBooking: false,
      customerMessageCount: 1,
      customerMessagesText: '[Patient sent a report photo / image]',
      hasMediaOrReport: true,
    });
    expect(withReport.intent_stage).toBe('ready_to_convert');
    expect(withReport.urgency).toBe('high');

    const withDetails = analyzeLeadIntent({
      name: 'Pooja',
      phone: '+919813705934',
      city: 'Surat',
      hasBooking: false,
      customerMessageCount: 2,
      customerMessagesText: '28 saal umar hai | kal morning appointment book kr do',
    });
    expect(withDetails.intent_stage).toBe('ready_to_convert');
    expect(withDetails.urgency).toBe('high');
  });

  it('identifies awareness_only for general info chats without symptoms, reports, or booking intent', () => {
    const analysis = analyzeLeadIntent({
      name: 'Rajesh',
      phone: '+919876543214',
      city: 'Nagpur',
      hasBooking: false,
      customerMessageCount: 2,
      customerMessagesText: 'aapka center kya karta hai | bas jankari chahiye thi',
      lastMessageText: 'bas jankari chahiye thi',
    });

    expect(analysis.intent_stage).toBe('awareness_only');
    expect(analysis.intent_label).toContain('Awareness Only');
    expect(analysis.urgency).toBe('low');
  });
});
