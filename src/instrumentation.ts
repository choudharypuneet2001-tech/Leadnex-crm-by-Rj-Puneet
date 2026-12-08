/**
 * Next.js server startup hook (runs once in persistent Node runtime on Railway).
 * Uses strict `NEXT_RUNTIME === 'nodejs'` branching so Edge bundling ignores Node modules.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node')
  }
}
