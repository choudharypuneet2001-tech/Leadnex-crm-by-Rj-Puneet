export type CallDisposition =
  | 'not_connected'
  | 'callback'
  | 'confirmed'
  | 'not_interested'
  | 'reschedule';

export const CALL_DISPOSITION_META: Record<
  CallDisposition,
  {
    tagName: string;
    color: string;
    title: string;
    subtitle: string;
  }
> = {
  not_connected: {
    tagName: 'Not Connected',
    color: '#f43f5e',
    title: 'Not Connected (नहीं उठाया)',
    subtitle: 'Auto-sets followup recommendation',
  },
  callback: {
    tagName: 'Callback Requested',
    color: '#f59e0b',
    title: 'Callback Requested',
    subtitle: 'Baad me call karne ko kaha',
  },
  confirmed: {
    tagName: 'Call Confirmed',
    color: '#10b981',
    title: 'Booking Confirmed on Call',
    subtitle: 'Confirmed by agent on call',
  },
  reschedule: {
    tagName: 'Rescheduled',
    color: '#0284c7',
    title: 'Reschedule Appointment',
    subtitle: 'Call par date / time change',
  },
  not_interested: {
    tagName: 'Not Interested',
    color: '#64748b',
    title: 'Not Interested / Cancelled',
    subtitle: 'Dawa ya ilaaj nahi lena',
  },
};

export const CALL_STATUS_TAG_NAMES = [
  'Not Connected',
  'Callback Requested',
  'Call Confirmed',
  'Not Interested',
  'Rescheduled',
] as const;

export function getRecommendedFollowupTime(now: Date = new Date()): string {
  const currentHour = now.getHours();
  if (currentHour < 13) return 'Today 04:00 PM';
  if (currentHour < 17) return 'Today 06:30 PM';
  return 'Tomorrow 11:00 AM';
}

/**
 * Returns true if an existing tag is an automated call-log tag that should be
 * replaced when logging a fresh call disposition.
 */
export function isObsoleteCallLogTagName(
  tagName: string,
  nextAgentTagName?: string,
  nextDispositionTagName?: string,
  nextFollowupTagName?: string | null,
): boolean {
  const lower = tagName.trim().toLowerCase();
  if (lower.startsWith('call by ')) {
    return !nextAgentTagName || lower !== nextAgentTagName.toLowerCase();
  }
  if (CALL_STATUS_TAG_NAMES.some((st) => st.toLowerCase() === lower)) {
    return !nextDispositionTagName || lower !== nextDispositionTagName.toLowerCase();
  }
  if (lower.startsWith('follow-up:') || lower.startsWith('next call:')) {
    return !nextFollowupTagName || lower !== nextFollowupTagName.toLowerCase();
  }
  return false;
}
