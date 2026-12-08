import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { fetchAllParallel } from '@/lib/supabase/paginated-fetch';
import { computeAnalytics, type ConversationCustomerChatStats } from '@/lib/analytics/analytics-service';
import type { AnalyticsDateRangePreset, DateRangeFilter } from '@/lib/analytics/types';
import type { Booking, Contact } from '@/types';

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

    const [contactsData, bookingsData, convData, tagsData, notesData, contactTagsData, customerMsgData] = await Promise.all([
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
      fetchAllParallel<{ conversation_id: string; content_type: string | null; content_text: string | null }>(
        'messages',
        (rangeFrom, rangeTo, withCount) => {
          const base = accountId
            ? adminDb
                .from('messages')
                .select(
                  'conversation_id, content_type, content_text, conversations!inner(account_id)',
                  withCount ? { count: 'exact' } : undefined,
                )
                .eq('conversations.account_id', accountId)
            : adminDb
                .from('messages')
                .select('conversation_id, content_type, content_text', withCount ? { count: 'exact' } : undefined);
          return base
            .eq('sender_type', 'customer')
            .order('created_at', { ascending: true })
            .range(rangeFrom, rangeTo);
        },
      ),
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

    const customerChatStats: Record<string, ConversationCustomerChatStats> = {};
    for (const msg of customerMsgData || []) {
      if (!msg.conversation_id) continue;
      if (!customerChatStats[msg.conversation_id]) {
        customerChatStats[msg.conversation_id] = {
          customerMessageCount: 0,
          customerMessagesText: '',
          hasMediaOrReport: false,
        };
      }
      const bucket = customerChatStats[msg.conversation_id];
      bucket.customerMessageCount += 1;
      if (msg.content_type === 'image' || msg.content_type === 'document') {
        bucket.hasMediaOrReport = true;
      }
      const txt = (msg.content_text || '').trim();
      if (txt) {
        bucket.customerMessagesText = bucket.customerMessagesText
          ? `${bucket.customerMessagesText} | ${txt}`
          : txt;
      }
    }

    const summary = computeAnalytics(contacts, bookings, filter, adFilter, conversations, customerChatStats);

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
