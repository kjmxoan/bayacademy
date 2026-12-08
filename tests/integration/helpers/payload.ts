import { getPayload, type Payload } from 'payload'

import { invalidateRedirectsCache } from '@/lib/redirects-db'
import config from '@/payload.config'

interface PgQueryResult {
  rows?: Array<{ tablename?: string; name?: string }>
}

interface PgPoolLike {
  query: (text: string) => Promise<PgQueryResult>
}

export function extractDatabaseName(databaseUri: string | undefined): string | undefined {
  if (!databaseUri) {
    return undefined
  }
  try {
    const parsed = new URL(databaseUri)
    const dbName = parsed.pathname.replace(/^\//, '').trim()
    return dbName || undefined
  } catch {
    return undefined
  }
}

export function assertSafeTestDatabase(
  dbName: string | undefined,
  env: Record<string, string | undefined> = process.env,
): void {
  if (env.GITHUB_ACTIONS === 'true') {
    return
  }

  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to reset database "${dbName ?? '(unknown)'}": database name must end with "_test" when GITHUB_ACTIONS is not "true".`,
    )
  }
}

export async function initTestPayload(): Promise<Payload> {
  const payloadConfig = await config
  return getPayload({ config: payloadConfig })
}

export async function resetDatabase(payload: Payload): Promise<void> {
  assertSafeTestDatabase(extractDatabaseName(process.env.DATABASE_URI))

  const db = payload.db as { pool?: PgPoolLike }
  if (!db.pool) {
    throw new Error('Expected PostgreSQL pool to be initialized on payload.db')
  }

  const currentDbResult = await db.pool.query('SELECT current_database() AS name')
  const connectedDbName = currentDbResult.rows?.[0]?.name
  assertSafeTestDatabase(connectedDbName)

  const result = await db.pool.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'payload_migrations'`,
  )
  const tableNames = (result.rows ?? [])
    .map((row) => row.tablename)
    .filter((name): name is string => typeof name === 'string' && /^[a-zA-Z0-9_]+$/.test(name))

  if (tableNames.length === 0) {
    return
  }

  const quoted = tableNames.map((name) => `"${name}"`).join(', ')
  await db.pool.query(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`)
  invalidateRedirectsCache()
}

export async function destroyTestPayload(payload: Payload | undefined): Promise<void> {
  if (payload) {
    await payload.destroy()
  }
}
