import fs from 'node:fs'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { createHealthHandler, HEALTH_TIMEOUT_MS, resolveAppVersion } from '@/lib/health'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

describe('E0-07 — /api/health handler (AC-OPS-01)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('AC-OPS-01: returns 200 with status, db, version, UTC time, and Cache-Control: no-store when DB check succeeds', async () => {
    const fixedNow = new Date('2026-12-07T08:00:00.000Z')
    const checkDb = vi.fn().mockResolvedValue(undefined)
    const handler = createHealthHandler({
      checkDb,
      now: () => fixedNow,
      getVersion: () => 'abc1234',
    })

    const response = await handler()

    expect(checkDb).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      status: 'ok',
      db: 'ok',
      version: 'abc1234',
      time: '2026-12-07T08:00:00.000Z',
    })
  })

  it('AC-OPS-01: returns 503 with { status: "error", db: "error" } and leaks no sensitive details when DB fails', async () => {
    const checkDb = vi
      .fn()
      .mockRejectedValue(
        new Error('connection failed for postgres://bay:super_secret_pw@db:5432/bay'),
      )
    const handler = createHealthHandler({ checkDb })

    const response = await handler()
    const rawBody = await response.text()
    const parsed = JSON.parse(rawBody) as Record<string, unknown>

    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(parsed).toEqual({
      status: 'error',
      db: 'error',
    })
    expect(rawBody).not.toContain('postgres://')
    expect(rawBody).not.toContain('super_secret_pw')
    expect(rawBody).not.toContain('stack')
  })

  it('AC-OPS-01: returns 503 when DB check exceeds the 2000ms timeout', async () => {
    vi.useFakeTimers()
    expect(HEALTH_TIMEOUT_MS).toBe(2000)

    const hangingCheckDb = vi.fn(() => new Promise<void>(() => {}))
    const handler = createHealthHandler({
      checkDb: hangingCheckDb,
      timeoutMs: HEALTH_TIMEOUT_MS,
    })

    const responsePromise = handler()
    await vi.advanceTimersByTimeAsync(HEALTH_TIMEOUT_MS)
    const response = await responsePromise

    expect(response.status).toBe(503)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(await response.json()).toEqual({
      status: 'error',
      db: 'error',
    })
  })

  it('resolves version from GIT_SHA/APP_VERSION and falls back to package.json version', () => {
    expect(resolveAppVersion({ GIT_SHA: '9dfc05c' })).toBe('9dfc05c')
    expect(resolveAppVersion({ APP_VERSION: '1.2.3', GIT_SHA: '9dfc05c' })).toBe('1.2.3')
    expect(resolveAppVersion({ GITHUB_SHA: 'abcdef1234567890' })).toBe('abcdef1234567890')
    expect(resolveAppVersion({})).toMatch(/^\d+\.\d+\.\d+/)
  })

  it('ensures Dockerfile and docker-compose.prod.yml healthchecks target /api/health', () => {
    const dockerfile = fs.readFileSync(path.join(ROOT_DIR, 'Dockerfile'), 'utf8')
    const prodCompose = fs.readFileSync(path.join(ROOT_DIR, 'docker-compose.prod.yml'), 'utf8')

    expect(dockerfile).toContain('http://127.0.0.1:3000/api/health')
    expect(prodCompose).toContain('http://127.0.0.1:3000/api/health')
  })
})
