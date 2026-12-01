import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { computeAnalytics } from '@/lib/analytics/analytics-service';
import type { AnalyticsDateRangePreset, DateRangeFilter } from '@/lib/analytics/types';
import type { Booking, Contact } from '@/types';

const PAGE_SIZE = 1000;

/**
 * Fetches all rows from a PostgREST query by paginating in 1000-row chunks so
 * datasets over 1000 rows (contacts, contact_tags, notes) are never silently truncated.
 */
async function fetchAllPaginated<T = any>(
  buildPageQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>
): Promise<T[]> {
  const results: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await buildPageQuery(offset, offset + PAGE_SIZE - 1);
    if (error || !data || data.length === 0) break;
    results.push(...data);
    if (data.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
    if (offset >= 50000) break; // safety guard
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

    const [contactsData, bookingsData, convData, tagsData, notesData] = await Promise.all([
      fetchAllPaginated((rangeFrom, rangeTo) => {
        let q = adminDb
          .from('contacts')
          .select('*')
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (ctx!.accountId) q = q.eq('account_id', ctx!.accountId);
        return q;
      }),
      fetchAllPaginated((rangeFrom, rangeTo) => {
        let q = adminDb
          .from('bookings')
          .select('*')
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (ctx!.accountId) q = q.eq('account_id', ctx!.accountId);
        return q;
      }),
      fetchAllPaginated((rangeFrom, rangeTo) => {
        let q = adminDb
          .from('conversations')
          .select('id, contact_id, created_at, last_message_text, last_message_at')
          .order('last_message_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (ctx!.accountId) q = q.eq('account_id', ctx!.accountId);
        return q;
      }),
      fetchAllPaginated((rangeFrom, rangeTo) => {
        let q = adminDb
          .from('tags')
          .select('*')
          .order('name')
          .range(rangeFrom, rangeTo);
        if (ctx!.accountId) q = q.eq('account_id', ctx!.accountId);
        return q;
      }),
      fetchAllPaginated((rangeFrom, rangeTo) => {
        let q = adminDb
          .from('contact_notes')
          .select('id, contact_id, note_text, created_at')
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (ctx!.accountId) q = q.eq('account_id', ctx!.accountId);
        return q;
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

    // Fetch all contact_tags for every known contact_id in chunks so >1000 rows are never cut off
    const allContactIds = Array.from(
      new Set([
        ...contacts.map((c) => c.id),
        ...bookings.map((b) => b.contact_id).filter((id): id is string => Boolean(id)),
      ])
    );

    const contactTagsMap: Record<string, string[]> = {};
    if (allContactIds.length > 0) {
      const CHUNK_SIZE = 250;
      const chunkPromises: Promise<void>[] = [];

      for (let i = 0; i < allContactIds.length; i += CHUNK_SIZE) {
        const chunk = allContactIds.slice(i, i + CHUNK_SIZE);
        chunkPromises.push(
          fetchAllPaginated<{ contact_id: string; tag_id: string }>((rangeFrom, rangeTo) =>
            adminDb
              .from('contact_tags')
              .select('contact_id, tag_id')
              .in('contact_id', chunk)
              .range(rangeFrom, rangeTo)
          ).then((rows) => {
            for (const row of rows) {
              if (!contactTagsMap[row.contact_id]) contactTagsMap[row.contact_id] = [];
              if (!contactTagsMap[row.contact_id].includes(row.tag_id)) {
                contactTagsMap[row.contact_id].push(row.tag_id);
              }
            }
          })
        );
      }
      await Promise.all(chunkPromises);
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
