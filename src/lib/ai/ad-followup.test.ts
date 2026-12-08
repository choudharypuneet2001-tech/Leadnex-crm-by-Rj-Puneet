import { describe, it, expect } from 'vitest'
import {
  AD_FOLLOWUP_DELAY_MS,
  AD_FOLLOWUP_HINDI,
  isEligibleForAdFollowup,
} from './ad-followup'

describe('isEligibleForAdFollowup', () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const twentyMinsAgo = new Date(now - 20 * 60 * 1000).toISOString()
  const fiveMinsAgo = new Date(now - 5 * 60 * 1000).toISOString()
  const twentyTwoHoursAgo = new Date(now - 22 * 60 * 60 * 1000).toISOString()

  it('returns eligible=true when lead sent 1 ad button / greeting and received bot greeting >= 15m ago with no reply', () => {
    const res = isEligibleForAdFollowup({
      conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
      contact: { ad_name: 'PCOD Treatment', ad_body: 'Gynocci Ayurvedic Care' },
      messages: [
        { sender_type: 'customer', content_type: 'text', content_text: 'Others', created_at: twentyMinsAgo },
        { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते! Gynocci Femtech में आपका स्वागत है।', created_at: twentyMinsAgo },
      ],
      hasBooking: false,
      isBlocked: false,
      nowMs: now,
    })

    expect(res.eligible).toBe(true)
    expect(res.isEnglish).toBe(false)
  })

  it('returns eligible=false before 15 minutes have elapsed', () => {
    const res = isEligibleForAdFollowup({
      conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
      contact: { ad_name: 'PCOD Ad' },
      messages: [
        { sender_type: 'customer', content_type: 'text', content_text: 'Hi', created_at: fiveMinsAgo },
        { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते!', created_at: fiveMinsAgo },
      ],
      hasBooking: false,
      isBlocked: false,
      nowMs: now,
    })

    expect(res.eligible).toBe(false)
    expect(res.reason).toBe('within_wait_window')
    expect(AD_FOLLOWUP_DELAY_MS).toBe(15 * 60 * 1000)
  })

  it('returns eligible=false when follow-up was already sent once', () => {
    const res = isEligibleForAdFollowup({
      conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
      contact: { ad_name: 'PCOD Ad' },
      messages: [
        { sender_type: 'customer', content_type: 'text', content_text: 'Hi', created_at: twentyMinsAgo },
        { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते!', created_at: twentyMinsAgo },
        { sender_type: 'bot', content_type: 'text', content_text: AD_FOLLOWUP_HINDI, created_at: twentyMinsAgo },
      ],
      hasBooking: false,
      isBlocked: false,
      nowMs: now,
    })

    expect(res.eligible).toBe(false)
    expect(res.reason).toBe('followup_already_sent')
  })

  it('returns eligible=false when customer already replied or shared symptoms or booked or outside 20h window', () => {
    expect(
      isEligibleForAdFollowup({
        conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
        messages: [
          { sender_type: 'customer', content_type: 'text', content_text: 'Hi', created_at: twentyMinsAgo },
          { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते!', created_at: twentyMinsAgo },
          { sender_type: 'customer', content_type: 'text', content_text: 'PCOD hai 2 saal se', created_at: twentyMinsAgo },
        ],
        hasBooking: false,
        isBlocked: false,
        nowMs: now,
      }).eligible,
    ).toBe(false)

    expect(
      isEligibleForAdFollowup({
        conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
        messages: [
          { sender_type: 'customer', content_type: 'text', content_text: 'Meri dono tube 4 saal se block hai', created_at: twentyMinsAgo },
          { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते!', created_at: twentyMinsAgo },
        ],
        hasBooking: false,
        isBlocked: false,
        nowMs: now,
      }).eligible,
    ).toBe(false)

    expect(
      isEligibleForAdFollowup({
        conversation: { assigned_agent_id: null, ai_autoreply_disabled: false },
        messages: [
          { sender_type: 'customer', content_type: 'text', content_text: 'Hi', created_at: twentyTwoHoursAgo },
          { sender_type: 'bot', content_type: 'text', content_text: 'नमस्ते!', created_at: twentyTwoHoursAgo },
        ],
        hasBooking: false,
        isBlocked: false,
        nowMs: now,
      }).reason,
    ).toBe('outside_24h_window')
  })
})
