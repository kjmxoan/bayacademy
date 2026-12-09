import type { Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { flushPendingTelegramNotifications } from '@/lib/notify/telegram'
import { createManualRegistrationCore } from '@/lib/registration-manual'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const BASE_NOW = parseVnDateTime('2026-12-09', '14:00:00')
const VALID_STARTED_AT = BASE_NOW.getTime() - 10_000

const ORIGINAL_ENV = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
  TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  TELEGRAM_RETRY_DELAY_MS: process.env.TELEGRAM_RETRY_DELAY_MS,
  TELEGRAM_TIMEOUT_MS: process.env.TELEGRAM_TIMEOUT_MS,
}

function restoreTelegramEnv() {
  for (const [key, val] of Object.entries(ORIGINAL_ENV)) {
    if (val === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = val
    }
  }
}

describe('E5-11 — Telegram notifications on registration create, resubmit, and manual creation', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetRegistrationIpRateLimiter()
    restoreTelegramEnv()
    process.env.NEXT_PUBLIC_SITE_URL = 'https://bayacademy.com.vn'
    process.env.TELEGRAM_RETRY_DELAY_MS = '0'
    process.env.TELEGRAM_TIMEOUT_MS = '100'
  })

  afterEach(async () => {
    await flushPendingTelegramNotifications()
    vi.restoreAllMocks()
    restoreTelegramEnv()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedFixture() {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị E5-11' })
    const consultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên Hương',
    })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở Hà Nội', slug: 'ha-noi-e511', city: 'Hà Nội', active: true },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam <Pro> & FPV',
        slug: 'flycam-pro-e511',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const openClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'Flycam Pro · K11',
        course: course.id,
        location: location.id,
        startDate: '2027-03-10T01:00:00.000Z',
        capacity: 10,
        priceVnd: 5_900_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { admin, consultant, location, course, openClass }
  }

  it('sends 1 Telegram message on new public registration, 1 on resubmit, and 1 on manual creation without any customer PII', async () => {
    const { consultant, course, openClass } = await seedFixture()

    process.env.TELEGRAM_BOT_TOKEN = '111222:test-bot-token'
    process.env.TELEGRAM_CHAT_ID = '-100555666'

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    })

    // 1) Public new registration
    const pub1 = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.10',
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Công Khai Bảo Mật',
        phone: '0912 345 678',
        email: 'private@example.com',
        zalo: 'zalo_private_1',
        note: 'Ghi chú mật không được lên Telegram',
        consentConfirmed: true,
        honeypot: '',
        startedAt: VALID_STARTED_AT,
      },
    })
    expect(pub1.ok).toBe(true)
    if (!pub1.ok) return

    await flushPendingTelegramNotifications()
    expect(fetchSpy).toHaveBeenCalledTimes(1)

    const [url1, init1] = fetchSpy.mock.calls[0] as [string, RequestInit]
    expect(url1).toBe('https://api.telegram.org/bot111222:test-bot-token/sendMessage')
    const body1 = JSON.parse(String(init1.body)) as { chat_id: string; text: string }
    expect(body1.chat_id).toBe('-100555666')
    expect(body1.text).toContain('Phiếu đăng ký mới')
    expect(body1.text).toContain(pub1.code)
    expect(body1.text).toContain('Khóa Flycam &lt;Pro&gt; &amp; FPV')
    expect(body1.text).toContain('Flycam Pro · K11')
    expect(body1.text).toContain('Website')
    expect(body1.text).toContain('https://bayacademy.com.vn/admin/collections/registrations/')
    // Strictly zero customer PII
    expect(body1.text).not.toContain('Khách Công Khai Bảo Mật')
    expect(body1.text).not.toContain('0912345678')
    expect(body1.text).not.toContain('0912 345 678')
    expect(body1.text).not.toContain('private@example.com')
    expect(body1.text).not.toContain('zalo_private_1')
    expect(body1.text).not.toContain('Ghi chú mật')

    // 2) Public resubmit (same phone + course) -> sends 1 more message with resubmit event & same code
    const pub2 = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.10',
      now: new Date(BASE_NOW.getTime() + 60_000),
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Công Khai Bảo Mật',
        phone: '+84912345678',
        note: 'Gửi lại lần 2',
        consentConfirmed: true,
        honeypot: '',
        startedAt: BASE_NOW.getTime() + 50_000,
      },
    })
    expect(pub2.ok).toBe(true)
    if (!pub2.ok) return
    expect(pub2.code).toBe(pub1.code)

    await flushPendingTelegramNotifications()
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    const body2 = JSON.parse(String((fetchSpy.mock.calls[1] as [string, RequestInit])[1].body)) as {
      text: string
    }
    expect(body2.text).toContain('Khách gửi lại')
    expect(body2.text).toContain(pub1.code)
    expect(body2.text).not.toContain('0912345678')
    expect(body2.text).not.toContain('Gửi lại lần 2')

    // 3) Manual registration by consultant -> sends 1 message mentioning staff creator name
    const manualRes = await createManualRegistrationCore({
      payload,
      user: consultant,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Gọi Hotline Mật',
        phone: '0988777666',
        source: 'zalo',
        consentConfirmed: true,
        note: 'Ghi chú nội dung gọi điện',
      },
    })
    expect(manualRes.ok).toBe(true)
    if (!manualRes.ok) return

    await flushPendingTelegramNotifications()
    expect(fetchSpy).toHaveBeenCalledTimes(3)
    const body3 = JSON.parse(String((fetchSpy.mock.calls[2] as [string, RequestInit])[1].body)) as {
      text: string
    }
    expect(body3.text).toContain('Nhân viên Tư vấn viên Hương tạo')
    expect(body3.text).toContain(manualRes.code)
    expect(body3.text).toContain('Zalo')
    expect(body3.text).toContain(
      `https://bayacademy.com.vn/admin/collections/registrations/${manualRes.id}`,
    )
    expect(body3.text).not.toContain('Khách Gọi Hotline Mật')
    expect(body3.text).not.toContain('0988777666')
    expect(body3.text).not.toContain('Ghi chú nội dung gọi điện')

    // Duplicate manual registration is rejected before commit -> sends NO Telegram message
    const manualDup = await createManualRegistrationCore({
      payload,
      user: consultant,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Gọi Hotline Mật',
        phone: '0988777666',
        source: 'phone',
        consentConfirmed: true,
      },
    })
    expect(manualDup.ok).toBe(false)
    await flushPendingTelegramNotifications()
    expect(fetchSpy).toHaveBeenCalledTimes(3)
  })

  it('does not call fetch when Telegram env config is missing', async () => {
    const { course, openClass } = await seedFixture()

    delete process.env.TELEGRAM_BOT_TOKEN
    delete process.env.TELEGRAM_CHAT_ID

    const fetchSpy = vi.spyOn(globalThis, 'fetch')

    const res = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.20',
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Không Cấu Hình',
        phone: '0912000111',
        consentConfirmed: true,
        honeypot: '',
        startedAt: VALID_STARTED_AT,
      },
    })
    expect(res.ok).toBe(true)

    await flushPendingTelegramNotifications()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('still creates registrations normally when Telegram fails (network error / 500 / timeout)', async () => {
    const { consultant, course, openClass } = await seedFixture()

    process.env.TELEGRAM_BOT_TOKEN = '111222:test-bot-token'
    process.env.TELEGRAM_CHAT_ID = '-100555666'
    process.env.TELEGRAM_TIMEOUT_MS = '30'
    process.env.TELEGRAM_RETRY_DELAY_MS = '0'

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // Case A: Network rejection
    const fetchErrSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockRejectedValue(new TypeError('fetch failed'))

    const pubRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.30',
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Lỗi Mạng',
        phone: '0912000222',
        consentConfirmed: true,
        honeypot: '',
        startedAt: VALID_STARTED_AT,
      },
    })
    expect(pubRes.ok).toBe(true)
    await flushPendingTelegramNotifications()
    // 1 initial + 2 retries = 3 calls
    expect(fetchErrSpy).toHaveBeenCalledTimes(3)
    expect(warnSpy).toHaveBeenCalled()

    // Case B: Hung request hitting AbortController timeout
    fetchErrSpy.mockImplementation((_url, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('Aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })
    })

    const manualRes = await createManualRegistrationCore({
      payload,
      user: consultant,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Timeout Telegram',
        phone: '0912000333',
        source: 'phone',
        consentConfirmed: true,
      },
    })
    expect(manualRes.ok).toBe(true)
    await flushPendingTelegramNotifications()

    const total = await payload.count({ collection: 'registrations', overrideAccess: true })
    expect(total.totalDocs).toBe(2)

    // Ensure no customer PII or bot token was ever written to console.warn
    for (const call of warnSpy.mock.calls) {
      const msg = String(call[0] ?? '')
      expect(msg).not.toContain('0912000222')
      expect(msg).not.toContain('0912000333')
      expect(msg).not.toContain('Khách Lỗi Mạng')
      expect(msg).not.toContain('test-bot-token')
    }
  })
})
