import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/ai/admin-client';
import {
  CALL_DISPOSITION_META,
  getRecommendedFollowupTime,
  isObsoleteCallLogTagName,
  type CallDisposition,
} from '@/lib/bookings/call-log-helpers';

interface CallLogRequestBody {
  bookingId?: string;
  contactId?: string;
  disposition: CallDisposition;
  agentName?: string;
  followupRec?: string;
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('viewer');
    const body = (await request.json().catch(() => null)) as CallLogRequestBody | null;

    if (!body || (!body.bookingId && !body.contactId) || !body.disposition) {
      return NextResponse.json(
        { error: 'bookingId or contactId, and disposition are required' },
        { status: 400 }
      );
    }

    const dispMeta = CALL_DISPOSITION_META[body.disposition];
    if (!dispMeta) {
      return NextResponse.json({ error: 'Invalid call disposition' }, { status: 400 });
    }

    const { bookingId, contactId: directContactId, disposition, agentName = 'Agent', followupRec } = body;
    const admin = supabaseAdmin();

    let contactId: string | null = directContactId || null;

    if (bookingId) {
      // 1. Fetch booking
      const { data: booking, error: bookingErr } = await admin
        .from('bookings')
        .select('id, contact_id, phone')
        .eq('id', bookingId)
        .eq('account_id', ctx.accountId)
        .single();

      if (bookingErr || !booking) {
        return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
      }

      contactId = booking.contact_id || contactId;
      if (!contactId && booking.phone) {
        const cleanPhone = booking.phone.replace(/\D/g, '');
        const last10 = cleanPhone.slice(-10);
        if (last10) {
          const { data: matchedContact } = await admin
            .from('contacts')
            .select('id')
            .eq('account_id', ctx.accountId)
            .ilike('phone', `%${last10}%`)
            .maybeSingle();

          if (matchedContact) {
            contactId = matchedContact.id;
            await admin.from('bookings').update({ contact_id: contactId }).eq('id', booking.id);
          }
        }
      }

      // Touch booking updated_at (leave visit_outcome strictly to manual staff updating)
      await admin
        .from('bookings')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', booking.id);
    } else if (contactId) {
      // Verify contact belongs to the active account when logging from Inbox / Contacts / Analytics
      const { data: contactRow, error: contactErr } = await admin
        .from('contacts')
        .select('id')
        .eq('id', contactId)
        .eq('account_id', ctx.accountId)
        .maybeSingle();

      if (contactErr || !contactRow) {
        return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
      }
    }

    // 2. Trace official agent name from authenticated user profile
    let officialAgentName = agentName?.trim() || 'Staff';
    try {
      const { data: userProfile } = await admin
        .from('profiles')
        .select('full_name')
        .or(`id.eq.${ctx.userId},user_id.eq.${ctx.userId}`)
        .limit(1)
        .maybeSingle();

      if (userProfile?.full_name?.trim()) {
        officialAgentName = userProfile.full_name.trim();
      }
    } catch (profileErr) {
      console.warn('[call-log] profile name trace notice:', profileErr);
    }

    if (!contactId) {
      return NextResponse.json({
        ok: true,
        contactId: null,
        contactTagIds: [],
        allTags: [],
        officialAgentName,
      });
    }

    // 3. Tagging (Agent + Disposition + Follow-up)
    const getOrCreateTag = async (tagName: string, tagColor: string): Promise<string> => {
      const { data: existing } = await admin
        .from('tags')
        .select('id')
        .eq('account_id', ctx.accountId)
        .ilike('name', tagName.trim())
        .maybeSingle();

      if (existing) return existing.id;

      const { data: created, error: createErr } = await admin
        .from('tags')
        .insert({
          account_id: ctx.accountId,
          user_id: ctx.userId,
          name: tagName.trim(),
          color: tagColor,
        })
        .select('id')
        .single();

      if (createErr || !created) {
        throw new Error(createErr?.message || `Failed to create tag "${tagName}"`);
      }
      return created.id;
    };

    const agentTagName = `Call By ${officialAgentName}`;
    const dispositionTagName = dispMeta.tagName;
    let followupTagName: string | null = null;
    if (disposition === 'not_connected' || disposition === 'callback') {
      const fuLabel = followupRec?.trim() || getRecommendedFollowupTime();
      const cleanFu = fuLabel.replace(/\s*\([^)]*\)/g, '').trim();
      followupTagName = `Follow-up: ${cleanFu}`;
    }

    // Resolve all needed tags and current contact tags in parallel for low latency
    const [agentTagId, dispositionTagId, followupTagId, currentCTRes] = await Promise.all([
      getOrCreateTag(agentTagName, '#8b5cf6'),
      getOrCreateTag(dispositionTagName, dispMeta.color),
      followupTagName ? getOrCreateTag(followupTagName, '#0284c7') : Promise.resolve(null),
      admin
        .from('contact_tags')
        .select('id, tag_id, tags(id, name)')
        .eq('contact_id', contactId),
    ]);

    const tagsToRemove: string[] = [];
    (currentCTRes.data || []).forEach((ct: { tag_id: string; tags?: { name?: string } | { name?: string }[] | null }) => {
      const tagObj = Array.isArray(ct.tags) ? ct.tags[0] : ct.tags;
      const tName = tagObj?.name || '';
      if (isObsoleteCallLogTagName(tName, agentTagName, dispositionTagName, followupTagName)) {
        tagsToRemove.push(ct.tag_id);
      }
    });

    const tagsToAssign = [agentTagId, dispositionTagId];
    if (followupTagId) tagsToAssign.push(followupTagId);

    await Promise.all([
      tagsToRemove.length > 0
        ? admin.from('contact_tags').delete().eq('contact_id', contactId).in('tag_id', tagsToRemove)
        : Promise.resolve(),
      ...tagsToAssign.map((tid) =>
        admin.from('contact_tags').insert({ contact_id: contactId, tag_id: tid }).select('id').maybeSingle()
      ),
    ]);

    const [refreshedCTagsRes, allTagsRes] = await Promise.all([
      admin.from('contact_tags').select('tag_id').eq('contact_id', contactId),
      admin.from('tags').select('*').eq('account_id', ctx.accountId).order('name'),
    ]);

    return NextResponse.json({
      ok: true,
      contactId,
      contactTagIds: refreshedCTagsRes.data?.map((r) => r.tag_id) || [],
      allTags: allTagsRes.data || [],
      officialAgentName,
    });
  } catch (error) {
    console.error('[call-log] error:', error);
    return toErrorResponse(error);
  }
}
