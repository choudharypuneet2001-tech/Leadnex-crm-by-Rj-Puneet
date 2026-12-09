import {
  classifyHealthConcern,
  GENERAL_CONCERN_CATEGORY,
  HEALTH_CATEGORIES,
  resolveDateRange,
} from '@/lib/analytics/analytics-service';
import type { DateRangeFilter } from '@/lib/analytics/types';
import {
  extractWebsiteDoneAtIso,
  getEffectiveVisitOutcome,
  getEffectiveWebsiteStatus,
  normalizeDateStringToYMD,
} from '@/lib/bookings/booking-helpers';
import type { Booking, Contact, Tag } from '@/types';

export type MisCallDisposition =
  | 'confirmed'
  | 'callback'
  | 'not_connected'
  | 'not_interested'
  | 'called_notes'
  | 'not_called';

export type MisExportSectionKey =
  | 'summary'
  | 'daily'
  | 'employees'
  | 'locations'
  | 'diseases'
  | 'ads'
  | 'leads';

export const MIS_EXPORT_SECTION_META: {
  key: MisExportSectionKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'summary',
    label: 'Executive Summary',
    description: 'Total leads, called, bookings, website done & visits totals',
  },
  {
    key: 'daily',
    label: 'Day-by-Day Leads Report',
    description: 'Rozana date-wise leads, calls, bookings & visits',
  },
  {
    key: 'employees',
    label: 'Employee-wise Performance',
    description: 'Kis employee ne kitni leads attend/call & book ki',
  },
  {
    key: 'locations',
    label: 'Location / City-wise Leads',
    description: 'Shehar & clinic location ke hisab se leads & bookings',
  },
  {
    key: 'diseases',
    label: 'AI Chat Disease / Bimari Report',
    description: 'Patient WhatsApp chats analyze karke bimari-wise ginti',
  },
  {
    key: 'ads',
    label: 'Meta Ads Attribution',
    description: 'Kis Meta Ad se kitni leads, bookings & visits aayi',
  },
  {
    key: 'leads',
    label: 'Detailed Lead-by-Lead Sheet',
    description: 'Har patient ki complete detail row (phone, city, agent, status)',
  },
];

export interface MisConversationInput {
  id: string;
  contact_id: string;
  assigned_agent_id?: string | null;
  created_at?: string;
  last_message_text?: string | null;
  last_message_at?: string | null;
}

export interface MisNoteInput {
  id: string;
  contact_id: string;
  user_id?: string | null;
  note_text: string;
  created_at: string;
}

export interface MisProfileInput {
  id?: string | null;
  user_id?: string | null;
  full_name?: string | null;
  email?: string | null;
}

export interface MisLeadRow {
  id: string;
  date_ymd: string;
  created_at: string;
  name: string;
  phone: string;
  location: string;
  ad_name: string;
  ad_id: string | null;
  disease_category: string;
  disease_label_hi: string;
  disease_color: string;
  was_called: boolean;
  was_uncalled: boolean;
  was_attended: boolean;
  has_human_reply: boolean;
  call_status: MisCallDisposition;
  employees_attended: string[];
  has_system_booking: boolean;
  has_website_booking: boolean;
  website_booking_date_ymd: string | null;
  expected_appointment_date_ymd: string | null;
  preferred_date: string | null;
  preferred_time: string | null;
  booking_query_id: string | null;
  visit_outcome: 'converted' | 'non_converted' | 'not_visited' | 'pending_visit' | 'none';
  was_visited: boolean;
  tags: string[];
  latest_note: string;
  conversation_id: string | null;
}

export interface MisDailyRow {
  date_ymd: string;
  label: string;
  total_leads: number;
  attended_leads: number;
  called_leads: number;
  uncalled_leads: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
  converted_patients: number;
}

export interface MisEmployeeRow {
  employee_name: string;
  total_leads: number;
  leads_attended: number;
  called_leads: number;
  uncalled_leads: number;
  call_confirmed: number;
  call_callback: number;
  call_not_connected: number;
  call_not_interested: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
  converted_patients: number;
}

export interface MisLocationRow {
  location: string;
  total_leads: number;
  attended_leads: number;
  called_leads: number;
  uncalled_leads: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
}

export interface MisDiseaseRow {
  category: string;
  label_hi: string;
  color: string;
  total_leads: number;
  percentage: number;
  attended_leads: number;
  called_leads: number;
  uncalled_leads: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
}

export interface MisAdRow {
  ad_name: string;
  ad_id: string | null;
  total_leads: number;
  attended_leads: number;
  called_leads: number;
  uncalled_leads: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
  top_disease: string;
  conversion_rate: number;
}

export interface MisSummaryMetrics {
  total_leads: number;
  attended_leads: number;
  called_leads: number;
  uncalled_leads: number;
  call_confirmed: number;
  call_callback: number;
  call_not_connected: number;
  call_not_interested: number;
  system_bookings: number;
  expected_appointments: number;
  website_bookings: number;
  visited_patients: number;
  converted_patients: number;
  non_converted_patients: number;
  not_visited_patients: number;
  awaiting_visit_patients: number;
}

export interface MisReportResult {
  date_range_label: string;
  generated_at: string;
  summary: MisSummaryMetrics;
  daily_breakdown: MisDailyRow[];
  employee_performance: MisEmployeeRow[];
  location_breakdown: MisLocationRow[];
  disease_breakdown: MisDiseaseRow[];
  ad_breakdown: MisAdRow[];
  leads: MisLeadRow[];
  extra_drilldown_leads: MisLeadRow[];
}

