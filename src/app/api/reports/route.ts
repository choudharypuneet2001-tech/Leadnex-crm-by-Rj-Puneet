import { NextResponse } from 'next/server';
import { getCurrentAccount } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import { fetchAllParallel } from '@/lib/supabase/paginated-fetch';
import type { AnalyticsDateRangePreset, DateRangeFilter } from '@/lib/analytics/types';
import {
  buildMisReport,
  type MisConversationInput,
  type MisNoteInput,
  type MisProfileInput,
} from '@/lib/reports/mis-service';
import type { Booking, Contact, Tag } from '@/types';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const preset = (searchParams.get('range') || 'all') as AnalyticsDateRangePreset;
    const from = searchParams.get('from') || undefined;
    const to = searchParams.get('to') || undefined;

    const filter: DateRangeFilter = { preset, from, to };

    let ctx: Awaited<ReturnType<typeof getCurrentAccount>> | null = null;
    try {
      ctx = await getCurrentAccount();
    } catch (authErr) {
      console.warn('[reports API] getCurrentAccount warning:', authErr);
    }

    if (!ctx?.supabase) {
      return NextResponse.json(
        { error: 'Unauthorized or session missing' },
        { status: 401 },
      );
    }

    const adminDb = ctx.accountId ? supabaseAdmin() : ctx.supabase;
    const accountId = ctx.accountId;

    // Lookback buffer for chat messages when a date range is selected
    const chatFrom = from
      ? new Date(new Date(from).getTime() - 3 * 86400000).toISOString()
      : undefined;

    const [
      contactsData,
      bookingsData,
      convData,
      tagsData,
      notesData,
      contactTagsData,
      profilesData,
      customerMsgsData,
    ] = await Promise.all([
      fetchAllParallel('reports.contacts', (rangeFrom, rangeTo, withCount) => {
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
      fetchAllParallel('reports.bookings', (rangeFrom, rangeTo, withCount) => {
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
      fetchAllParallel('reports.conversations', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('conversations')
          .select(
            'id, contact_id, assigned_agent_id, created_at, last_message_text, last_message_at',
            withCount ? { count: 'exact' } : undefined,
          )
          .order('last_message_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('reports.tags', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('tags')
          .select('id, name, color, user_id, account_id, created_at', withCount ? { count: 'exact' } : undefined)
          .order('name')
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel('reports.contact_notes', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('contact_notes')
          .select('id, contact_id, user_id, note_text, created_at', withCount ? { count: 'exact' } : undefined)
          .order('created_at', { ascending: false })
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel<{ contact_id: string; tag_id: string }>(
        'reports.contact_tags',
        (rangeFrom, rangeTo, withCount) => {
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
        },
      ),
      fetchAllParallel<MisProfileInput>('reports.profiles', (rangeFrom, rangeTo, withCount) => {
        let q = adminDb
          .from('profiles')
          .select('id, user_id, full_name, email', withCount ? { count: 'exact' } : undefined)
          .range(rangeFrom, rangeTo);
        if (accountId) q = q.eq('account_id', accountId);
        return q;
      }),
      fetchAllParallel<{ conversation_id: string; content_text: string | null }>(
        'reports.customer_messages',
        (rangeFrom, rangeTo, withCount) => {
          let q = accountId
            ? adminDb
                .from('messages')
                .select(
                  'conversation_id, content_text, conversations!inner(account_id)',
                  withCount ? { count: 'exact' } : undefined,
                )
                .eq('conversations.account_id', accountId)
            : adminDb
                .from('messages')
                .select('conversation_id, content_text', withCount ? { count: 'exact' } : undefined);
          q = q
            .eq('sender_type', 'customer')
            .not('content_text', 'is', null)
            .order('created_at', { ascending: false })
            .range(rangeFrom, rangeTo);
          if (chatFrom) q = q.gte('created_at', chatFrom);
          if (to) q = q.lte('created_at', to);
          return q;
        },
        25000,
      ),
    ]);

    const customerChatByConvId: Record<string, string> = {};
    for (const msg of customerMsgsData) {
      if (!msg.conversation_id || !msg.content_text) continue;
      const prev = customerChatByConvId[msg.conversation_id] || '';
      if (prev.length < 400) {
        customerChatByConvId[msg.conversation_id] = prev
          ? `${prev} ${msg.content_text}`
          : msg.content_text;
      }
    }

    const report = buildMisReport({
      contacts: contactsData as unknown as Contact[],
      bookings: bookingsData as unknown as Booking[],
      conversations: convData as unknown as MisConversationInput[],
      tags: tagsData as unknown as Tag[],
      contactTags: contactTagsData,
      notes: notesData as unknown as MisNoteInput[],
      profiles: profilesData,
      customerChatByConvId,
      filter,
    });

    return NextResponse.json({
      success: true,
      data: report,
    });
  } catch (err) {
    console.error('[reports API] unexpected error:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to build MIS report' },
      { status: 500 },
    );
  }
}
