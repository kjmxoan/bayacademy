import { getPayload, type Payload } from 'payload'

import config from '@/payload.config'

interface PgPoolLike {
  query: (text: string) => Promise<{ rows?: Array<{ tablename: string }> }>
}

export async function initTestPayload(): Promise<Payload> {
  const payloadConfig = await config
  return getPayload({ config: payloadConfig })
}

export async function resetDatabase(payload: Payload): Promise<void> {
  const db = payload.db as { pool?: PgPoolLike }
  if (!db.pool) {
    throw new Error('Expected PostgreSQL pool to be initialized on payload.db')
  }

  const result = await db.pool.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'payload_migrations'`,
  )
  const tableNames = (result.rows ?? [])
    .map((row) => row.tablename)
    .filter((name) => /^[a-zA-Z0-9_]+$/.test(name))

  if (tableNames.length === 0) {
    return
  }

  const quoted = tableNames.map((name) => `"${name}"`).join(', ')
  await db.pool.query(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`)
}

export async function destroyTestPayload(payload: Payload | undefined): Promise<void> {
  if (payload) {
    await payload.destroy()
  }
}
