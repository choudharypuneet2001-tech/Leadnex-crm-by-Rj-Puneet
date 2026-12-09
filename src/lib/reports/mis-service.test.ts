import { describe, it, expect } from 'vitest';
import { buildMisExportCsv, buildMisReport } from './mis-service';
import type { Booking, Contact, Tag } from '@/types';

const makeContact = (overrides: Partial<Contact>): Contact => ({
  id: 'c1',
  user_id: 'u1',
  account_id: 'acc1',
  phone: '919876543210',
  name: 'Priya Sharma',
  created_at: '2026-12-05T08:00:00Z',
  updated_at: '2026-12-05T08:00:00Z',
  ...overrides,
});

const makeBooking = (overrides: Partial<Booking>): Booking => ({
  id: 'b1',
  account_id: 'acc1',
  contact_id: 'c1',
  booking_query_id: 'GYN-101',
  patient_name: 'Priya Sharma',
  phone: '919876543210',
  status: 'confirmed',
  created_at: '2026-12-05T10:00:00Z',
  updated_at: '2026-12-05T10:00:00Z',
  ...overrides,
});

describe('MIS & Reports Engine', () => {
  it('computes daily, employee, location, disease (from AI chat), ad, booking, website & visit metrics', () => {
    const tags: Tag[] = [
      { id: 't1', user_id: 'u1', name: 'Call By Meenal', color: '#8b5cf6', created_at: '' },
      { id: 't2', user_id: 'u1', name: 'Call Confirmed', color: '#10b981', created_at: '' },
      { id: 't3', user_id: 'u1', name: 'Call By Puneet Choudhary', color: '#8b5cf6', created_at: '' },
      { id: 't4', user_id: 'u1', name: 'Not Connected', color: '#f43f5e', created_at: '' },
    ];

    const contacts: Contact[] = [
      makeContact({
        id: 'c1',
        name: 'Priya',
        phone: '919876543210',
        city: 'Jaipur',
        ad_name: 'PCOD Care Ad',
        created_at: '2026-12-05T06:00:00Z',
      }),
      makeContact({
        id: 'c2',
        name: 'Kiran',
        phone: '919999888877',
        city: undefined,
        ad_name: 'Fertility Lucknow Ad',
        created_at: '2026-12-04T09:00:00Z',
      }),
    ];

    const bookings: Booking[] = [
      makeBooking({
        id: 'b1',
        contact_id: 'c1',
        preferred_date: '8 December 2026',
        notes: '[Website: DONE]\n[WebsiteDoneAt: 2026-12-06T08:00:00Z]\n[Outcome: CONVERTED]',
        health_concern: 'PCOD',
      }),
      // System booking only (Website Pending) on c2 must NOT count in Expected Appointments
      makeBooking({
        id: 'b2',
        contact_id: 'c2',
        preferred_date: '9 December 2026',
        notes: '[Website: PENDING]',
        health_concern: 'Tubal Blockage',
      }),
    ];

    const report = buildMisReport({
      contacts,
      bookings,
      conversations: [
        { id: 'conv1', contact_id: 'c1', created_at: '2026-12-05T06:00:00Z' },
        { id: 'conv2', contact_id: 'c2', created_at: '2026-12-04T09:00:00Z' },
      ],
      tags,
      contactTags: [
        { contact_id: 'c1', tag_id: 't1' },
        { contact_id: 'c1', tag_id: 't2' },
        { contact_id: 'c2', tag_id: 't3' },
        { contact_id: 'c2', tag_id: 't4' },
      ],
      notes: [],
      profiles: [
        { id: 'p1', user_id: 'u1', full_name: 'Meenal Verma' },
        { id: 'p2', user_id: 'u2', full_name: 'Puneet Choudhary' },
      ],
      customerChatByConvId: {
        conv2: 'Meri dono tube block hai aur pregnancy nahi ruk rahi hai',
      },
      filter: { preset: 'all' },
    });

    expect(report.summary.total_leads).toBe(2);
    expect(report.summary.called_leads).toBe(2);
    expect(report.summary.call_confirmed).toBe(1);
    expect(report.summary.call_not_connected).toBe(1);
    expect(report.summary.system_bookings).toBe(2);
    expect(report.summary.expected_appointments).toBe(1);
    expect(report.summary.website_bookings).toBe(1);
    expect(report.summary.visited_patients).toBe(1);
    expect(report.summary.converted_patients).toBe(1);

    // Canonicalized Meenal -> Meenal Verma
    const meenal = report.employee_performance.find((e) => e.employee_name === 'Meenal Verma');
    expect(meenal?.leads_attended).toBe(1);
    expect(meenal?.website_bookings).toBe(1);
    expect(meenal?.expected_appointments).toBe(1);
    expect(meenal?.converted_patients).toBe(1);

    // Website done counts on 2026-12-06 (WebsiteDoneAt), NOT 2026-12-05
    const day05 = report.daily_breakdown.find((d) => d.date_ymd === '2026-12-05');
    const day06 = report.daily_breakdown.find((d) => d.date_ymd === '2026-12-06');
    const day08 = report.daily_breakdown.find((d) => d.date_ymd === '2026-12-08');
    const day09 = report.daily_breakdown.find((d) => d.date_ymd === '2026-12-09');
    expect(day05?.total_leads).toBe(1);
    expect(day05?.website_bookings).toBe(0);
    expect(day06?.website_bookings).toBe(1);
    expect(day08?.expected_appointments).toBe(1);
    expect(day09?.expected_appointments ?? 0).toBe(0);

    // AI chat message disease detection on c2 -> Tubal Blockage
    const c2Row = report.leads.find((l) => l.id === 'c2');
    expect(c2Row?.disease_category).toBe('Tubal Blockage');
    expect(c2Row?.location).toBe('Lucknow');

    expect(report.daily_breakdown.length).toBeGreaterThanOrEqual(4);
  });

  it('distinguishes Uncalled (ignores Booking Pending), Called (any team tag or note), and Attended (tag, note, or human reply)', () => {
    const tags: Tag[] = [
      { id: 'auto1', user_id: 'u1', name: 'Booking Pending', color: '#f59e0b', created_at: '' },
      { id: 'manual1', user_id: 'u1', name: 'Hot PCOD Lead', color: '#ef4444', created_at: '' },
    ];

    const contacts: Contact[] = [
      // c1: only system Booking Pending tag, no notes, no human reply -> Uncalled & NOT Attended
      makeContact({ id: 'c1', name: 'Uncalled Auto', phone: '911111111111', created_at: '2026-12-07T06:00:00Z' }),
      // c2: custom team tag 'Hot PCOD Lead' -> Called & Attended
      makeContact({ id: 'c2', name: 'Custom Tagged', phone: '912222222222', created_at: '2026-12-07T07:00:00Z' }),
      // c3: NO tags, NO notes, BUT human employee u2 replied in Inbox -> Uncalled AND Attended (attributed to Puneet)
      makeContact({ id: 'c3', name: 'Human Replied', phone: '913333333333', created_at: '2026-12-07T08:00:00Z' }),
    ];

    const report = buildMisReport({
      contacts,
      bookings: [],
      conversations: [{ id: 'conv3', contact_id: 'c3', created_at: '2026-12-07T08:00:00Z' }],
      tags,
      contactTags: [
        { contact_id: 'c1', tag_id: 'auto1' },
        { contact_id: 'c2', tag_id: 'manual1' },
      ],
      notes: [],
      profiles: [{ id: 'p2', user_id: 'u2', full_name: 'Puneet Choudhary' }],
      humanRepliesByConvId: {
        conv3: { hasReply: true, senderIds: ['u2'] },
      },
      filter: { preset: 'all' },
    });

    expect(report.summary.total_leads).toBe(3);
    expect(report.summary.called_leads).toBe(1);
    expect(report.summary.uncalled_leads).toBe(2);
    expect(report.summary.attended_leads).toBe(2);

    const puneet = report.employee_performance.find((e) => e.employee_name === 'Puneet Choudhary');
    expect(puneet?.leads_attended).toBe(1);
    expect(puneet?.uncalled_leads).toBe(1);
    expect(puneet?.called_leads).toBe(0);
  });

  it('exports ONLY selected sections into the Excel CSV output', () => {
    const report = buildMisReport({
      contacts: [makeContact({ id: 'c1' })],
      bookings: [],
      conversations: [],
      tags: [],
      contactTags: [],
      notes: [],
      profiles: [],
      filter: { preset: 'all' },
    });

    const partialCsv = buildMisExportCsv(report, ['summary', 'employees']);
    expect(partialCsv).toContain('=== EXECUTIVE SUMMARY ===');
    expect(partialCsv).toContain('=== EMPLOYEE-WISE PERFORMANCE ===');
    expect(partialCsv).not.toContain('=== DAY-BY-DAY LEADS REPORT ===');
    expect(partialCsv).not.toContain('=== DETAILED LEAD-BY-LEAD SHEET ===');
  });
});