const KNOWN_LOCATIONS = [
  'Jaipur',
  'Delhi',
  'Lucknow',
  'Amritsar',
  'Ludhiana',
  'Patna',
  'Ranchi',
  'Hisar',
  'Rewari',
  'Kolkata',
  'Chandigarh',
  'Indore',
  'Noida',
  'Gurgaon',
  'Gurugram',
  'Faridabad',
  'Ghaziabad',
  'Mumbai',
  'Pune',
  'Ahmedabad',
  'Surat',
  'Hyderabad',
  'Bangalore',
  'Bengaluru',
  'Chennai',
  'Bhopal',
  'Kanpur',
  'Agra',
  'Varanasi',
  'Meerut',
  'Jalandhar',
  'Kota',
  'Udaipur',
  'Jodhpur',
  'Ajmer',
  'Sikar',
  'Rohtak',
  'Panipat',
  'Karnal',
  'Sonipat',
  'Sirsa',
  'Bhiwadi',
  'Gaya',
  'Jamshedpur',
];

const EXTRA_INFERTILITY_KEYWORDS = [
  'baccha',
  'bacha',
  'garbh',
  'ivf',
  'iui',
  'beta hcg',
  'missed period',
  'fertility',
  'conception',
  'baby',
];

const IST_DATE_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const IST_LABEL_FMT = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

export function toIstDateKey(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return IST_DATE_FMT.format(d);
}

function formatDateLabel(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const d = new Date(`${ymd}T06:00:00Z`);
  if (Number.isNaN(d.getTime())) return ymd;
  return IST_LABEL_FMT.format(d);
}

function detectLocationFromText(text?: string | null): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  for (const city of KNOWN_LOCATIONS) {
    const regex = new RegExp(`\\b${city.toLowerCase()}\\b`, 'i');
    if (regex.test(lower)) {
      return city === 'Gurugram' ? 'Gurgaon' : city === 'Bengaluru' ? 'Bangalore' : city;
    }
  }
  return null;
}

function normalizeLocationName(raw?: string | null, fallbackText?: string | null): string {
  const clean = (raw || '').trim();
  if (clean && !['unknown', 'not specified', 'other', 'na', 'n/a', '-'].includes(clean.toLowerCase())) {
    const matched = detectLocationFromText(clean);
    if (matched) return matched;
    return clean.charAt(0).toUpperCase() + clean.slice(1);
  }
  const detected = detectLocationFromText(fallbackText);
  return detected || 'Not Specified';
}

function classifyDiseaseWithChatFallback(combinedText: string): {
  category: string;
  label_hi: string;
  color: string;
} {
  const primary = classifyHealthConcern(combinedText);
  if (primary.category !== GENERAL_CONCERN_CATEGORY.category) {
    return primary;
  }
  const lower = combinedText.toLowerCase();
  if (EXTRA_INFERTILITY_KEYWORDS.some((kw) => lower.includes(kw))) {
    const infertilityCat = HEALTH_CATEGORIES.find(
      (c) => c.category === 'Infertility & Conceiving',
    );
    if (infertilityCat) {
      return {
        category: infertilityCat.category,
        label_hi: infertilityCat.label_hi,
        color: infertilityCat.color,
      };
    }
  }
  return primary;
}

function buildEmployeeCanonicalizer(profiles: MisProfileInput[]) {
  const fullNames: string[] = [];
  const nameByProfileId = new Map<string, string>();

  for (const p of profiles) {
    const name = p.full_name?.trim();
    if (!name) continue;
    fullNames.push(name);
    if (p.id) nameByProfileId.set(p.id, name);
    if (p.user_id) nameByProfileId.set(p.user_id, name);
  }

  const canonicalize = (rawName: string): string => {
    const clean = rawName.trim().replace(/\s+/g, ' ');
    if (!clean) return 'Unknown Agent';
    const lower = clean.toLowerCase();

    // Exact match ignoring case/punctuation
    const exact = fullNames.find((fn) => fn.toLowerCase() === lower);
    if (exact) return exact;

    // Prefix / first-name match (e.g. "Meenal" -> "Meenal Verma", "Puneet" -> "Puneet Choudhary")
    const prefixMatches = fullNames.filter((fn) =>
      fn.toLowerCase().startsWith(`${lower} `),
    );
    if (prefixMatches.length === 1) return prefixMatches[0];

    // Normalized alpha match (handles "Dr.Akash" vs "Aakash Yogi")
    const alpha = lower.replace(/[^a-z]/g, '');
    if (alpha.includes('akash')) {
      const aakash = fullNames.find((fn) =>
        fn.toLowerCase().replace(/[^a-z]/g, '').includes('akash'),
      );
      if (aakash) return aakash;
    }

    return clean;
  };

  return { canonicalize, nameByProfileId };
}

const SYSTEM_AUTO_ONLY_TAGS = new Set(['booking pending', 'booking done']);

