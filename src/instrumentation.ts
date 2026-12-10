/**
 * Next.js server startup hook: warms Payload CMS & PostgreSQL connection pool once when the
 * Node.js runtime boots so the very first public visitor never pays cold-start initialization
 * latency (~600ms TTFB spike). Skipped during `next build` and Edge runtimes.
 */
export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NEXT_PHASE === 'phase-production-build' ||
    !process.env.DATABASE_URI?.trim()
  ) {
    return
  }

  try {
    const [{ getPayload }, { default: config }] = await Promise.all([
      import('payload'),
      import('@/payload.config'),
    ])
    await getPayload({ config })
  } catch {
    // Non-fatal: individual routes retry on demand if DB is still starting up
  }
}
