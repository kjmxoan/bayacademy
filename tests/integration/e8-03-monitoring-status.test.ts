import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { getLastTelegramDelivery, resetLastTelegramDelivery } from '@/lib/notify/telegram'
import { resetTelegramTestRateLimiter } from '@/lib/system-status'
import {
  createSystemStatusGetHandler,
  createTelegramTestPostHandler,
} from '@/lib/system-status-handlers'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
let tempDir: string

async function loginAs(email: string, password: string): Promise<string> {
  const result = await payload.login({
    collection: 'users',
    data: { email, password },
  })
  if (!result.token) {
    throw new Error(`Expected JWT token for ${email}`)
  }
  return `JWT ${result.token}`
}

function writeSampleStateFiles(
  dir: string,
  nowIso: string,
): {
  backupPath: string
  systemPath: string
} {
  const backupPath = path.join(dir, 'backup-status.json')
  const systemPath = path.join(dir, 'system-status.json')

  fs.writeFileSync(
    backupPath,
    JSON.stringify({
      schemaVersion: 1,
      status: 'success',
      lastRunAt: nowIso,
      lastSuccessAt: nowIso,
      backupName: 'bay-20261210-0200-abc1234',
      sizeBytes: 12_582_912,
      sha256: 'a'.repeat(64),
      durationSeconds: 18,
      remoteRetained: 14,
      localRetained: 2,
      error: null,
    }),
    'utf8',
  )

  fs.writeFileSync(
    systemPath,
    JSON.stringify({
      schemaVersion: 1,
      checkedAt: nowIso,
      overallStatus: 'ok',
      checks: {
        apiHealth: {
          status: 'ok',
          httpStatus: 200,
          db: 'ok',
          sha: '0123456789abcdef0123456789abcdef01234567',
          latencyMs: 25,
          message: 'HTTP 200 (db=ok)',
        },
        containers: {
          status: 'ok',
          app: { status: 'running', restarts: 0, health: 'healthy' },
          db: { status: 'running', restarts: 0, health: 'healthy' },
          caddy: { status: 'running', restarts: 0, health: 'none' },
          message: 'Tất cả container đang hoạt động ổn định',
        },
        disk: {
          status: 'ok',
          mount: '/srv/bay',
          usedPercent: 34,
          usedGb: 20.4,
          totalGb: 60.0,
          availGb: 39.6,
          message: 'Ổ đĩa dùng 34% (còn 39.6 GB)',
        },
        memory: {
          status: 'ok',
          ramUsedPercent: 51,
          ramUsedMb: 1020,
          ramTotalMb: 2000,
          swapUsedPercent: 4,
          swapUsedMb: 80,
          swapTotalMb: 2048,
          message: 'RAM 51% (1020/2000 MB), Swap 4% (80/2048 MB)',
        },
        backup: {
          status: 'ok',
          lastStatus: 'success',
          ageHours: 2.5,
          lastSuccessAt: nowIso,
          message: 'Sao lưu thành công gần nhất cách đây 2.5 giờ',
        },
        originCert: {
          status: 'ok',
          daysRemaining: 4500,
          expiresAt: '2039-04-01T00:00:00Z',
          message: 'Chứng chỉ Origin còn 4500 ngày',
        },
      },
    }),
    'utf8',
  )

  return { backupPath, systemPath }
}