function classifyCallStatusFromTagsAndNotes(
  tagNames: string[],
  notesCount: number,
  bookingNotes?: string | null,
): MisCallDisposition {
  const meaningfulTags = tagNames.filter(
    (t) => !SYSTEM_AUTO_ONLY_TAGS.has(t.trim().toLowerCase()),
  );
  const lowerTags = meaningfulTags.map((t) => t.trim().toLowerCase());

  if (
    lowerTags.some(
      (t) =>
        t === 'call confirmed' ||
        t === 'booking confirmed on call' ||
        t === 'call connect confirmed later',
    )
  ) {
    return 'confirmed';
  }
  if (
    lowerTags.some(
      (t) =>
        t === 'callback requested' ||
        t === 'follow up call' ||
        t === 'rescheduled' ||
        t.startsWith('follow-up:') ||
        t.startsWith('next call:'),
    )
  ) {
    return 'callback';
  }
  if (
    lowerTags.some(
      (t) =>
        t === 'not interested' ||
        t === 'booking rejected on call' ||
        t.includes('not interested / cancelled') ||
        t.includes('dont call'),
    )
  ) {
    return 'not_interested';
  }
  if (lowerTags.some((t) => t === 'not connected' || t === 'call not connected')) {
    return 'not_connected';
  }
  if (lowerTags.length > 0) {
    return 'called_notes';
  }
  if (notesCount > 0 || (bookingNotes && bookingNotes.includes('👤'))) {
    return 'called_notes';
  }
  return 'not_called';
}

export interface MisHumanReplyInput {
  hasReply: boolean;
  senderIds: string[];
}

