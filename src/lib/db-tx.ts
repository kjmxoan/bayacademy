import type { Payload } from 'payload'

export interface DrizzleTxDb {
  execute: (query: unknown) => Promise<unknown>
}

interface DrizzleSessionLike {
  db?: {
    execute?: (query: unknown) => Promise<unknown>
  }
}

export class DbTransactionUnavailableError extends Error {
  readonly code = 'LOCK_UNAVAILABLE' as const

  constructor(
    message = 'Không thể truy cập kết nối transaction PostgreSQL từ Payload DB adapter.',
  ) {
    super(message)
    this.name = 'DbTransactionUnavailableError'
  }
}

/**
 * Retrieves the raw Drizzle transactional connection (`db.execute`) bound to an active
 * Payload transaction ID.
 *
 * IMPORTANT — Internal Payload Adapter Dependency:
 * This helper relies on `@payloadcms/db-postgres`'s internal `payload.db.sessions` map
 * (`payload.db.sessions[String(transactionID)].db.execute`). It is NOT part of Payload's
 * public typed API and could break on future Payload or Drizzle upgrades.
 *
 * Fail-closed invariant:
 * Any locking or transactional seat-count path MUST fail closed when this returns `undefined`
 * (never silently skip locks or fall back to unlocked queries). Guarded on CI by the canary
 * integration test in `tests/integration/e5-05-seat-hold.test.ts` (`SELECT 1`).
 */
export function getTxDb(payload: Payload, transactionID: string | number): DrizzleTxDb | undefined {
  const dbAdapter = payload.db as unknown as {
    sessions?: Record<string, DrizzleSessionLike>
  }
  const txDb = dbAdapter.sessions?.[String(transactionID)]?.db
  if (!txDb || typeof txDb.execute !== 'function') {
    return undefined
  }
  return txDb as DrizzleTxDb
}

/**
 * Fail-closed wrapper around `getTxDb`: throws `DbTransactionUnavailableError` when the
 * active transaction's Drizzle `execute` handle cannot be retrieved.
 */
export function requireTxDb(payload: Payload, transactionID: string | number): DrizzleTxDb {
  const txDb = getTxDb(payload, transactionID)
  if (!txDb) {
    throw new DbTransactionUnavailableError()
  }
  return txDb
}
