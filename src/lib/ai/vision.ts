import type { SupabaseClient } from '@supabase/supabase-js'
import type { AiConfig } from './types'
import { normalizeOpenAiModel } from './defaults'
import { loadAccountMetaCredentials } from '@/lib/flows/meta-send'
import { getMediaUrl } from '@/lib/whatsapp/meta-api'

export interface ImageReportClassification {
  /** True only when Vision positively evaluated the image bytes. */
  evaluated: boolean
  /** True when the image shows a medical report, scan, lab result, prescription, or medicine. */
  isMedicalReport: boolean
  category:
    | 'medical_report'
    | 'prescription'
    | 'medicine'
    | 'personal_photo'
    | 'random_image'
    | 'unclear'
    | 'unknown'
  briefDescription?: string
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024
const VISION_TIMEOUT_MS = 12_000

const VISION_CLASSIFIER_PROMPT =
  'You are a medical triage assistant inspecting an image uploaded by a patient on WhatsApp to an Ayurvedic & Gynecology clinic.\n' +
  'Determine whether this image is a genuine MEDICAL / HEALTH DOCUMENT or MEDICAL ITEM:\n' +
  '- TRUE (medical): Diagnostic/pathology lab test report, blood test, semen analysis, HSG report, AMH/hormone report, ultrasound/sonography scan or printout, X-ray/MRI, doctor prescription/OPD slip, discharge summary, hospital/clinic document, medicine bottle/strip/packet.\n' +
  '- FALSE (non-medical): Personal photos, portraits, selfies, couple/family photos, casual clothes/wedding photos, scenery, good-morning/festival greetings, memes, WhatsApp status screenshots, blank/blurry non-document photos, QR payment screenshots unrelated to medical tests.\n\n' +
  'Respond ONLY with valid JSON on a single line (no markdown):\n' +
  '{"is_medical_report":true,"category":"medical_report","brief_description":"short 4-8 word label"}'

function parseClassifierJson(rawText: string): ImageReportClassification {
  const cleaned = rawText
    .replace(/```(?:json)?/gi, '')
    .replace(/```/g, '')
    .trim()

  const jsonMatch = cleaned.match(/\{[\s\S]*\}/)
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as {
        is_medical_report?: unknown
        category?: unknown
        brief_description?: unknown
      }
      const category =
        typeof parsed.category === 'string' &&
        [
          'medical_report',
          'prescription',
          'medicine',
          'personal_photo',
          'random_image',
          'unclear',
        ].includes(parsed.category)
          ? (parsed.category as ImageReportClassification['category'])
          : 'unclear'

      const isMedicalReport =
        parsed.is_medical_report === true ||
        category === 'medical_report' ||
        category === 'prescription' ||
        category === 'medicine'

      return {
        evaluated: true,
        isMedicalReport,
        category,
        briefDescription:
          typeof parsed.brief_description === 'string'
            ? parsed.brief_description.trim().slice(0, 100)
            : undefined,
      }
    } catch {
      // fall through
    }
  }

  // Soft fallback if JSON parsing fails
  const lower = cleaned.toLowerCase()
  if (lower.includes('"is_medical_report":true') || lower.includes('"is_medical_report": true')) {
    return { evaluated: true, isMedicalReport: true, category: 'medical_report' }
  }
  if (lower.includes('"is_medical_report":false') || lower.includes('"is_medical_report": false')) {
    return { evaluated: true, isMedicalReport: false, category: 'personal_photo' }
  }
  return { evaluated: false, isMedicalReport: false, category: 'unknown' }
}

async function fetchImageBase64(args: {
  db: SupabaseClient
  accountId: string
  mediaUrl: string
  fallbackMimeType?: string | null
}): Promise<{ base64: string; mimeType: string } | null> {
  const { db, accountId, mediaUrl, fallbackMimeType } = args
  if (!mediaUrl) return null

  let fetchUrl = mediaUrl
  const headers: Record<string, string> = {}

  if (mediaUrl.startsWith('/api/whatsapp/media/')) {
    const mediaId = mediaUrl.replace('/api/whatsapp/media/', '').split('?')[0].trim()
    if (!mediaId) return null
    const creds = await loadAccountMetaCredentials(db, accountId)
    const info = await getMediaUrl({ mediaId, accessToken: creds.accessToken })
    fetchUrl = info.url
    headers.Authorization = `Bearer ${creds.accessToken}`
  } else if (!mediaUrl.startsWith('https://') && !mediaUrl.startsWith('http://')) {
    return null
  }

  const res = await fetch(fetchUrl, {
    headers,
    signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
  })
  if (!res.ok) return null

  const contentTypeHeader = res.headers.get('content-type')?.split(';')[0]?.trim()
  const mimeType =
    (contentTypeHeader && contentTypeHeader.startsWith('image/')
      ? contentTypeHeader
      : null) ||
    (fallbackMimeType && fallbackMimeType.startsWith('image/')
      ? fallbackMimeType
      : 'image/jpeg')

  const arrayBuf = await res.arrayBuffer()
  if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > MAX_IMAGE_BYTES) {
    return null
  }

  const base64 = Buffer.from(arrayBuf).toString('base64')
  return { base64, mimeType }
}

