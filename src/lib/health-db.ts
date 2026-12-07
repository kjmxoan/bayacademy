import { Pool } from 'pg'

import { HEALTH_TIMEOUT_MS, queryPostgresSelectOne } from './health'

interface HealthPoolCache {
  pool: Pool
  connectionString: string
}

const globalForHealth = globalThis as typeof globalThis & {
  __bayHealthPool?: HealthPoolCache
}

function getHealthPool(connectionString: string): Pool {
  const existing = globalForHealth.__bayHealthPool
  if (existing && existing.connectionString === connectionString) {
    return existing.pool
  }

  if (existing) {
    void existing.pool.end().catch(() => {})
  }

  const pool = new Pool({
    connectionString,
    max: 2,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: HEALTH_TIMEOUT_MS,
    query_timeout: HEALTH_TIMEOUT_MS,
  })
  pool.on('error', () => {
    // Prevent unhandled pool error events when Postgres restarts
  })

  globalForHealth.__bayHealthPool = { pool, connectionString }
  return pool
}

export async function closeHealthPool(): Promise<void> {
  const existing = globalForHealth.__bayHealthPool
  if (existing) {
    globalForHealth.__bayHealthPool = undefined
    await existing.pool.end()
  }
}

export async function checkPostgresHealth(): Promise<void> {
  const connectionString = process.env.DATABASE_URI?.trim()
  if (!connectionString) {
    throw new Error('DATABASE_URI_MISSING')
  }

  const pool = getHealthPool(connectionString)
  await queryPostgresSelectOne(pool)
}
