import type { Migration } from 'payload'

import { assertProductionEnv } from '@/lib/production-env'

/**
 * Next.js server startup hook:
 * 1. Fails fast when required production environment variables are missing/invalid (E8-01).
 * 2. When invoked with `BAY_RUN_MIGRATIONS_ONLY=1` (one-off deploy container), runs Payload
 *    migrations against PostgreSQL and closes the pool cleanly; any error aborts with non-zero exit.
 * 3. On normal boot, warms Payload CMS & PostgreSQL connection pool so the first visitor avoids
 *    cold-start initialization latency.
 */
export async function register(): Promise<void> {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  ) {
    return
  }

  // Fail fast before accepting any traffic when production config is invalid.
  assertProductionEnv()

  if (!process.env.DATABASE_URI?.trim()) {
    return
  }

  if (process.env.BAY_RUN_MIGRATIONS_ONLY === '1') {
    process.env.PAYLOAD_MIGRATING = 'true'
    const [{ getPayload }, { default: config }] = await Promise.all([
      import('payload'),
      import('@/payload.config'),
    ])
    const payload = await getPayload({ config })
    try {
      // In NODE_ENV=production, postgresAdapter.connect() already applies `prodMigrations`.
      // Invoke migrate() explicitly when NODE_ENV differs so the runner works in all modes.
      if (process.env.NODE_ENV !== 'production') {
        const prodMigrations = payload.db.prodMigrations as unknown as Migration[] | undefined
        await payload.db.migrate(prodMigrations ? { migrations: prodMigrations } : undefined)
      }
    } finally {
      await payload.destroy()
    }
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
