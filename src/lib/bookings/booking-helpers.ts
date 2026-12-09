import type { Booking, PatientVisitOutcome } from '@/types';

export const HINDI_MONTH_MAP: Record<string, string> = {
  जनवरी: '01',
  फ़रवरी: '02',
  फरवरी: '02',
  मार्च: '03',
  अप्रैल: '04',
  मई: '05',
  जून: '06',
  जुलाई: '07',
  अगस्त: '08',
  सितंबर: '09',
  सितम्बर: '09',
  अक्टूबर: '10',
  अक्तूबर: '10',
  नवंबर: '11',
  नवम्बर: '11',
  दिसंबर: '12',
  दिसम्बर: '12',
};

export const ENGLISH_MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function convertHindiDigitsToEnglish(str: string): string {
  if (!str) return '';
  const hindiDigits = ['०', '१', '२', '३', '४', '५', '६', '७', '८', '९'];
  return str.replace(/[०-९]/g, (char) => String(hindiDigits.indexOf(char)));
}

/**
 * Normalizes user-entered date strings into YYYY-MM-DD for accurate comparison and grouping.
 * Handles ISO (2026-11-27), DMY (27/11/2026), English text dates (27 November 2026, 27 Nov 2026),
 * Hindi dates (15 नवंबर 2026, 16 नवम्बर), and relative terms (aaj, kal, parso).
 */
export function normalizeDateStringToYMD(dateStr?: string | null): string | null {
  if (!dateStr || !dateStr.trim()) return null;
  const s = convertHindiDigitsToEnglish(dateStr.trim());
  if (!s) return null;

  // 1. Try ISO YYYY-MM-DD
  const isoMatch = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // 2. Try Hindi Month names e.g. "15 नवंबर 2026", "16 नवम्बर", "17 नवंबर"
  for (const [hindiMonth, mNum] of Object.entries(HINDI_MONTH_MAP)) {
    if (s.includes(hindiMonth)) {
      const dayMatch = s.match(/(\d{1,2})/);
      const yearMatch = s.match(/(\d{4})/);
      const d = dayMatch ? dayMatch[1].padStart(2, '0') : '01';
      const y = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
      return `${y}-${mNum}-${d}`;
    }
  }

  // 3. Try DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmyMatch) {
    const d = dmyMatch[1].padStart(2, '0');
    const m = dmyMatch[2].padStart(2, '0');
    const y = dmyMatch[3];
    return `${y}-${m}-${d}`;
  }

  // 4. Try English month text "27 November 2026" or "27 Nov 2026"
  const textMatch = s.match(/(\d{1,2})\s+([a-zA-Z]+)(?:\s+(\d{4}))?/i);
  if (textMatch) {
    const d = textMatch[1].padStart(2, '0');
    const monthStr = textMatch[2].toLowerCase().slice(0, 3);
    const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const monthIdx = months.indexOf(monthStr);
    if (monthIdx !== -1) {
      const m = String(monthIdx + 1).padStart(2, '0');
      const y = textMatch[3] || String(new Date().getFullYear());
      return `${y}-${m}-${d}`;
    }
  }

  // 5. Relative conversational terms (aaj, kal, parso)
  const lower = s.toLowerCase();
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  if (lower === 'aaj' || lower === 'today' || s === 'आज') {
    return formatYmd(now);
  }
  if (lower === 'kal' || lower === 'tomorrow' || s === 'कल') {
    const tom = new Date(now.getTime() + 86400000);
    return formatYmd(tom);
  }
  if (lower === 'parso' || lower === 'parson' || s === 'परसों') {
    const parso = new Date(now.getTime() + 86400000 * 2);
    return formatYmd(parso);
  }

  // 6. Try parsing with standard Date
  try {
    const cleanDateOnly = s.replace(/\s*-\s*(Aaj|Kal|Parso).*$/i, '').trim();
    const parsed = new Date(cleanDateOnly);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Formats Preferred Schedule (date + time) into clean, professional English.
 * Converts any Hindi months, Hindi digits, or Hindi time words ("शाम 6:30 बजे", "15 नवंबर")
 * to English ("15 November 2026 - 06:30 PM").
 */
export function formatPreferredScheduleInEnglish(
  preferredDate?: string | null,
  preferredTime?: string | null
): string {
  if (!preferredDate && !preferredTime) return 'Flexible / Not Specified';

  let datePart = (preferredDate || '').trim();
  let timePart = (preferredTime || '').trim();

  // Convert Hindi digits to English
  datePart = convertHindiDigitsToEnglish(datePart);
  timePart = convertHindiDigitsToEnglish(timePart);

  // Convert Hindi month names to English
  for (const [hindiMonth, mNum] of Object.entries(HINDI_MONTH_MAP)) {
    if (datePart.includes(hindiMonth)) {
      const monthIdx = parseInt(mNum, 10) - 1;
      const engMonth = ENGLISH_MONTH_NAMES[monthIdx];
      datePart = datePart.replace(new RegExp(hindiMonth, 'g'), engMonth);
      break;
    }
  }

  // Clean trailing " - Aaj", " - Kal", Hindi suffixes
  datePart = datePart
    .replace(/\s*-\s*Aaj\b/i, '')
    .replace(/\s*-\s*Kal\b/i, '')
    .replace(/\s*-\s*Parso\b/i, '')
    .replace(/\s*\([^)]*कल[^)]*\)/g, '')
    .replace(/\s*\([^)]*आज[^)]*\)/g, '')
    .trim();

  // If date was just "kal" or "aaj"
  if (/^kal$/i.test(datePart) || datePart === 'कल') {
    const ymd = normalizeDateStringToYMD('kal');
    if (ymd) {
      const [y, m, d] = ymd.split('-');
      datePart = `${parseInt(d, 10)} ${ENGLISH_MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`;
    }
  } else if (/^aaj$/i.test(datePart) || datePart === 'आज') {
    const ymd = normalizeDateStringToYMD('aaj');
    if (ymd) {
      const [y, m, d] = ymd.split('-');
      datePart = `${parseInt(d, 10)} ${ENGLISH_MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`;
    }
  }

  // Convert Hindi time words to English (e.g. "शाम 6:30 बजे" -> "06:30 PM", "सुबह 10 बजे" -> "10:00 AM")
  if (timePart) {
    const isPM = /शाम|दोपहर|रात|pm/i.test(timePart);
    const isAM = /सुबह|am/i.test(timePart);

    // Clean Hindi text
    const cleanTime = timePart.replace(/[शामदोपहररातसुबहबजे\s]/g, '').trim();
    if (cleanTime) {
      const timeMatch = cleanTime.match(/(\d{1,2})(?::(\d{2}))?/);
      if (timeMatch) {
        let hour = parseInt(timeMatch[1], 10);
        const min = timeMatch[2] || '00';
        if (isPM && hour < 12) hour += 12;
        if (isAM && hour === 12) hour = 0;

        const period = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 || 12;
        timePart = `${String(displayHour).padStart(2, '0')}:${min} ${period}`;
      }
    }
  }

  return [datePart, timePart].filter(Boolean).join(' - ') || 'Flexible';
}

