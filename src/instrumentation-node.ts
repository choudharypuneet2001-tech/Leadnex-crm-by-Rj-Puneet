import { runPendingAdFollowups } from '@/lib/ai/ad-followup'

const SWEEP_INTERVAL_MS = 5 * 60 * 1000 // every 5 minutes

declare global {
  var __gynocciAdFollowupTimer: ReturnType<typeof setInterval> | undefined
}

if (process.env.NODE_ENV !== 'test' && !globalThis.__gynocciAdFollowupTimer) {
  const timer = setInterval(() => {
    void runPendingAdFollowups().catch((err) => {
      console.error('[instrumentation] ad-followup sweep error:', err)
    })
  }, SWEEP_INTERVAL_MS)

  if (typeof timer.unref === 'function') {
    timer.unref()
  }
  globalThis.__gynocciAdFollowupTimer = timer
}