export function buildMisReport(args: {
  contacts: Contact[];
  bookings: Booking[];
  conversations: MisConversationInput[];
  tags: Tag[];
  contactTags: { contact_id: string; tag_id: string; created_at?: string | null }[];
  notes: MisNoteInput[];
  profiles: MisProfileInput[];
  customerChatByConvId?: Record<string, string>;
  humanRepliesByConvId?: Record<string, MisHumanReplyInput>;
  filter: DateRangeFilter;
}): MisReportResult {
  const {
    contacts,
    bookings,
    conversations,
    tags,
    contactTags,
    notes,
    profiles,
    customerChatByConvId = {},
    humanRepliesByConvId = {},
    filter,
  } = args;

  const { from, to, label: date_range_label } = resolveDateRange(filter);
  const { canonicalize, nameByProfileId } = buildEmployeeCanonicalizer(profiles);

  const fromYmd = from ? toIstDateKey(from.toISOString()) : null;
  const toYmd = to ? toIstDateKey(to.toISOString()) : null;
  const isYmdInRange = (ymd: string | null): boolean => {
    if (!ymd) return false;
    if (fromYmd && ymd < fromYmd) return false;
    if (toYmd && ymd > toYmd) return false;
    return true;
  };

  // Build O(1) lookup maps
  const convByContactId = new Map<string, MisConversationInput>();
  for (const conv of conversations) {
    if (conv.contact_id && !convByContactId.has(conv.contact_id)) {
      convByContactId.set(conv.contact_id, conv);
    }
  }

  const tagById = new Map<string, Tag>();
  for (const t of tags) tagById.set(t.id, t);

  const tagNamesByContactId = new Map<string, string[]>();
  const websiteTagDateByContactId = new Map<string, string>();
  for (const ct of contactTags) {
    const tagObj = tagById.get(ct.tag_id);
    if (!tagObj) continue;
    const arr = tagNamesByContactId.get(ct.contact_id) ?? [];
    arr.push(tagObj.name);
    tagNamesByContactId.set(ct.contact_id, arr);
    if (
      tagObj.name.trim().toLowerCase() === 'booking done on website' &&
      ct.created_at
    ) {
      websiteTagDateByContactId.set(ct.contact_id, toIstDateKey(ct.created_at));
    }
  }

  const notesByContactId = new Map<string, MisNoteInput[]>();
  for (const n of notes) {
    const arr = notesByContactId.get(n.contact_id) ?? [];
    arr.push(n);
    notesByContactId.set(n.contact_id, arr);
  }

  const bookingByContactId = new Map<string, Booking>();
  const bookingByLast10 = new Map<string, Booking>();
  for (const b of bookings) {
    if (b.status === 'cancelled') continue;
    if (b.contact_id && !bookingByContactId.has(b.contact_id)) {
      bookingByContactId.set(b.contact_id, b);
    }
    const last10 = (b.phone || '').replace(/\D/g, '').slice(-10);
    if (last10.length >= 6 && !bookingByLast10.has(last10)) {
      bookingByLast10.set(last10, b);
    }
  }

  const isWithinRange = (dateStr: string) => {
    const d = new Date(dateStr);
    if (from && d < from) return false;
    if (to && d > to) return false;
    return true;
  };

  const allLeadsMap = new Map<string, MisLeadRow>();
  const allByLast10 = new Map<string, MisLeadRow>();
  const scopedLeadsMap = new Map<string, MisLeadRow>();
  const scopedByLast10 = new Map<string, MisLeadRow>();

  const buildRowForLead = (
    leadKey: string,
    contact: Contact | null,
    booking: Booking | undefined,
    createdAt: string,
  ): MisLeadRow => {
    const conv = contact ? convByContactId.get(contact.id) : undefined;
    const contactId = contact?.id || booking?.contact_id || '';
    const cTagNames = contactId ? tagNamesByContactId.get(contactId) ?? [] : [];
    const cNotes = contactId ? notesByContactId.get(contactId) ?? [] : [];
    const convId = conv?.id || booking?.conversation_id || null;
    const humanReplyInfo = convId ? humanRepliesByConvId[convId] : undefined;
    const hasHumanReply = Boolean(humanReplyInfo?.hasReply);

    // Employee attribution (Call By tag + notes user_id/prefix + human agent replies + assigned_agent_id)
    const employeesSet = new Set<string>();
    for (const tName of cTagNames) {
      const m = tName.match(/^call\s+by\s+(.+)$/i);
      if (m?.[1]) employeesSet.add(canonicalize(m[1]));
    }
    for (const n of cNotes) {
      if (n.user_id && nameByProfileId.has(n.user_id)) {
        employeesSet.add(nameByProfileId.get(n.user_id)!);
      }
      const noteAuthor = n.note_text.match(/^👤\s*([^(:]+?)(?:\s*\([^)]*\))?\s*:/);
      if (noteAuthor?.[1]) {
        employeesSet.add(canonicalize(noteAuthor[1]));
      }
    }
    if (booking?.notes) {
      const bookingAuthor = booking.notes.match(/👤\s*([^(:]+?)(?:\s*\([^)]*\))?\s*:/);
      if (bookingAuthor?.[1]) {
        employeesSet.add(canonicalize(bookingAuthor[1]));
      }
    }
    if (humanReplyInfo?.senderIds?.length) {
      for (const sid of humanReplyInfo.senderIds) {
        if (sid && nameByProfileId.has(sid)) {
          employeesSet.add(nameByProfileId.get(sid)!);
        }
      }
    }
    if (conv?.assigned_agent_id && nameByProfileId.has(conv.assigned_agent_id)) {
      employeesSet.add(nameByProfileId.get(conv.assigned_agent_id)!);
    }
    if (hasHumanReply && employeesSet.size === 0) {
      employeesSet.add('Inbox Staff (Human Reply)');
    }

    const chatText = convId ? customerChatByConvId[convId] || '' : '';
    const combinedConcernText = [
      booking?.health_concern,
      booking?.notes,
      contact?.ad_body,
      contact?.ad_name,
      conv?.last_message_text,
      chatText,
    ]
      .filter(Boolean)
      .join(' ');
    const disease = classifyDiseaseWithChatFallback(combinedConcernText);

    const callStatus = classifyCallStatusFromTagsAndNotes(
      cTagNames,
      cNotes.length,
      booking?.notes,
    );
    const wasCalled = callStatus !== 'not_called';
    const wasUncalled = !wasCalled;
    const wasAttended = wasCalled || hasHumanReply;

    const hasSystemBooking = Boolean(booking && booking.status !== 'cancelled');
    const isBookingWebsiteDone = booking ? getEffectiveWebsiteStatus(booking) === 'done' : false;
    const hasWebsiteTag = cTagNames.some((t) => t.toLowerCase() === 'booking done on website');
    const hasWebsiteBooking = isBookingWebsiteDone || hasWebsiteTag;

    const leadDateYmd = toIstDateKey(createdAt);
    let websiteBookingDateYmd: string | null = null;
    if (hasWebsiteBooking) {
      if (booking && isBookingWebsiteDone) {
        const iso = extractWebsiteDoneAtIso(booking);
        websiteBookingDateYmd = iso ? toIstDateKey(iso) : leadDateYmd;
      } else if (contactId && websiteTagDateByContactId.has(contactId)) {
        websiteBookingDateYmd = websiteTagDateByContactId.get(contactId)!;
      } else {
        websiteBookingDateYmd = leadDateYmd;
      }
    }

    const expectedAppointmentDateYmd =
      booking &&
      booking.status !== 'cancelled' &&
      hasWebsiteBooking &&
      booking.preferred_date
        ? normalizeDateStringToYMD(booking.preferred_date)
        : null;

    let visitOutcome: MisLeadRow['visit_outcome'] = booking
      ? getEffectiveVisitOutcome(booking)
      : 'none';
    if (
      visitOutcome === 'none' ||
      visitOutcome === 'pending_visit'
    ) {
      if (cTagNames.some((t) => t.toLowerCase().startsWith('converted'))) {
        visitOutcome = 'converted';
      } else if (cTagNames.some((t) => t.toLowerCase().startsWith('non converted'))) {
        visitOutcome = 'non_converted';
      } else if (
        cTagNames.some(
          (t) =>
            t.toLowerCase().startsWith('not visited') ||
            t.toLowerCase().startsWith('non visited'),
        )
      ) {
        visitOutcome = 'not_visited';
      }
    }
    const wasVisited = visitOutcome === 'converted' || visitOutcome === 'non_converted';

    const location = normalizeLocationName(
      contact?.city || booking?.clinic_location || booking?.city,
      `${contact?.ad_name || ''} ${chatText}`,
    );

    const rawAdName = (contact?.ad_name || booking?.ad_name || '').trim();
    const adId = contact?.ad_id || booking?.ad_id || null;
    const adName = rawAdName || (adId ? `Meta Ad #${adId}` : 'Direct / Organic WhatsApp');

    return {
      id: leadKey,
      date_ymd: leadDateYmd,
      created_at: createdAt,
      name: (contact?.name || booking?.patient_name || 'Unknown Lead').trim(),
      phone: contact?.phone || booking?.phone || '',
      location,
      ad_name: adName,
      ad_id: adId,
      disease_category: disease.category,
      disease_label_hi: disease.label_hi,
      disease_color: disease.color,
      was_called: wasCalled,
      was_uncalled: wasUncalled,
      was_attended: wasAttended,
      has_human_reply: hasHumanReply,
      call_status: callStatus,
      employees_attended: Array.from(employeesSet),
      has_system_booking: hasSystemBooking,
      has_website_booking: hasWebsiteBooking,
      website_booking_date_ymd: websiteBookingDateYmd,
      expected_appointment_date_ymd: expectedAppointmentDateYmd,
      preferred_date: booking?.preferred_date || null,
      preferred_time: booking?.preferred_time || null,
      booking_query_id: booking?.booking_query_id || null,
      visit_outcome: visitOutcome,
      was_visited: wasVisited,
      tags: cTagNames,
      latest_note: cNotes[0]?.note_text || booking?.notes || '',
      conversation_id: convId,
    };
  };

  for (const c of contacts) {
    const conv = convByContactId.get(c.id);
    const firstMsgAt =
      conv?.created_at && c.created_at
        ? new Date(conv.created_at) < new Date(c.created_at)
          ? conv.created_at
          : c.created_at
        : conv?.created_at || c.created_at;

    const last10 = (c.phone || '').replace(/\D/g, '').slice(-10);
    const booking =
      bookingByContactId.get(c.id) ||
      (last10.length >= 6 ? bookingByLast10.get(last10) : undefined);
    const row = buildRowForLead(c.id, c, booking, firstMsgAt);
    allLeadsMap.set(c.id, row);
    if (last10.length >= 6) allByLast10.set(last10, row);

    if (isWithinRange(firstMsgAt)) {
      scopedLeadsMap.set(c.id, row);
      if (last10.length >= 6) scopedByLast10.set(last10, row);
    }
  }

  // Include standalone bookings whose contacts don't exist
  for (const b of bookings) {
    if (b.status === 'cancelled') continue;
    if (b.contact_id && allLeadsMap.has(b.contact_id)) continue;
    const last10 = (b.phone || '').replace(/\D/g, '').slice(-10);
    if (last10.length >= 6 && allByLast10.has(last10)) continue;

    const key = b.contact_id || b.id;
    const row = buildRowForLead(key, null, b, b.created_at);
    allLeadsMap.set(key, row);

    if (isWithinRange(b.created_at)) {
      scopedLeadsMap.set(key, row);
    }
  }

  const leads = Array.from(scopedLeadsMap.values()).sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );
  const allLeads = Array.from(allLeadsMap.values());

  // Aggregate summary & all breakdowns
  const summary: MisSummaryMetrics = {
    total_leads: leads.length,
    attended_leads: 0,
    called_leads: 0,
    uncalled_leads: 0,
    call_confirmed: 0,
    call_callback: 0,
    call_not_connected: 0,
    call_not_interested: 0,
    system_bookings: 0,
    expected_appointments: 0,
    website_bookings: 0,
    visited_patients: 0,
    converted_patients: 0,
    non_converted_patients: 0,
    not_visited_patients: 0,
    awaiting_visit_patients: 0,
  };

  const dailyMap = new Map<string, MisDailyRow>();
  const empMap = new Map<string, MisEmployeeRow>();
  const locMap = new Map<string, MisLocationRow>();
  const diseaseMap = new Map<
    string,
    {
      category: string;
      label_hi: string;
      color: string;
      total_leads: number;
      attended_leads: number;
      called_leads: number;
      uncalled_leads: number;
      system_bookings: number;
      expected_appointments: number;
      website_bookings: number;
      visited_patients: number;
    }
  >();
  const adMap = new Map<
    string,
    {
      ad_name: string;
      ad_id: string | null;
      total_leads: number;
      attended_leads: number;
      called_leads: number;
      uncalled_leads: number;
      system_bookings: number;
      expected_appointments: number;
      website_bookings: number;
      visited_patients: number;
      diseaseCounts: Record<string, number>;
    }
  >();

  const ensureDaily = (dateYmd: string): MisDailyRow => {
    if (!dailyMap.has(dateYmd)) {
      dailyMap.set(dateYmd, {
        date_ymd: dateYmd,
        label: formatDateLabel(dateYmd),
        total_leads: 0,
        attended_leads: 0,
        called_leads: 0,
        uncalled_leads: 0,
        system_bookings: 0,
        expected_appointments: 0,
        website_bookings: 0,
        visited_patients: 0,
        converted_patients: 0,
      });
    }
    return dailyMap.get(dateYmd)!;
  };

  const ensureEmp = (name: string): MisEmployeeRow => {
    if (!empMap.has(name)) {
      empMap.set(name, {
        employee_name: name,
        total_leads: 0,
        leads_attended: 0,
        called_leads: 0,
        uncalled_leads: 0,
        call_confirmed: 0,
        call_callback: 0,
        call_not_connected: 0,
        call_not_interested: 0,
        system_bookings: 0,
        expected_appointments: 0,
        website_bookings: 0,
        visited_patients: 0,
        converted_patients: 0,
      });
    }
    return empMap.get(name)!;
  };

  const ensureLoc = (location: string): MisLocationRow => {
    if (!locMap.has(location)) {
      locMap.set(location, {
        location,
        total_leads: 0,
        attended_leads: 0,
        called_leads: 0,
        uncalled_leads: 0,
        system_bookings: 0,
        expected_appointments: 0,
        website_bookings: 0,
        visited_patients: 0,
      });
    }
    return locMap.get(location)!;
  };

  const ensureDisease = (category: string, labelHi: string, color: string) => {
    if (!diseaseMap.has(category)) {
      diseaseMap.set(category, {
        category,
        label_hi: labelHi,
        color,
        total_leads: 0,
        attended_leads: 0,
        called_leads: 0,
        uncalled_leads: 0,
        system_bookings: 0,
        expected_appointments: 0,
        website_bookings: 0,
        visited_patients: 0,
      });
    }
    return diseaseMap.get(category)!;
  };

  const ensureAd = (adName: string, adId: string | null) => {
    if (!adMap.has(adName)) {
      adMap.set(adName, {
        ad_name: adName,
        ad_id: adId,
        total_leads: 0,
        attended_leads: 0,
        called_leads: 0,
        uncalled_leads: 0,
        system_bookings: 0,
        expected_appointments: 0,
        website_bookings: 0,
        visited_patients: 0,
        diseaseCounts: {},
      });
    }
    return adMap.get(adName)!;
  };

  // Pass 1: Leads that arrived in the selected date range
  for (const lead of leads) {
    if (lead.was_attended) summary.attended_leads++;
    if (lead.was_called) summary.called_leads++;
    else summary.uncalled_leads++;

    if (lead.call_status === 'confirmed') summary.call_confirmed++;
    else if (lead.call_status === 'callback') summary.call_callback++;
    else if (lead.call_status === 'not_connected') summary.call_not_connected++;
    else if (lead.call_status === 'not_interested') summary.call_not_interested++;

    if (lead.has_system_booking) summary.system_bookings++;
    if (lead.was_visited) summary.visited_patients++;
    if (lead.visit_outcome === 'converted') summary.converted_patients++;
    else if (lead.visit_outcome === 'non_converted') summary.non_converted_patients++;
    else if (lead.visit_outcome === 'not_visited') summary.not_visited_patients++;
    else if (lead.has_system_booking) summary.awaiting_visit_patients++;

    // Daily (by first ad message date)
    const dayRow = ensureDaily(lead.date_ymd);
    dayRow.total_leads++;
    if (lead.was_attended) dayRow.attended_leads++;
    if (lead.was_called) dayRow.called_leads++;
    else dayRow.uncalled_leads++;
    if (lead.has_system_booking) dayRow.system_bookings++;
    if (lead.was_visited) dayRow.visited_patients++;
    if (lead.visit_outcome === 'converted') dayRow.converted_patients++;

    // Employees
    const empTargets =
      lead.employees_attended.length > 0
        ? lead.employees_attended
        : ['Unassigned / Not Attended Yet'];
    for (const empName of empTargets) {
      const emp = ensureEmp(empName);
      emp.total_leads++;
      if (lead.was_attended && empName !== 'Unassigned / Not Attended Yet') {
        emp.leads_attended++;
      }
      if (lead.was_called) emp.called_leads++;
      else emp.uncalled_leads++;
      if (lead.call_status === 'confirmed') emp.call_confirmed++;
      else if (lead.call_status === 'callback') emp.call_callback++;
      else if (lead.call_status === 'not_connected') emp.call_not_connected++;
      else if (lead.call_status === 'not_interested') emp.call_not_interested++;
      if (lead.has_system_booking) emp.system_bookings++;
      if (lead.was_visited) emp.visited_patients++;
      if (lead.visit_outcome === 'converted') emp.converted_patients++;
    }

    // Location
    const loc = ensureLoc(lead.location);
    loc.total_leads++;
    if (lead.was_attended) loc.attended_leads++;
    if (lead.was_called) loc.called_leads++;
    else loc.uncalled_leads++;
    if (lead.has_system_booking) loc.system_bookings++;
    if (lead.was_visited) loc.visited_patients++;

    // Disease
    const dis = ensureDisease(
      lead.disease_category,
      lead.disease_label_hi,
      lead.disease_color,
    );
    dis.total_leads++;
    if (lead.was_attended) dis.attended_leads++;
    if (lead.was_called) dis.called_leads++;
    else dis.uncalled_leads++;
    if (lead.has_system_booking) dis.system_bookings++;
    if (lead.was_visited) dis.visited_patients++;

    // Ad
    const ad = ensureAd(lead.ad_name, lead.ad_id);
    ad.total_leads++;
    if (lead.was_attended) ad.attended_leads++;
    if (lead.was_called) ad.called_leads++;
    else ad.uncalled_leads++;
    if (lead.has_system_booking) ad.system_bookings++;
    if (lead.was_visited) ad.visited_patients++;
    ad.diseaseCounts[lead.disease_category] =
      (ad.diseaseCounts[lead.disease_category] || 0) + 1;
  }

  // Pass 2: Event-date attributed metrics (Website Done activation date & Expected Appointments preferred_date)
  const extraDrilldownMap = new Map<string, MisLeadRow>();
  for (const lead of allLeads) {
    const webInFilter =
      lead.has_website_booking && isYmdInRange(lead.website_booking_date_ymd);
    const apptInFilter = isYmdInRange(lead.expected_appointment_date_ymd);

    if (!webInFilter && !apptInFilter) continue;

    if (!scopedLeadsMap.has(lead.id)) {
      extraDrilldownMap.set(lead.id, lead);
    }

    const empTargets =
      lead.employees_attended.length > 0
        ? lead.employees_attended
        : ['Unassigned / Not Attended Yet'];

    if (webInFilter && lead.website_booking_date_ymd) {
      summary.website_bookings++;
      ensureDaily(lead.website_booking_date_ymd).website_bookings++;
      for (const empName of empTargets) {
        ensureEmp(empName).website_bookings++;
      }
      ensureLoc(lead.location).website_bookings++;
      ensureDisease(
        lead.disease_category,
        lead.disease_label_hi,
        lead.disease_color,
      ).website_bookings++;
      ensureAd(lead.ad_name, lead.ad_id).website_bookings++;
    }

    if (apptInFilter && lead.expected_appointment_date_ymd) {
      summary.expected_appointments++;
      ensureDaily(lead.expected_appointment_date_ymd).expected_appointments++;
      for (const empName of empTargets) {
        ensureEmp(empName).expected_appointments++;
      }
      ensureLoc(lead.location).expected_appointments++;
      ensureDisease(
        lead.disease_category,
        lead.disease_label_hi,
        lead.disease_color,
      ).expected_appointments++;
      ensureAd(lead.ad_name, lead.ad_id).expected_appointments++;
    }
  }

  const daily_breakdown = Array.from(dailyMap.values()).sort((a, b) =>
    b.date_ymd.localeCompare(a.date_ymd),
  );

  const employee_performance = Array.from(empMap.values()).sort((a, b) => {
    if (a.employee_name === 'Unassigned / Not Attended Yet') return 1;
    if (b.employee_name === 'Unassigned / Not Attended Yet') return -1;
    if (a.employee_name === 'Inbox Staff (Human Reply)') return 1;
    if (b.employee_name === 'Inbox Staff (Human Reply)') return -1;
    return b.leads_attended - a.leads_attended || b.total_leads - a.total_leads;
  });

  const location_breakdown = Array.from(locMap.values()).sort((a, b) => {
    if (a.location === 'Not Specified') return 1;
    if (b.location === 'Not Specified') return -1;
    return b.total_leads - a.total_leads;
  });

  const totalForPct = leads.length || 1;
  const disease_breakdown: MisDiseaseRow[] = Array.from(diseaseMap.values())
    .map((d) => ({
      ...d,
      percentage: Math.round((d.total_leads / totalForPct) * 1000) / 10,
    }))
    .sort((a, b) => b.total_leads - a.total_leads);

  const ad_breakdown: MisAdRow[] = Array.from(adMap.values())
    .map((a) => {
      let topDisease = GENERAL_CONCERN_CATEGORY.category;
      let maxCount = 0;
      for (const [k, count] of Object.entries(a.diseaseCounts)) {
        if (count > maxCount) {
          maxCount = count;
          topDisease = k;
        }
      }
      return {
        ad_name: a.ad_name,
        ad_id: a.ad_id,
        total_leads: a.total_leads,
        attended_leads: a.attended_leads,
        called_leads: a.called_leads,
        uncalled_leads: a.uncalled_leads,
        system_bookings: a.system_bookings,
        expected_appointments: a.expected_appointments,
        website_bookings: a.website_bookings,
        visited_patients: a.visited_patients,
        top_disease: topDisease,
        conversion_rate:
          a.total_leads > 0
            ? Math.round((a.system_bookings / a.total_leads) * 1000) / 10
            : 0,
      };
    })
    .sort((a, b) => b.total_leads - a.total_leads);

  return {
    date_range_label,
    generated_at: new Date().toISOString(),
    summary,
    daily_breakdown,
    employee_performance,
    location_breakdown,
    disease_breakdown,
    ad_breakdown,
    leads,
    extra_drilldown_leads: Array.from(extraDrilldownMap.values()),
  };
}

