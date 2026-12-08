import { describe, expect, it } from 'vitest'

import {
  buildUpcomingMonthOptions,
  createPublicRegistrationSchema,
  evaluateAntiSpamSignals,
  extractClientIp,
  getVnDayStartUtcIso,
  IP_RATE_LIMIT_MAX,
  IP_RATE_LIMIT_WINDOW_MS,
  MIN_FORM_FILL_MS,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import { parseVnDateTime } from '@/lib/time'

const NOW = parseVnDateTime('2026-12-08', '15:00:00')

describe('E5-02 — Public registration Zod schema, AC-REG-02 phone normalization, anti-spam & rate limiting', () => {
  it('AC-REG-02: validates and normalizes Vietnamese mobile phone numbers to 0xxxxxxxxx', () => {
    const schema = createPublicRegistrationSchema(NOW)

    const variants = [
      '+84 912 345 678',
      '84912345678',
      '0084912345678',
      '0912-345-678',
      '  0912.345.678  ',
      '(0912) 345 678',
    ]

    for (const phone of variants) {
      const result = schema.safeParse({
        type: 'class',
        courseId: 10,
        classId: 25,
        fullName: 'Nguyễn Văn An',
        phone,
        email: '',
        zalo: '',
        note: '',
        consentConfirmed: true,
      })
      expect(result.success).toBe(true)
      if (result.success) {
        expect(result.data.phone).toBe('0912345678')
        expect(result.data.email).toBeUndefined()
        expect(result.data.zalo).toBeUndefined()
        expect(result.data.note).toBeUndefined()
      }
    }

    const invalidPhones = [
      '',
      '0123456789',
      '0241234567',
      '091234567',
      '09123456789',
      '+1 415 555 2671',
      'abc0912345678',
    ]

    for (const phone of invalidPhones) {
      const result = schema.safeParse({
        type: 'class',
        courseId: 10,
        classId: 25,
        fullName: 'Nguyễn Văn An',
        phone,
        consentConfirmed: true,
      })
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues.some((issue) => issue.path[0] === 'phone')).toBe(true)
      }
    }
  })

  it('AC-REG-03 & BR-REG-01: enforces required consent, name length, email format, classId for class type, and non-past VN preferredMonth', () => {
    const schema = createPublicRegistrationSchema(NOW)

    // Missing consent -> fails on consentConfirmed
    const noConsent = schema.safeParse({
      type: 'class',
      courseId: '10',
      classId: '25',
      fullName: 'Nguyễn Văn An',
      phone: '0912345678',
      consentConfirmed: false,
    })
    expect(noConsent.success).toBe(false)
    if (!noConsent.success) {
      expect(noConsent.error.issues.some((issue) => issue.path[0] === 'consentConfirmed')).toBe(
        true,
      )
    }

    // Missing classId when type === 'class' -> fails on classId
    const missingClass = schema.safeParse({
      type: 'class',
      courseId: 10,
      fullName: 'Nguyễn Văn An',
      phone: '0912345678',
      consentConfirmed: true,
    })
    expect(missingClass.success).toBe(false)
    if (!missingClass.success) {
      expect(missingClass.error.issues.some((issue) => issue.path[0] === 'classId')).toBe(true)
    }

    // Waitlist with valid current/future VN month, location, slot, email & note -> passes
    const validWaitlist = schema.safeParse({
      type: 'waitlist',
      courseId: '10',
      fullName: '  Lê Thu Hà  ',
      phone: '+84 987 654 321',
      email: 'thuha@example.com',
      zalo: '0987654321',
      preferredLocationId: '3',
      preferredMonth: '2026-12',
      preferredSlot: 'weekend',
      note: 'Muốn học cuối tuần tại Đà Nẵng.',
      consentConfirmed: true,
    })
    expect(validWaitlist.success).toBe(true)
    if (validWaitlist.success) {
      expect(validWaitlist.data.courseId).toBe(10)
      expect(validWaitlist.data.preferredLocationId).toBe(3)
      expect(validWaitlist.data.fullName).toBe('Lê Thu Hà')
      expect(validWaitlist.data.phone).toBe('0987654321')
    }

    // Past VN month (2026-11 when NOW is 2026-12) -> rejected
    const pastMonth = schema.safeParse({
      type: 'waitlist',
      courseId: 10,
      fullName: 'Lê Thu Hà',
      phone: '0987654321',
      preferredMonth: '2026-11',
      consentConfirmed: true,
    })
    expect(pastMonth.success).toBe(false)
    if (!pastMonth.success) {
      expect(pastMonth.error.issues.some((issue) => issue.path[0] === 'preferredMonth')).toBe(true)
    }

    // Short name, bad email, over-long note -> rejected on respective fields
    const badFields = schema.safeParse({
      type: 'waitlist',
      courseId: 10,
      fullName: 'A',
      phone: '0987654321',
      email: 'not-an-email',
      note: 'x'.repeat(1001),
      consentConfirmed: true,
    })
    expect(badFields.success).toBe(false)
    if (!badFields.success) {
      const paths = badFields.error.issues.map((issue) => issue.path[0])
      expect(paths).toContain('fullName')
      expect(paths).toContain('email')
      expect(paths).toContain('note')
    }
  })

  it('evaluates honeypot and 3-second minimum fill time anti-spam signals', () => {
    const nowMs = NOW.getTime()

    expect(
      evaluateAntiSpamSignals({
        honeypot: 'https://spam-bot.example',
        startedAt: nowMs - 10_000,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: 'honeypot' })

    expect(
      evaluateAntiSpamSignals({
        honeypot: '',
        startedAt: nowMs - (MIN_FORM_FILL_MS - 1),
        nowMs,
      }),
    ).toEqual({ ok: false, reason: 'too_fast' })

    expect(
      evaluateAntiSpamSignals({
        honeypot: '',
        startedAt: undefined,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: 'missing_timestamp' })

    expect(
      evaluateAntiSpamSignals({
        honeypot: '',
        startedAt: nowMs + 60_000,
        nowMs,
      }),
    ).toEqual({ ok: false, reason: 'invalid_timestamp' })

    expect(
      evaluateAntiSpamSignals({
        honeypot: '',
        startedAt: nowMs - MIN_FORM_FILL_MS,
        nowMs,
      }),
    ).toEqual({ ok: true })
  })

  it('extracts client IP prioritizing CF-Connecting-IP then x-forwarded-for then x-real-ip', () => {
    const cfHeaders = new Headers({
      'cf-connecting-ip': '203.0.113.55',
      'x-forwarded-for': '198.51.100.1, 10.0.0.1',
      'x-real-ip': '192.0.2.9',
    })
    expect(extractClientIp(cfHeaders)).toBe('203.0.113.55')

    const xffHeaders = new Headers({
      'x-forwarded-for': ' 198.51.100.42 , 10.0.0.2 ',
      'x-real-ip': '192.0.2.9',
    })
    expect(extractClientIp(xffHeaders)).toBe('198.51.100.42')

    const realIpHeaders = new Headers({ 'x-real-ip': '192.0.2.9' })
    expect(extractClientIp(realIpHeaders)).toBe('192.0.2.9')

    expect(extractClientIp(new Headers())).toBe('unknown')
  })

  it('AC-REG-15: enforces 5 requests per 10-minute sliding window per IP and resets after window expires', () => {
    const limiter = new SlidingWindowRateLimiter({
      maxRequests: IP_RATE_LIMIT_MAX,
      windowMs: IP_RATE_LIMIT_WINDOW_MS,
    })
    const startMs = NOW.getTime()

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.consume('203.0.113.10', startMs + i * 1_000).allowed).toBe(true)
    }

    // 6th request within 10 minutes is blocked
    expect(limiter.consume('203.0.113.10', startMs + 60_000).allowed).toBe(false)
    // Different IP is unaffected
    expect(limiter.consume('203.0.113.11', startMs + 60_000).allowed).toBe(true)
    // After 10 minutes pass, original IP is allowed again
    expect(limiter.consume('203.0.113.10', startMs + IP_RATE_LIMIT_WINDOW_MS + 1_000).allowed).toBe(
      true,
    )
  })

  it('computes VN day boundary UTC ISO and upcoming VN month options cleanly', () => {
    // 2026-12-08 15:00 VN -> start of VN day is 2026-12-07T17:00:00.000Z
    expect(getVnDayStartUtcIso(NOW)).toBe('2026-12-07T17:00:00.000Z')

    const months = buildUpcomingMonthOptions(NOW, 4)
    expect(months).toEqual([
      { value: '2026-12', label: 'Tháng 12/2026' },
      { value: '2027-01', label: 'Tháng 1/2027' },
      { value: '2027-02', label: 'Tháng 2/2027' },
      { value: '2027-03', label: 'Tháng 3/2027' },
    ])
  })
})