async function callVisionProvider(args: {
  config: AiConfig
  base64: string
  mimeType: string
  caption?: string | null
}): Promise<string | null> {
  const { config, base64, mimeType, caption } = args
  const userText = caption?.trim()
    ? `${VISION_CLASSIFIER_PROMPT}\nPatient caption: "${caption.trim()}"`
    : VISION_CLASSIFIER_PROMPT

  if (config.provider === 'openai') {
    const rawModel = normalizeOpenAiModel(config.model) || 'gpt-4o-mini'
    const visionModel = /gpt-4|gpt-5|o1|o3|o4/i.test(rawModel) ? rawModel : 'gpt-4o-mini'
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: visionModel,
        max_completion_tokens: 150,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: userText },
              {
                type: 'image_url',
                image_url: {
                  url: `data:${mimeType};base64,${base64}`,
                  detail: 'low',
                },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: string } }[]
    } | null
    return data?.choices?.[0]?.message?.content ?? null
  }

  if (config.provider === 'gemini') {
    let cleanModel = config.model.replace(/^models\//, '').trim()
    if (
      !cleanModel ||
      cleanModel.includes('1.5') ||
      cleanModel.includes('2.0') ||
      cleanModel.includes('2.5') ||
      cleanModel === 'gemini-flash'
    ) {
      cleanModel = 'gemini-3.8-flash'
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanModel}:generateContent?key=${encodeURIComponent(config.apiKey)}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { text: userText },
              { inline_data: { mime_type: mimeType, data: base64 } },
            ],
          },
        ],
        generationConfig: { maxOutputTokens: 150 },
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[]
    } | null
    return data?.candidates?.[0]?.content?.parts?.[0]?.text ?? null
  }

  if (config.provider === 'anthropic') {
    const supportedMime =
      mimeType === 'image/png' ||
      mimeType === 'image/gif' ||
      mimeType === 'image/webp'
        ? mimeType
        : 'image/jpeg'
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: config.model || 'claude-3-5-haiku-latest',
        max_tokens: 150,
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: supportedMime,
                  data: base64,
                },
              },
              { type: 'text', text: userText },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as {
      content?: { type?: string; text?: string }[]
    } | null
    return (
      data?.content
        ?.filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text)
        .join('') ?? null
    )
  }

  if (config.provider === 'groq') {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'meta-llama/llama-4-scout-17b-16e-instruct',
        max_tokens: 150,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: userText },
              {
                type: 'image_url',
                image_url: { url: `data:${mimeType};base64,${base64}` },
              },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
    })
    if (!res.ok) return null
    const data = (await res.json().catch(() => null)) as {
      choices?: { message?: { content?: string } }[]
    } | null
    return data?.choices?.[0]?.message?.content ?? null
  }

  return null
}

/**
 * Inspects an inbound WhatsApp image using the account's Vision-capable LLM
 * to verify whether it is a genuine medical report/prescription/scan vs a
 * personal photo, selfie, greeting, or unrelated picture.
 */
export async function classifyInboundImageReport(args: {
  config: AiConfig
  db: SupabaseClient
  accountId: string
  mediaUrl?: string | null
  mediaType?: string | null
  caption?: string | null
}): Promise<ImageReportClassification> {
  const { config, db, accountId, mediaUrl, mediaType, caption } = args
  if (!mediaUrl) {
    return { evaluated: false, isMedicalReport: false, category: 'unknown' }
  }

  try {
    const img = await fetchImageBase64({
      db,
      accountId,
      mediaUrl,
      fallbackMimeType: mediaType,
    })
    if (!img) {
      return { evaluated: false, isMedicalReport: false, category: 'unknown' }
    }

    const rawText = await callVisionProvider({
      config,
      base64: img.base64,
      mimeType: img.mimeType,
      caption,
    })
    if (!rawText) {
      return { evaluated: false, isMedicalReport: false, category: 'unknown' }
    }

    return parseClassifierJson(rawText)
  } catch (err) {
    console.warn('[ai vision] report image classification failed (failing safe):', err)
    return { evaluated: false, isMedicalReport: false, category: 'unknown' }
  }
}
