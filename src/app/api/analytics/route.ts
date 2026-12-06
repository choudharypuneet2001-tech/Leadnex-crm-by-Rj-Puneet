import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { computeAnalytics } from '@/lib/analytics/analytics-service';
import type { AnalyticsDateRangePreset, DateRangeFilter } from '@/lib/analytics/types';
import type { Booking, Contact } from '@/types';

const PAGE_SIZE = 1000;
const MAX_ROWS_GUARD = 50000;

/**
 * Fetches all rows from a PostgREST query by fetching page 0 with exact count,
 * then fetching all remaining 1000-row pages in parallel (saves multiple sequential roundtrips).
 */
async function fetchAllParallel<T = Record<string, unknown>>(
  label: string,
  buildPageQuery: (
    from: number,
    to: number,
    withCount?: boolean,
  ) => PromiseLike<{ data: T[] | null; count?: number | null; error: unknown }>
): Promise<T[]> {
  const firstPage = await buildPageQuery(0, PAGE_SIZE - 1, true);
  if (firstPage.error) {
    console.error(`[analytics API] ${label} query failed:`, firstPage.error);
    throw new Error(`Analytics ${label} query failed`);
  }
  if (!firstPage.data || firstPage.data.length === 0) {
    return [];
  }

  const results: T[] = [...firstPage.data];
  if (firstPage.data.length < PAGE_SIZE) {
    return results;
  }

  const totalCount =
    typeof firstPage.count === 'number'
      ? Math.min(firstPage.count, MAX_ROWS_GUARD)
      : null;

  if (totalCount !== null) {
    if (totalCount <= PAGE_SIZE) return results;
    const pagePromises: PromiseLike<{ data: T[] | null; error: unknown }>[] = [];
    for (let offset = PAGE_SIZE; offset < totalCount; offset += PAGE_SIZE) {
      pagePromises.push(buildPageQuery(offset, Math.min(offset + PAGE_SIZE - 1, MAX_ROWS_GUARD - 1), false));
    }
    const pages = await Promise.all(pagePromises);
    for (const page of pages) {
      if (!page.error && page.data) {
        results.push(...page.data);
      }
    }
    return results;
  }

  // Fallback sequential continuation only if count header wasn't returned
  let offset = PAGE_SIZE;
  while (offset < MAX_ROWS_GUARD) {
    const { data, error } = await buildPageQuery(offset, offset + PAGE_SIZE - 1, false);
    if (error || !data || data.length === 0) break;
    results.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }
  return results;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const preset = (searchParams.get('range') || 'all') as AnalyticsDateRangePreset;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;
    const adFilter = searchParams.get('ad_name') || undefined;

    const filter: DateRangeFilter = {
      preset,
      from,
      to,
    };

    let ctx: Awaited<ReturnType<typeof getCurrentAccount>> | null = null;
    try {
      ctx = await getCurrentAccount();
    } catch (authErr) {
      console.warn('[analytics API] getCurrentAccount warning:', authErr);
    }

    if (!ctx?.supabase) {
      return NextResponse.json(
        { error: 'Unauthorized or session missing' },
        { status: 401 }
      );
    }

    // Use admin client scoped strictly to ctx.accountId so CRM-wide tags/notes/contacts
    // added by any team member (inbox, bookings, analytics) load consistently without RLS mismatches.
    const adminDb = ctx.accountId ? supabaseAdmin() : ctx.supabase;
    const accountId = ctx.accountId;

    const [contactsData, bookingsData, convData, tagsData, notesData, contactTagsData] = await Promise.all([
      fetchAllParallel('contacts', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('contacts')
          .select(
            'id, name, phone, city, ad_name, ad_id, ad_body, created_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('bookings', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('bookings')
          .select(
            'id, contact_id, conversation_id, booking_query_id, patient_name, phone, city, ad_name, ad_id, health_concern, status, consultation_type, clinic_location, notes, created_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('conversations', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('conversations')
          .select(
            'id, contact_id, created_at, last_message_text, last_message_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .order('last_message_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('tags', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('tags')
          .select('id, name, color, user_id, account_id, created_at', withCount ? { count: 'exact' } : undefined)
          .order('name')
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('contact_notes', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('contact_notes')
          .select('id, contact_id, note_text, created_at', withCount ? { count: 'exact' } : undefined)
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel<{ contact_id: string; tag_id: string }>('contact_tags', (rangeFrom, rangeTo, withCount) => {
        if (accountId) {
          return adminDb
            .from('contact_tags')
            .select('contact_id, tag_id, tags!inner(account_id)', withCount ? { count: 'exact' } : undefined)
            .eq('tags.account_id', accountId)
            .range(rangeFrom, rangeTo);
        }
        return adminDb
          .from('contact_tags')
          .select('contact_id, tag_id', withCount ? { count: 'exact' } : undefined)
          .range(rangeFrom, rangeTo);
      }),
    ]);

    const contacts = (contactsData || []) as unknown as Contact[];
    const bookings = (bookingsData || []) as unknown as Booking[];
    const conversations = (convData || []) as {
      id: string;
      contact_id: string;
      created_at?: string;
      last_message_text?: string | null;
      last_message_at?: string | null;
    }[];

    const contactTagsMap: Record<string, string[]> = {};
    for (const row of contactTagsData || []) {
      if (!contactTagsMap[row.contact_id]) contactTagsMap[row.contact_id] = [];
      if (!contactTagsMap[row.contact_id].includes(row.tag_id)) {
        contactTagsMap[row.contact_id].push(row.tag_id);
      }
    }

    const contactNotesMap: Record<string, { id: string; note_text: string; created_at: string }[]> = {};
    for (const row of notesData || []) {
      if (!contactNotesMap[row.contact_id]) contactNotesMap[row.contact_id] = [];
      contactNotesMap[row.contact_id].push({
        id: row.id,
        note_text: row.note_text,
        created_at: row.created_at,
      });
    }

    const summary = computeAnalytics(contacts, bookings, filter, adFilter, conversations);

    return NextResponse.json({
      success: true,
      data: summary,
      meta: {
        tags: tagsData || [],
        contactTagsMap,
        contactNotesMap,
      },
    });
  } catch (err) {
    console.error('[analytics API] unexpected error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Unknown analytics error' },
      { status: 500 }
    );
  }
}