function csvCell(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  return `"${s.replace(/"/g, '""')}"`;
}

function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(',');
}

/**
 * Generates an Excel-ready UTF-8 BOM CSV containing ONLY the user-selected sections.
 */
export function buildMisExportCsv(
  report: MisReportResult,
  selectedSections: MisExportSectionKey[],
): string {
  const lines: string[] = [];
  const has = (k: MisExportSectionKey) => selectedSections.includes(k);

  lines.push(csvRow(['Gynocci Femtech Ltd - MIS & Performance Report']));
  lines.push(csvRow(['Date Range', report.date_range_label, 'Generated At', report.generated_at]));
  lines.push('');

  if (has('summary')) {
    const s = report.summary;
    lines.push(csvRow(['=== EXECUTIVE SUMMARY ===']));
    lines.push(csvRow(['Metric', 'Count']));
    lines.push(csvRow(['Total Leads', s.total_leads]));
    lines.push(csvRow(['Attended Leads (Tag / Note / Human Reply)', s.attended_leads]));
    lines.push(csvRow(['Called Leads (Tag or Note)', s.called_leads]));
    lines.push(csvRow(['Uncalled / Pending Leads', s.uncalled_leads]));
    lines.push(csvRow(['Calls Confirmed', s.call_confirmed]));
    lines.push(csvRow(['Callback / Follow-up', s.call_callback]));
    lines.push(csvRow(['Not Connected', s.call_not_connected]));
    lines.push(csvRow(['Not Interested / Cancelled', s.call_not_interested]));
    lines.push(csvRow(['System Bookings', s.system_bookings]));
    lines.push(csvRow(['Expected Appointments (Scheduled)', s.expected_appointments]));
    lines.push(csvRow(['Website Bookings Done (By Activation Date)', s.website_bookings]));
    lines.push(csvRow(['Patients Visited (Converted + Non-Converted)', s.visited_patients]));
    lines.push(csvRow(['Converted Patients', s.converted_patients]));
    lines.push(csvRow(['Non-Converted (Visited)', s.non_converted_patients]));
    lines.push(csvRow(['Not Visited', s.not_visited_patients]));
    lines.push(csvRow(['Awaiting Visit', s.awaiting_visit_patients]));
    lines.push('');
  }

  if (has('daily')) {
    lines.push(csvRow(['=== DAY-BY-DAY LEADS REPORT ===']));
    lines.push(
      csvRow([
        'Date',
        'Total Leads',
        'Attended Leads',
        'Called Leads',
        'Uncalled Leads',
        'System Bookings',
        'Expected Appointments',
        'Website Bookings',
        'Patients Visited',
        'Converted',
      ]),
    );
    for (const d of report.daily_breakdown) {
      lines.push(
        csvRow([
          d.label,
          d.total_leads,
          d.attended_leads,
          d.called_leads,
          d.uncalled_leads,
          d.system_bookings,
          d.expected_appointments,
          d.website_bookings,
          d.visited_patients,
          d.converted_patients,
        ]),
      );
    }
    lines.push('');
  }

  if (has('employees')) {
    lines.push(csvRow(['=== EMPLOYEE-WISE PERFORMANCE ===']));
    lines.push(
      csvRow([
        'Employee Name',
        'Total Leads',
        'Leads Attended',
        'Called Leads',
        'Uncalled Leads',
        'Call Confirmed',
        'Callback / Follow-up',
        'Not Connected',
        'Not Interested',
        'System Bookings',
        'Expected Appointments',
        'Website Bookings',
        'Patients Visited',
        'Converted',
      ]),
    );
    for (const e of report.employee_performance) {
      lines.push(
        csvRow([
          e.employee_name,
          e.total_leads,
          e.leads_attended,
          e.called_leads,
          e.uncalled_leads,
          e.call_confirmed,
          e.call_callback,
          e.call_not_connected,
          e.call_not_interested,
          e.system_bookings,
          e.expected_appointments,
          e.website_bookings,
          e.visited_patients,
          e.converted_patients,
        ]),
      );
    }
    lines.push('');
  }

  if (has('locations')) {
    lines.push(csvRow(['=== LOCATION / CITY-WISE LEADS ===']));
    lines.push(
      csvRow([
        'Location / City',
        'Total Leads',
        'Attended Leads',
        'Called Leads',
        'Uncalled Leads',
        'System Bookings',
        'Expected Appointments',
        'Website Bookings',
        'Patients Visited',
      ]),
    );
    for (const l of report.location_breakdown) {
      lines.push(
        csvRow([
          l.location,
          l.total_leads,
          l.attended_leads,
          l.called_leads,
          l.uncalled_leads,
          l.system_bookings,
          l.expected_appointments,
          l.website_bookings,
          l.visited_patients,
        ]),
      );
    }
    lines.push('');
  }

  if (has('diseases')) {
    lines.push(csvRow(['=== AI CHAT DISEASE / HEALTH CONCERN BREAKDOWN ===']));
    lines.push(
      csvRow([
        'Disease Category',
        'Hindi Label',
        'Total Leads',
        'Share %',
        'Attended Leads',
        'Called Leads',
        'Uncalled Leads',
        'System Bookings',
        'Expected Appointments',
        'Website Bookings',
        'Patients Visited',
      ]),
    );
    for (const d of report.disease_breakdown) {
      lines.push(
        csvRow([
          d.category,
          d.label_hi,
          d.total_leads,
          `${d.percentage}%`,
          d.attended_leads,
          d.called_leads,
          d.uncalled_leads,
          d.system_bookings,
          d.expected_appointments,
          d.website_bookings,
          d.visited_patients,
        ]),
      );
    }
    lines.push('');
  }

  if (has('ads')) {
    lines.push(csvRow(['=== META ADS ATTRIBUTION ===']));
    lines.push(
      csvRow([
        'Ad Name',
        'Ad ID',
        'Total Leads',
        'Attended Leads',
        'Called Leads',
        'Uncalled Leads',
        'System Bookings',
        'Expected Appointments',
        'Website Bookings',
        'Patients Visited',
        'Top Disease',
        'Booking Conv %',
      ]),
    );
    for (const a of report.ad_breakdown) {
      lines.push(
        csvRow([
          a.ad_name,
          a.ad_id || '',
          a.total_leads,
          a.attended_leads,
          a.called_leads,
          a.uncalled_leads,
          a.system_bookings,
          a.expected_appointments,
          a.website_bookings,
          a.visited_patients,
          a.top_disease,
          `${a.conversion_rate}%`,
        ]),
      );
    }
    lines.push('');
  }

  if (has('leads')) {
    lines.push(csvRow(['=== DETAILED LEAD-BY-LEAD SHEET ===']));
    lines.push(
      csvRow([
        'Date (IST)',
        'Patient Name',
        'Phone',
        'Location',
        'Meta Ad Campaign',
        'Disease (AI Chat)',
        'Attended By (Employee)',
        'Attended',
        'Call Status',
        'System Booking',
        'Expected Appointment Date',
        'Website Booking',
        'Website Done Date',
        'Visit Outcome',
        'Tags',
        'Latest Note',
      ]),
    );
    for (const l of report.leads) {
      lines.push(
        csvRow([
          l.date_ymd,
          l.name,
          l.phone,
          l.location,
          l.ad_name,
          l.disease_category,
          l.employees_attended.join('; ') || 'Unassigned',
          l.was_attended ? 'Yes' : 'No',
          l.call_status,
          l.has_system_booking ? 'Yes' : 'No',
          l.expected_appointment_date_ymd || '',
          l.has_website_booking ? 'Done' : 'Pending',
          l.website_booking_date_ymd || '',
          l.visit_outcome,
          l.tags.join('; '),
          l.latest_note.replace(/\r?\n/g, ' '),
        ]),
      );
    }
    lines.push('');
  }

  return `\uFEFF${lines.join('\n')}`;
}
