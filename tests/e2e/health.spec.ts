import { expect, test } from '@playwright/test'

test.describe('Health endpoint (AC-OPS-01)', () => {
  test('AC-OPS-01: GET /api/health returns 200 with ok status, db ok, version, UTC time, and no-store header', async ({
    request,
  }) => {
    const response = await request.get('/api/health')

    expect(response.status()).toBe(200)
    expect(response.headers()['cache-control']).toBe('no-store')

    const body = (await response.json()) as {
      status: string
      db: string
      version: string
      time: string
    }

    expect(body.status).toBe('ok')
    expect(body.db).toBe('ok')
    expect(typeof body.version).toBe('string')
    expect(body.version.length).toBeGreaterThan(0)
    expect(body.time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  })
})
