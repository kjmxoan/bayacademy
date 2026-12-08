import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  GENERIC_ANTI_SPAM_MESSAGE,
  isValidRegistrationCode,
  MIN_FORM_FILL_MS,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-08', '10:00:00')

describe('E5-02 — Public registration submission (AC-REG-01, AC-REG-02, AC-REG-03, AC-REG-15)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetRegistrationIpRateLimiter()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedCourseAndClasses() {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin E5-02' })

    const locHn = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở Hà Nội', slug: 'ha-noi', city: 'Hà Nội', active: true },
      user: admin,
      overrideAccess: false,
    })

    const locHcm = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở TP.HCM', slug: 'tp-hcm', city: 'TP.HCM', active: true },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Cinematic',
        slug: 'fpv-cinematic',
        acceptsWaitlist: true,
        availableLocations: [locHn.id, locHcm.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const draftCourse = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Nháp',
        slug: 'khoa-nhap',
        acceptsWaitlist: true,
        _status: 'draft',
      },
      user: admin,
      overrideAccess: false,
    })

    const openClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV Cinematic · K05',
        course: course.id,
        location: locHn.id,
        startDate: '2027-01-20T01:00:00.000Z',
        capacity: 10,
        priceVnd: 6_900_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const fullClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV Cinematic · K04 (Đầy)',
        course: course.id,
        location: locHcm.id,
        startDate: '2027-01-10T01:00:00.000Z',
        capacity: 1,
        priceVnd: 6_900_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    // Occupy the single seat of fullClass with a HELD registration
    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Học Viên Đã Giữ Chỗ',
        phone: '0900000001',
        course: course.id,
        class: fullClass.id,
        source: 'manual',
        consentConfirmed: true,
        consentAt: FIXED_NOW.toISOString(),
      } as never,
      overrideAccess: true,
    })

    return { admin, locHn, locHcm, course, draftCourse, openClass, fullClass }
  }

  it('AC-REG-01 & AC-REG-02: creates NEW class registration with normalized phone, system activity, unchanged seats, and zero PII in response', async () => {
    const { course, openClass } = await seedCourseAndClasses()
    const startedAt = FIXED_NOW.getTime() - 10_000

    const seatsBefore = (await loadSeatsTakenByClassIds(payload, [openClass.id])).get(
      String(openClass.id),
    )
    expect(seatsBefore ?? 0).toBe(0)

    const result = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.20',
      now: FIXED_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Nguyễn Văn An',
        phone: '+84 912 345 678',
        email: 'an.nguyen@example.test',
        zalo: '0912 345 678',
        note: 'Đang dùng DJI Mini 4 Pro',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
        utm: { source: 'facebook', medium: 'cpc', campaign: 'tet-2027' },
      },
    })

    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error(`Expected success, got ${result.error}`)
    }

    expect(isValidRegistrationCode(result.code)).toBe(true)
    expect(result.type).toBe('class')
    expect(result.courseTitle).toBe('Khóa FPV Cinematic')
    expect(result.className).toBe('FPV Cinematic · K05')
    expect(result.message).toContain('Chưa giữ chỗ')

    // Zero PII leaked in returned response payload
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('0912345678')
    expect(serialized).not.toContain('912 345 678')
    expect(serialized).not.toContain('an.nguyen@example.test')
    expect(serialized).not.toContain('Nguyễn Văn An')

    // Verify DB record
    const regs = await payload.find({
      collection: 'registrations',
      where: { code: { equals: result.code } },
      depth: 0,
      overrideAccess: true,
    })
    expect(regs.totalDocs).toBe(1)
    const reg = regs.docs[0]!
    expect(reg.status).toBe('NEW')
    expect(reg.source).toBe('web')
    expect(reg.phone).toBe('0912345678')
    expect(reg.email).toBe('an.nguyen@example.test')
    expect(reg.consentConfirmed).toBe(true)
    expect(reg.consentAt).toBe(FIXED_NOW.toISOString())
    expect(reg.class).toBe(openClass.id)
    expect(reg.utm?.source).toBe('facebook')

    // Verify 1 system activity "Khách gửi phiếu" with actor = null and at = FIXED_NOW
    const activities = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: reg.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(activities.totalDocs).toBe(1)
    expect(activities.docs[0]!.actor).toBeNull()
    expect(activities.docs[0]!.toStatus).toBe('NEW')
    expect(activities.docs[0]!.note).toContain('Khách gửi phiếu')
    expect(activities.docs[0]!.at).toBe(FIXED_NOW.toISOString())

    // AC-REG-01: class seats taken MUST remain unchanged (0)
    const seatsAfter = (await loadSeatsTakenByClassIds(payload, [openClass.id])).get(
      String(openClass.id),
    )
    expect(seatsAfter ?? 0).toBe(0)
  })

  it('creates waitlist registration for full class, rejects class submission on full/draft targets, and validates consent', async () => {
    const { course, draftCourse, fullClass, locHcm } = await seedCourseAndClasses()
    const startedAt = FIXED_NOW.getTime() - 8_000

    // Submitting type=class for a FULL class is rejected by server
    const fullClassAttempt = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.21',
      now: FIXED_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: fullClass.id,
        fullName: 'Trần Minh Quân',
        phone: '0988111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(fullClassAttempt.ok).toBe(false)

    // Submitting for a DRAFT course is rejected by server
    const draftAttempt = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.22',
      now: FIXED_NOW,
      input: {
        type: 'waitlist',
        courseId: draftCourse.id,
        fullName: 'Trần Minh Quân',
        phone: '0988111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(draftAttempt.ok).toBe(false)

    // Submitting without consent (AC-REG-03) returns fieldError on consentConfirmed
    const noConsent = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.23',
      now: FIXED_NOW,
      input: {
        type: 'waitlist',
        courseId: course.id,
        classId: fullClass.id,
        preferredLocationId: locHcm.id,
        fullName: 'Lê Thu Hà',
        phone: '0987654321',
        consentConfirmed: false,
        honeypot: '',
        startedAt,
      },
    })
    expect(noConsent.ok).toBe(false)
    if (!noConsent.ok) {
      expect(noConsent.fieldErrors?.consentConfirmed).toBeTruthy()
    }

    // Valid waitlist submission from full class succeeds, stores class=null, preferredLocation=locHcm, and activity notes full class
    const waitlistResult = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.24',
      now: FIXED_NOW,
      input: {
        type: 'waitlist',
        courseId: course.id,
        classId: fullClass.id,
        preferredLocationId: locHcm.id,
        preferredMonth: '2027-02',
        preferredSlot: 'weekend',
        fullName: 'Lê Thu Hà',
        phone: '0987654321',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(waitlistResult.ok).toBe(true)
    if (!waitlistResult.ok) {
      throw new Error(`Expected waitlist success, got ${waitlistResult.error}`)
    }

    const saved = await payload.find({
      collection: 'registrations',
      where: { code: { equals: waitlistResult.code } },
      depth: 0,
      overrideAccess: true,
    })
    expect(saved.totalDocs).toBe(1)
    expect(saved.docs[0]!.type).toBe('waitlist')
    expect(saved.docs[0]!.status).toBe('NEW')
    expect(saved.docs[0]!.class).toBeNull()
    expect(saved.docs[0]!.preferredLocation).toBe(locHcm.id)
    expect(saved.docs[0]!.preferredMonth).toBe('2027-02')
    expect(saved.docs[0]!.preferredSlot).toBe('weekend')

    const acts = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: saved.docs[0]!.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(acts.totalDocs).toBe(1)
    expect(acts.docs[0]!.note).toContain('Khách gửi phiếu')
    expect(acts.docs[0]!.note).toContain('FPV Cinematic · K04 (Đầy)')
  })

  it('blocks honeypot and <3s submissions with friendly non-technical message without creating registrations', async () => {
    const { course, openClass } = await seedCourseAndClasses()
    const beforeCount = (await payload.count({ collection: 'registrations', overrideAccess: true }))
      .totalDocs

    const honeypotRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.30',
      now: FIXED_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Bot Spam',
        phone: '0911223344',
        consentConfirmed: true,
        honeypot: 'http://spam.invalid',
        startedAt: FIXED_NOW.getTime() - 10_000,
      },
    })
    expect(honeypotRes.ok).toBe(false)
    if (!honeypotRes.ok) {
      expect(honeypotRes.error).toBe(GENERIC_ANTI_SPAM_MESSAGE)
      expect(honeypotRes.error.toLowerCase()).not.toContain('honeypot')
      expect(honeypotRes.error.toLowerCase()).not.toContain('bot')
    }

    const tooFastRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.31',
      now: FIXED_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Bot Nhanh',
        phone: '0911223345',
        consentConfirmed: true,
        honeypot: '',
        startedAt: FIXED_NOW.getTime() - (MIN_FORM_FILL_MS - 500),
      },
    })
    expect(tooFastRes.ok).toBe(false)
    if (!tooFastRes.ok) {
      expect(tooFastRes.error).toBe(GENERIC_ANTI_SPAM_MESSAGE)
      expect(tooFastRes.error).not.toContain('3 giây')
    }

    const afterCount = (await payload.count({ collection: 'registrations', overrideAccess: true }))
      .totalDocs
    expect(afterCount).toBe(beforeCount)
  })

  it('AC-REG-15: blocks 6th submission from same IP within 10 minutes and blocks 4th submission per phone per VN day without leaking phone existence', async () => {
    const { course, openClass } = await seedCourseAndClasses()
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 10 * 60 * 1_000 })
    const startedAt = FIXED_NOW.getTime() - 10_000

    // 1. Send 5 valid requests from the same IP with distinct phones -> all 5 succeed
    for (let i = 1; i <= 5; i += 1) {
      const res = await submitPublicRegistrationCore({
        payload,
        clientIp: '198.51.100.77',
        now: FIXED_NOW,
        ipRateLimiter: limiter,
        input: {
          type: 'class',
          courseId: course.id,
          classId: openClass.id,
          fullName: `Khách IP Số ${i}`,
          phone: `091200000${i}`,
          consentConfirmed: true,
          honeypot: '',
          startedAt,
        },
      })
      expect(res.ok).toBe(true)
    }

    // 6th request from the same IP within 10 minutes -> blocked with friendly message, no record created
    const countBeforeSixth = (
      await payload.count({ collection: 'registrations', overrideAccess: true })
    ).totalDocs
    const sixthIpRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '198.51.100.77',
      now: FIXED_NOW,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách IP Thứ 6',
        phone: '0912000006',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(sixthIpRes.ok).toBe(false)
    if (!sixthIpRes.ok) {
      expect(sixthIpRes.error).toBe(GENERIC_ANTI_SPAM_MESSAGE)
      expect(sixthIpRes.error).toContain('thử lại sau')
    }
    const countAfterSixth = (
      await payload.count({ collection: 'registrations', overrideAccess: true })
    ).totalDocs
    expect(countAfterSixth).toBe(countBeforeSixth)

    // 2. Phone daily limit: 3 submissions for same normalized phone across distinct IPs succeed, 4th blocked with generic message
    const phoneFormats = ['0988776655', '+84 988 776 655', '84988776655']
    for (let idx = 0; idx < phoneFormats.length; idx += 1) {
      const res = await submitPublicRegistrationCore({
        payload,
        clientIp: `198.51.100.${100 + idx}`,
        now: FIXED_NOW,
        ipRateLimiter: limiter,
        input: {
          type: 'class',
          courseId: course.id,
          classId: openClass.id,
          fullName: `Khách Cùng SĐT ${idx + 1}`,
          phone: phoneFormats[idx]!,
          consentConfirmed: true,
          honeypot: '',
          startedAt,
        },
      })
      expect(res.ok).toBe(true)
    }

    const countBeforeFourthPhone = (
      await payload.count({ collection: 'registrations', overrideAccess: true })
    ).totalDocs
    const fourthPhoneRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '198.51.100.199',
      now: FIXED_NOW,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: openClass.id,
        fullName: 'Khách Cùng SĐT Thứ 4',
        phone: '0988-776-655',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(fourthPhoneRes.ok).toBe(false)
    if (!fourthPhoneRes.ok) {
      // Exact same generic error — never leaks that this phone already exists in DB
      expect(fourthPhoneRes.error).toBe(GENERIC_ANTI_SPAM_MESSAGE)
      expect(fourthPhoneRes.error).not.toContain('0988')
      expect(fourthPhoneRes.error.toLowerCase()).not.toContain('đã tồn tại')
    }
    const countAfterFourthPhone = (
      await payload.count({ collection: 'registrations', overrideAccess: true })
    ).totalDocs
    expect(countAfterFourthPhone).toBe(countBeforeFourthPhone)
  })

  it('E4-03 (AC-CRS-02 / BR-CRS-02): creates early_bird NEW registration strictly within availableLocations and rejects early_bird/waitlist when acceptsWaitlist is false', async () => {
    const { admin, locHn, locHcm, course } = await seedCourseAndClasses()
    const startedAt = FIXED_NOW.getTime() - 10_000

    const locDn = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở Đà Nẵng', slug: 'da-nang', city: 'Đà Nẵng', active: true },
      user: admin,
      overrideAccess: false,
    })

    const noWaitlistCourse = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Chuyên Đề Riêng',
        slug: 'khoa-chuyen-de-rieng',
        acceptsWaitlist: false,
        availableLocations: [locHn.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    // 1. Location outside course.availableLocations is rejected
    const invalidLocRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.80',
      now: FIXED_NOW,
      input: {
        type: 'early_bird',
        courseId: course.id,
        preferredLocationId: locDn.id,
        fullName: 'Phạm Hải Long',
        phone: '0915111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(invalidLocRes.ok).toBe(false)
    if (!invalidLocRes.ok) {
      expect(invalidLocRes.fieldErrors?.preferredLocationId).toBeTruthy()
    }

    // 2. Valid early_bird registration succeeds with type=early_bird, status=NEW, system activity
    const validEarlyRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.81',
      now: FIXED_NOW,
      input: {
        type: 'early_bird',
        courseId: course.id,
        preferredLocationId: locHcm.id,
        preferredMonth: '2027-03',
        preferredSlot: 'flexible',
        fullName: 'Phạm Hải Long',
        phone: '+84 915 111 222',
        consentConfirmed: true,
        honeypot: '',
        startedAt,
      },
    })
    expect(validEarlyRes.ok).toBe(true)
    if (!validEarlyRes.ok) {
      throw new Error(`Expected early_bird success, got ${validEarlyRes.error}`)
    }
    expect(validEarlyRes.type).toBe('early_bird')

    const saved = await payload.find({
      collection: 'registrations',
      where: { code: { equals: validEarlyRes.code } },
      depth: 0,
      overrideAccess: true,
    })
    expect(saved.totalDocs).toBe(1)
    expect(saved.docs[0]!.type).toBe('early_bird')
    expect(saved.docs[0]!.status).toBe('NEW')
    expect(saved.docs[0]!.class).toBeNull()
    expect(saved.docs[0]!.phone).toBe('0915111222')
    expect(saved.docs[0]!.preferredLocation).toBe(locHcm.id)
    expect(saved.docs[0]!.preferredMonth).toBe('2027-03')
    expect(saved.docs[0]!.preferredSlot).toBe('flexible')

    const acts = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: saved.docs[0]!.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(acts.totalDocs).toBe(1)
    expect(acts.docs[0]!.note).toContain('Khách gửi phiếu đăng ký sớm')

    // 3. Course with acceptsWaitlist = false rejects early_bird and waitlist on the server
    for (const type of ['early_bird', 'waitlist'] as const) {
      const blocked = await submitPublicRegistrationCore({
        payload,
        clientIp: '203.0.113.82',
        now: FIXED_NOW,
        input: {
          type,
          courseId: noWaitlistCourse.id,
          preferredLocationId: locHn.id,
          fullName: 'Nguyễn Thị Mai',
          phone: '0916222333',
          consentConfirmed: true,
          honeypot: '',
          startedAt,
        },
      })
      expect(blocked.ok).toBe(false)
    }

    const noWaitlistRegs = await payload.count({
      collection: 'registrations',
      where: { course: { equals: noWaitlistCourse.id } },
      overrideAccess: true,
    })
    expect(noWaitlistRegs.totalDocs).toBe(0)
  })
})