export function extractWebsiteDoneAtIso(b: Booking): string | null {
  const noteMatch = (b.notes || '').match(/\[WebsiteDoneAt:\s*([^\]]+)\]/i);
  if (noteMatch?.[1]) {
    const raw = noteMatch[1].trim();
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  if (getEffectiveWebsiteStatus(b) === 'done') {
    if (b.updated_at) return b.updated_at;
    if (b.created_at) return b.created_at;
  }
  return null;
}

export function stripWebsiteMetadataMarkers(notesText: string | null | undefined): string {
  if (!notesText) return '';
  return notesText
    .replace(/\[WebsiteDoneAt:\s*[^\]]+\]/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function getEffectiveWebsiteStatus(b: Booking): 'done' | 'pending' {
  if (b.website_status === 'done' || b.website_status === 'pending') {
    return b.website_status;
  }
  if (b.notes?.includes('[Website: DONE]')) return 'done';
  return 'pending';
}

export function getEffectiveVisitOutcome(b: Booking): PatientVisitOutcome {
  if (
    b.visit_outcome &&
    ['converted', 'non_converted', 'not_visited', 'pending_visit'].includes(b.visit_outcome)
  ) {
    return b.visit_outcome as PatientVisitOutcome;
  }
  if (b.notes?.includes('[Outcome: CONVERTED]')) return 'converted';
  if (b.notes?.includes('[Outcome: NON_CONVERTED]')) return 'non_converted';
  if (b.notes?.includes('[Outcome: NOT_VISITED]')) return 'not_visited';
  return 'pending_visit';
}

export function cleanPatientQueryNotes(notesText: string | null | undefined): string {
  if (!notesText) return '';
  return notesText
    .split('\n')
    .map((l) => l.trim())
    .filter((trimmed) => {
      if (!trimmed) return false;
      // Filter out automated call status logs
      if (
        /^👤\s*.*:\s*(❌|⏳|✅|🚫|📞|📵)?\s*(Not Connected|Call Not Answered|Callback Requested|Booking Confirmed|Patient Not Interested|Dawa Nahi Leni)/i.test(
          trimmed
        )
      ) {
        return false;
      }
      if (/^\[Booking\s+[^\]]+\]\s*👤/i.test(trimmed)) {
        return false;
      }
      if (/^\[Outcome:\s*(CONVERTED|NON_CONVERTED|NOT_VISITED|PENDING_VISIT)\]/i.test(trimmed)) {
        return false;
      }
      if (/^\[Website:\s*(DONE|PENDING)\]/i.test(trimmed)) {
        return false;
      }
      if (/^\[WebsiteDoneAt:\s*[^\]]+\]/i.test(trimmed)) {
        return false;
      }
      return true;
    })
    .join('\n')
    .trim();
}

export function getCombinedBookingNotesForWebsite(b: Booking): string {
  const rawNotes = (b.notes || '').trim();
  const cleanNotes = cleanPatientQueryNotes(rawNotes);
  const concern = (b.health_concern || '').trim();

  // Strip author stamp if present line-by-line (e.g. "👤 Puneet Choudhary (...): Age: 20...")
  const cleanedLines = cleanNotes
    .split('\n')
    .map((line) => {
      const trimmed = line.replace(/\[WebsiteDoneAt:\s*[^\]]+\]/gi, '').trim();
      const match = trimmed.match(/^👤\s*(?:.*?\)\s*:|[^:]+:)\s*(.*)$/);
      return match ? match[1].trim() : trimmed;
    })
    .filter(Boolean);

  const actualNoteText = cleanedLines.join('\n');

  // If agent discussed with the patient and recorded query/discussion notes, prioritize them!
  if (actualNoteText) {
    return actualNoteText;
  }

  return concern || rawNotes || '';
}
