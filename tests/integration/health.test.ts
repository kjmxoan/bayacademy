import { Pool } from 'pg'
import { afterAll, describe, expect, it } from 'vitest'

import { GET } from '@/app/api/health/route'
import { createHealthHandler, queryPostgresSelectOne } from '@/lib/health'
import { closeHealthPool } from '@/lib/health-db'

describe('E0-07 — /api/health integration with real PostgreSQL (AC-OPS-01)', () => {
  afterAll(async () => {
    await closeHealthPool()
  })

  it('AC-OPS-01: GET /api/health returns 200 with real PostgreSQL SELECT 1 and Cache-Control: no-store', async () => {
    const response = await GET()
    const body = (await response.json()) as {
      status: string
      db: string
      version: string
      sha: string
      buildTime: string
      time: string
    }

    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(body.status).toBe('ok')
    expect(body.db).toBe('ok')
    expect(body.version.length).toBeGreaterThan(0)
    expect(body.sha.length).toBeGreaterThan(0)
    expect(body.buildTime.length).toBeGreaterThan(0)
    expect(body.time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })

  it('AC-OPS-01: returns 503 without leaking connection details when PostgreSQL is unreachable', async () => {
    const unreachablePool = new Pool({
      connectionString: 'postgres://bay:super_secret_pw@127.0.0.1:1/bay_unreachable',
      max: 1,
      connectionTimeoutMillis: 500,
    })

    try {
      const handler = createHealthHandler({
        checkDb: () => queryPostgresSelectOne(unreachablePool),
        timeoutMs: 1000,
      })

      const response = await handler()
      const rawBody = await response.text()

      expect(response.status).toBe(503)
      expect(response.headers.get('cache-control')).toBe('no-store')
      expect(JSON.parse(rawBody)).toEqual({
        status: 'error',
        db: 'error',
      })
      expect(rawBody).not.toContain('postgres://')
      expect(rawBody).not.toContain('super_secret_pw')
      expect(rawBody).not.toContain('127.0.0.1')
    } finally {
      await unreachablePool.end()
    }
  })
})