describe('E8-03 — Admin System Status & Telegram Test APIs (RBAC, redaction, rate limit)', () => {
  const password = 'BayAcademy!2026#E803'

  beforeAll(async () => {
    payload = await initTestPayload()
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bay-e803-int-'))
  })

  beforeEach(async () => {
    resetTelegramTestRateLimiter()
    resetLastTelegramDelivery()
    await resetDatabase(payload)
  })

  afterEach(() => {
    resetTelegramTestRateLimiter()
    resetLastTelegramDelivery()
  })

  afterAll(async () => {
    if (tempDir) {
      fs.rmSync(tempDir, { recursive: true, force: true })
    }
    if (payload) {
      await destroyTestPayload(payload)
    }
  })

  it('GET /api/admin/system-status returns 401 for guests, 403 for editor & consultant, and 200 redacted snapshot for admin', async () => {
    const admin = await createUser(payload, {
      email: 'admin-e803@bayacademy.test',
      password,
      roles: ['admin'],
      name: 'Quản trị E8-03',
    })
    const editor = await createUser(payload, {
      email: 'editor-e803@bayacademy.test',
      password,
      roles: ['editor'],
      name: 'Biên tập E8-03',
    })
    const consultant = await createUser(payload, {
      email: 'consultant-e803@bayacademy.test',
      password,
      roles: ['consultant'],
      name: 'Tư vấn E8-03',
    })

    // Configure SiteSettings with bank account number & contacts
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: 'BAY Academy',
        contact: {
          hotline: '0909 111 222',
          email: 'info@bayacademy.com.vn',
          zaloUrl: 'https://zalo.me/0909111222',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '102030405060',
          accountName: 'HOC VIEN BAY ACADEMY',
        },
      },
      overrideAccess: true,
    })

    const fixedNow = new Date('2026-12-10T06:00:00.000Z')
    const { backupPath, systemPath } = writeSampleStateFiles(tempDir, '2026-12-10T05:50:00.000Z')

    const statusHandler = createSystemStatusGetHandler({
      getPayloadInstance: async () => payload,
      loadOptions: {
        now: fixedNow,
        backupStatusFilePath: backupPath,
        systemStatusFilePath: systemPath,
        env: {
          GIT_SHA: '0123456789abcdef0123456789abcdef01234567',
          BUILD_TIME: '2026-12-10T04:00:00Z',
          TELEGRAM_BOT_TOKEN: '999888:SUPER_SECRET_INTEGRATION_TOKEN',
          TELEGRAM_CHAT_ID: '-100999888777',
          BACKUP_S3_ENDPOINT: 'https://integration-secret.r2.cloudflarestorage.com',
          BACKUP_S3_BUCKET: 'bayacademy-int-secret-bucket',
          BACKUP_S3_ACCESS_KEY: 'AKIA_INTEGRATION_ACCESS_KEY',
          BACKUP_S3_SECRET_KEY: 'INTEGRATION_S3_SECRET_VALUE',
          BACKUP_AGE_RECIPIENT: 'age1integrationpublickeyexample123456',
        },
      },
    })

    // 1. Unauthenticated -> 401
    const guestRes = await statusHandler(new Request('http://localhost/api/admin/system-status'))
    expect(guestRes.status).toBe(401)
    expect(await guestRes.text()).not.toContain('overviewCards')

    // 2. Editor -> 403
    const editorAuth = await loginAs(editor.email, password)
    const editorRes = await statusHandler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: editorAuth },
      }),
    )
    expect(editorRes.status).toBe(403)
    const editorBody = (await editorRes.json()) as { code?: string }
    expect(editorBody.code).toBe('FORBIDDEN')

    // 3. Consultant -> 403
    const consultantAuth = await loginAs(consultant.email, password)
    const consultantRes = await statusHandler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: consultantAuth },
      }),
    )
    expect(consultantRes.status).toBe(403)
    const consultantBody = (await consultantRes.json()) as { code?: string }
    expect(consultantBody.code).toBe('FORBIDDEN')

    // 4. Admin -> 200 with 4 overview cards, 4 groups, and ZERO leaked secrets/account numbers/paths
    const adminAuth = await loginAs(admin.email, password)
    const adminRes = await statusHandler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: adminAuth },
      }),
    )
    expect(adminRes.status).toBe(200)
    expect(adminRes.headers.get('cache-control')).toContain('no-store')

    const rawText = await adminRes.text()
    expect(rawText).not.toContain('102030405060')
    expect(rawText).not.toContain('SUPER_SECRET_INTEGRATION_TOKEN')
    expect(rawText).not.toContain('-100999888777')
    expect(rawText).not.toContain('AKIA_INTEGRATION_ACCESS_KEY')
    expect(rawText).not.toContain('INTEGRATION_S3_SECRET_VALUE')
    expect(rawText).not.toContain('age1integrationpublickeyexample123456')
    expect(rawText).not.toContain(backupPath)
    expect(rawText).not.toContain(systemPath)

    const snapshot = JSON.parse(rawText) as {
      banner: unknown
      overviewCards: Array<{ id: string; status: string }>
      integrationGroups: Array<{
        id: string
        items: Array<{ id: string; status: string }>
      }>
    }
    expect(snapshot.banner).toBeNull()
    expect(snapshot.overviewCards.map((c) => c.id)).toEqual([
      'website',
      'database',
      'backup',
      'server',
    ])
    for (const card of snapshot.overviewCards) {
      expect(card.status).toBe('ok')
    }
    expect(snapshot.integrationGroups.map((g) => g.id)).toEqual([
      'internal_notifications',
      'payment_and_contact',
      'server_and_backup',
      'recommended_connections',
    ])

    const paymentGroup = snapshot.integrationGroups.find((g) => g.id === 'payment_and_contact')
    expect(paymentGroup?.items.find((i) => i.id === 'vietqr_bank')?.status).toBe('ok')
    expect(paymentGroup?.items.find((i) => i.id === 'site_contact')?.status).toBe('ok')

    // 5. Missing state files -> still 200 and gracefully displays "Chưa có dữ liệu"
    const missingHandler = createSystemStatusGetHandler({
      getPayloadInstance: async () => payload,
      loadOptions: {
        now: fixedNow,
        backupStatusFilePath: path.join(tempDir, 'nonexistent-backup.json'),
        systemStatusFilePath: path.join(tempDir, 'nonexistent-system.json'),
        env: {},
      },
    })
    const missingRes = await missingHandler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: adminAuth },
      }),
    )
    expect(missingRes.status).toBe(200)
    const missingBody = await missingRes.text()
    expect(missingBody).toContain('Chưa có dữ liệu')
  })

  it('POST /api/admin/system-status/telegram-test blocks non-admins (401/403), mocks Telegram send for admin (200), enforces 1 req/min (429), and handles send failures (502)', async () => {
    const admin = await createUser(payload, {
      email: 'admin-tg-e803@bayacademy.test',
      password,
      roles: ['admin'],
      name: 'Quản trị TG',
    })
    const editor = await createUser(payload, {
      email: 'editor-tg-e803@bayacademy.test',
      password,
      roles: ['editor'],
      name: 'Biên tập TG',
    })
    const consultant = await createUser(payload, {
      email: 'consultant-tg-e803@bayacademy.test',
      password,
      roles: ['consultant'],
      name: 'Tư vấn TG',
    })

    let currentNowMs = Date.parse('2026-12-10T07:00:00.000Z')
    const mockFetch = vi.fn<typeof fetch>(async () => {
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    const tgHandler = createTelegramTestPostHandler({
      getPayloadInstance: async () => payload,
      token: '777111:MOCK_BOT_SECRET_TOKEN',
      chatId: '-100777111222',
      fetchImpl: mockFetch,
      now: () => new Date(currentNowMs),
    })

    // 1. Unauthenticated -> 401
    const guestRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', { method: 'POST' }),
    )
    expect(guestRes.status).toBe(401)
    expect(mockFetch).not.toHaveBeenCalled()

    // 2. Editor -> 403
    const editorAuth = await loginAs(editor.email, password)
    const editorRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: editorAuth },
      }),
    )
    expect(editorRes.status).toBe(403)
    expect(mockFetch).not.toHaveBeenCalled()

    // 3. Consultant -> 403
    const consultantAuth = await loginAs(consultant.email, password)
    const consultantRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: consultantAuth },
      }),
    )
    expect(consultantRes.status).toBe(403)
    expect(mockFetch).not.toHaveBeenCalled()

    // 4. Admin -> 200 on first attempt, sends fixed PII-free Vietnamese message via mocked fetch
    const adminAuth = await loginAs(admin.email, password)
    const okRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: adminAuth },
      }),
    )
    expect(okRes.status).toBe(200)
    const okBody = (await okRes.json()) as { ok: boolean; sentAt: string; sentAtVn: string }
    expect(okBody.ok).toBe(true)
    expect(okBody.sentAt).toBe('2026-12-10T07:00:00.000Z')
    expect(okBody.sentAtVn).toContain('10/12/2026')
    expect(mockFetch).toHaveBeenCalledTimes(1)

    const [calledUrl, calledInit] = mockFetch.mock.calls[0]!
    expect(String(calledUrl)).toBe(
      'https://api.telegram.org/bot777111:MOCK_BOT_SECRET_TOKEN/sendMessage',
    )
    const sentPayload = JSON.parse(String(calledInit?.body ?? '{}')) as {
      chat_id: string
      text: string
    }
    expect(sentPayload.chat_id).toBe('-100777111222')
    expect(sentPayload.text).toContain('Tin nhắn kiểm tra kết nối')
    expect(sentPayload.text).toContain('không chứa dữ liệu khách hàng')
    expect(getLastTelegramDelivery()?.ok).toBe(true)

    // 5. Immediate 2nd call within 60 seconds -> 429 RATE_LIMITED with Retry-After
    currentNowMs += 15_000
    const limitedRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: adminAuth },
      }),
    )
    expect(limitedRes.status).toBe(429)
    expect(Number(limitedRes.headers.get('retry-after'))).toBeGreaterThanOrEqual(40)
    const limitedBody = (await limitedRes.json()) as { ok: boolean; code: string }
    expect(limitedBody.ok).toBe(false)
    expect(limitedBody.code).toBe('RATE_LIMITED')
    expect(mockFetch).toHaveBeenCalledTimes(1)

    // 6. After 60 seconds, mock Telegram failure -> 502 without leaking bot token
    currentNowMs += 50_000
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, description: 'Bad Request: chat not found' }), {
        status: 400,
      }),
    )
    const failRes = await tgHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: adminAuth },
      }),
    )
    expect(failRes.status).toBe(502)
    const failText = await failRes.text()
    expect(failText).not.toContain('MOCK_BOT_SECRET_TOKEN')
    expect(getLastTelegramDelivery()?.ok).toBe(false)

    // 7. Unconfigured Telegram returns 400 TELEGRAM_NOT_CONFIGURED
    const unconfiguredHandler = createTelegramTestPostHandler({
      getPayloadInstance: async () => payload,
      token: '',
      chatId: '',
      fetchImpl: mockFetch,
    })
    const unconfRes = await unconfiguredHandler(
      new Request('http://localhost/api/admin/system-status/telegram-test', {
        method: 'POST',
        headers: { Authorization: adminAuth },
      }),
    )
    expect(unconfRes.status).toBe(400)
    const unconfBody = (await unconfRes.json()) as { code: string }
    expect(unconfBody.code).toBe('TELEGRAM_NOT_CONFIGURED')
  })
})
