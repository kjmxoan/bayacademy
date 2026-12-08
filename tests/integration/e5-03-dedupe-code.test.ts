import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { Registrations } from '@/collections/Registrations'
import {
  GENERIC_ANTI_SPAM_MESSAGE,
  isValidRegistrationCode,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const BASE_NOW = parseVnDateTime('2026-12-08', '10:00:00')

describe('E5-03 — Registration deduplication (BR-REG-02, AC-REG-04), concurrency lock & crypto code (BR-REG-03)', () => {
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

  async function seedFixture() {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin E5-03' })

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
        title: 'Khóa FPV Thực Chiến',
        slug: 'fpv-thuc-chien',
        acceptsWaitlist: true,
        availableLocations: [locHn.id, locHcm.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const classA = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV Thực Chiến · K01',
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

    const classB = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV Thực Chiến · K02',
        course: course.id,
        location: locHcm.id,
        startDate: '2027-02-15T01:00:00.000Z',
        capacity: 10,
        priceVnd: 7_200_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { admin, locHn, locHcm, course, classA, classB }
  }

  it('AC-REG-04: merges 3 submissions for same phone+course into 1 registration with 2 resubmit activities, updates lastActivityAt to float to top, and counts resubmits in 3/day/phone limit', async () => {
    const { course, classA, classB, locHcm } = await seedFixture()
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 50, windowMs: 10 * 60 * 1_000 })

    const t1 = new Date(BASE_NOW.getTime())
    const t2 = new Date(BASE_NOW.getTime() + 60_000)
    const t3 = new Date(BASE_NOW.getTime() + 120_000)
    const t4 = new Date(BASE_NOW.getTime() + 180_000)
    const t5 = new Date(BASE_NOW.getTime() + 240_000)

    // 1. First submission for phone A at t1
    const first = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.1',
      now: t1,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Nguyễn Minh An',
        phone: '+84 912 345 678',
        note: 'Đăng ký lần 1 lớp K01',
        consentConfirmed: true,
        honeypot: '',
        startedAt: t1.getTime() - 10_000,
      },
    })
    expect(first.ok).toBe(true)
    if (!first.ok) {
      throw new Error(first.error)
    }

    // Create a newer registration for phone B at t2 so phone B sits at the top of default sort
    const other = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.2',
      now: t2,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Trần Văn Bình',
        phone: '0988000111',
        consentConfirmed: true,
        honeypot: '',
        startedAt: t2.getTime() - 10_000,
      },
    })
    expect(other.ok).toBe(true)
    if (!other.ok) {
      throw new Error(other.error)
    }

    const beforeResubmitList = await payload.find({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
    })
    expect(beforeResubmitList.docs[0]!.code).toBe(other.code)

    // 2. Second submission for phone A at t3 (different class + note) -> deduped, same code & same success message
    const second = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.3',
      now: t3,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classB.id,
        fullName: 'Nguyễn Minh An',
        phone: '0912345678',
        note: 'Đổi ý muốn học lớp K02',
        consentConfirmed: true,
        honeypot: '',
        startedAt: t3.getTime() - 10_000,
      },
    })
    expect(second.ok).toBe(true)
    if (!second.ok) {
      throw new Error(second.error)
    }
    expect(second.code).toBe(first.code)
    expect(second.message).toBe(first.message)
    expect(second.message.toLowerCase()).not.toContain('đã đăng ký')

    // 3. Third submission for phone A at t4 (waitlist preferences) -> deduped, 2nd resubmit activity
    const third = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.4',
      now: t4,
      ipRateLimiter: limiter,
      input: {
        type: 'waitlist',
        courseId: course.id,
        preferredLocationId: locHcm.id,
        preferredMonth: '2027-03',
        preferredSlot: 'weekend',
        fullName: 'Nguyễn Minh An',
        phone: '84912345678',
        note: 'Hoặc chờ lớp tháng 3 tại HCM',
        consentConfirmed: true,
        honeypot: '',
        startedAt: t4.getTime() - 10_000,
      },
    })
    expect(third.ok).toBe(true)
    if (!third.ok) {
      throw new Error(third.error)
    }
    expect(third.code).toBe(first.code)

    // Still ONLY 1 registration for phone A + course; floated to the TOP by default -lastActivityAt sort
    const phoneARegs = await payload.find({
      collection: 'registrations',
      where: {
        and: [{ phone: { equals: '0912345678' } }, { course: { equals: course.id } }],
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(phoneARegs.totalDocs).toBe(1)
    const regA = phoneARegs.docs[0]!
    expect(regA.code).toBe(first.code)
    expect(regA.lastActivityAt).toBe(t4.toISOString())

    const afterResubmitList = await payload.find({
      collection: 'registrations',
      depth: 0,
      overrideAccess: true,
    })
    expect(afterResubmitList.docs[0]!.code).toBe(first.code)

    // Exactly 1 initial activity + 2 resubmit activities, none containing phone PII
    const activities = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: regA.id } },
      sort: 'at',
      depth: 0,
      overrideAccess: true,
    })
    expect(activities.totalDocs).toBe(3)
    const resubmits = activities.docs.filter((act) => act.kind === 'resubmit')
    expect(resubmits).toHaveLength(2)

    expect(resubmits[0]!.actor).toBeNull()
    expect(resubmits[0]!.note).toContain('FPV Thực Chiến · K02')
    expect(resubmits[0]!.note).toContain('Đổi ý muốn học lớp K02')
    expect(resubmits[0]!.note).not.toContain('0912345678')

    expect(resubmits[1]!.actor).toBeNull()
    expect(resubmits[1]!.note).toContain('Cơ sở TP.HCM')
    expect(resubmits[1]!.note).toContain('2027-03')
    expect(resubmits[1]!.note).toContain('Hoặc chờ lớp tháng 3 tại HCM')
    expect(resubmits[1]!.note).not.toContain('0912345678')

    // 4. Fourth submission on the same VN day (1 initial + 2 resubmits = 3 already!) -> blocked by 3/day/phone limit
    const fourth = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.5',
      now: t5,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Nguyễn Minh An',
        phone: '0912-345-678',
        consentConfirmed: true,
        honeypot: '',
        startedAt: t5.getTime() - 10_000,
      },
    })
    expect(fourth.ok).toBe(false)
    if (!fourth.ok) {
      expect(fourth.error).toBe(GENERIC_ANTI_SPAM_MESSAGE)
    }

    const activitiesAfterFourth = await payload.count({
      collection: 'registration-activities',
      where: { registration: { equals: regA.id } },
      overrideAccess: true,
    })
    expect(activitiesAfterFourth.totalDocs).toBe(3)
  })

  it('concurrency safety: 2 simultaneous requests for the same phone+course create exactly 1 registration + 1 resubmit activity and return the same code', async () => {
    const { course, classA } = await seedFixture()
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 50, windowMs: 10 * 60 * 1_000 })
    const startedAt = BASE_NOW.getTime() - 10_000

    const [res1, res2] = await Promise.all([
      submitPublicRegistrationCore({
        payload,
        clientIp: '203.0.113.41',
        now: BASE_NOW,
        ipRateLimiter: limiter,
        input: {
          type: 'class',
          courseId: course.id,
          classId: classA.id,
          fullName: 'Khách Gửi Đồng Thời',
          phone: '0933112233',
          note: 'Request đồng thời 1',
          consentConfirmed: true,
          honeypot: '',
          startedAt,
        },
      }),
      submitPublicRegistrationCore({
        payload,
        clientIp: '203.0.113.42',
        now: BASE_NOW,
        ipRateLimiter: limiter,
        input: {
          type: 'class',
          courseId: course.id,
          classId: classA.id,
          fullName: 'Khách Gửi Đồng Thời',
          phone: '+84 933 112 233',
          note: 'Request đồng thời 2',
          consentConfirmed: true,
          honeypot: '',
          startedAt,
        },
      }),
    ])

    expect(res1.ok).toBe(true)
    expect(res2.ok).toBe(true)
    if (!res1.ok || !res2.ok) {
      throw new Error('Expected both concurrent submissions to succeed')
    }
    expect(res1.code).toBe(res2.code)

    const regs = await payload.find({
      collection: 'registrations',
      where: {
        and: [{ phone: { equals: '0933112233' } }, { course: { equals: course.id } }],
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(regs.totalDocs).toBe(1)

    const acts = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: regs.docs[0]!.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(acts.totalDocs).toBe(2)
    expect(acts.docs.filter((a) => a.kind === 'resubmit')).toHaveLength(1)
  })

  it('dedupes CONTACTED/WAITING/HELD, creates a fresh registration when existing is COMPLETED or CANCELLED, and counts resubmits even on prior-day tickets', async () => {
    const { course, classA } = await seedFixture()
    const limiter = new SlidingWindowRateLimiter({ maxRequests: 50, windowMs: 10 * 60 * 1_000 })
    const yesterday = new Date(BASE_NOW.getTime() - 24 * 60 * 60 * 1_000)

    // 1. Existing HELD registration from yesterday -> resubmitting 3 times today merges into it, 4th blocked
    const heldReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Khách Đang Giữ Chỗ',
        phone: '0944111222',
        course: course.id,
        class: classA.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: yesterday.toISOString(),
        lastActivityAt: yesterday.toISOString(),
      } as never,
      overrideAccess: true,
    })

    for (let i = 1; i <= 3; i += 1) {
      const now = new Date(BASE_NOW.getTime() + i * 10_000)
      const res = await submitPublicRegistrationCore({
        payload,
        clientIp: `203.0.113.${60 + i}`,
        now,
        ipRateLimiter: limiter,
        input: {
          type: 'class',
          courseId: course.id,
          classId: classA.id,
          fullName: 'Khách Đang Giữ Chỗ',
          phone: '0944111222',
          note: `Gửi lại lần ${i}`,
          consentConfirmed: true,
          honeypot: '',
          startedAt: now.getTime() - 5_000,
        },
      })
      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.code).toBe(heldReg.code)
      }
    }

    const fourthResubmit = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.69',
      now: new Date(BASE_NOW.getTime() + 40_000),
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Khách Đang Giữ Chỗ',
        phone: '0944111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt: BASE_NOW.getTime(),
      },
    })
    expect(fourthResubmit.ok).toBe(false)

    // 2. Existing COMPLETED registration -> submitting creates a NEW registration with a different code
    const completedReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'COMPLETED',
        fullName: 'Cựu Học Viên',
        phone: '0955111222',
        course: course.id,
        class: classA.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: yesterday.toISOString(),
        lastActivityAt: yesterday.toISOString(),
      } as never,
      overrideAccess: true,
    })

    const afterCompleted = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.70',
      now: BASE_NOW,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Cựu Học Viên',
        phone: '0955111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt: BASE_NOW.getTime() - 5_000,
      },
    })
    expect(afterCompleted.ok).toBe(true)
    if (!afterCompleted.ok) {
      throw new Error(afterCompleted.error)
    }
    expect(afterCompleted.code).not.toBe(completedReg.code)

    // 3. Existing CANCELLED registration -> submitting creates a NEW registration with a different code
    const cancelledReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'CANCELLED',
        fullName: 'Khách Từng Hủy',
        phone: '0966111222',
        course: course.id,
        class: classA.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: yesterday.toISOString(),
        lastActivityAt: yesterday.toISOString(),
      } as never,
      overrideAccess: true,
    })

    const afterCancelled = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.71',
      now: BASE_NOW,
      ipRateLimiter: limiter,
      input: {
        type: 'class',
        courseId: course.id,
        classId: classA.id,
        fullName: 'Khách Từng Hủy',
        phone: '0966111222',
        consentConfirmed: true,
        honeypot: '',
        startedAt: BASE_NOW.getTime() - 5_000,
      },
    })
    expect(afterCancelled.ok).toBe(true)
    if (!afterCancelled.ok) {
      throw new Error(afterCancelled.error)
    }
    expect(afterCancelled.code).not.toBe(cancelledReg.code)
  })

  it('BR-REG-03 & Admin defaults: server-generates unique codes with up to 5 collision retries, blocks code/lastActivityAt edits, and configures defaultSort -lastActivityAt', async () => {
    const { admin, course, classA } = await seedFixture()

    expect(Registrations.defaultSort).toBe('-lastActivityAt')
    expect(Registrations.admin?.defaultColumns).toContain('lastActivityAt')

    // Client attempting to supply a custom code without allowCustomCode gets a server-generated code instead
    const reg1 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2612-ZZZZ',
        type: 'class',
        fullName: 'Khách Sinh Mã 1',
        phone: '0977000001',
        course: course.id,
        class: classA.id,
        source: 'manual',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    expect(isValidRegistrationCode(reg1.code)).toBe(true)
    expect(reg1.code).not.toBe('BAY-2612-ZZZZ')
    expect(reg1.lastActivityAt).toBeTruthy()

    // Collision retry: first 2 attempts collide with reg1.code, 3rd attempt succeeds
    let calls = 0
    const reg2 = await payload.create({
      collection: 'registrations',
      context: {
        registrationCodeGenerator: () => {
          calls += 1
          return calls <= 2 ? reg1.code : 'BAY-2612-K9M7'
        },
      },
      data: {
        type: 'class',
        fullName: 'Khách Sinh Mã Retry',
        phone: '0977000002',
        course: course.id,
        class: classA.id,
        source: 'manual',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    expect(calls).toBe(3)
    expect(reg2.code).toBe('BAY-2612-K9M7')

    // Exhausting all 5 retries throws validation error
    let failCalls = 0
    await expect(
      payload.create({
        collection: 'registrations',
        context: {
          registrationCodeGenerator: () => {
            failCalls += 1
            return reg1.code
          },
        },
        data: {
          type: 'class',
          fullName: 'Khách Trùng 5 Lần',
          phone: '0977000003',
          course: course.id,
          class: classA.id,
          source: 'manual',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    expect(failCalls).toBe(5)

    // Even Admin cannot modify code or lastActivityAt after create via standard API update
    const attemptedEdit = await payload.update({
      collection: 'registrations',
      id: reg1.id,
      data: {
        code: 'BAY-2612-HACK',
        lastActivityAt: '2020-01-01T00:00:00.000Z',
        internalNote: 'Ghi chú kiểm tra bất biến',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(attemptedEdit.code).toBe(reg1.code)
    expect(attemptedEdit.lastActivityAt).toBe(reg1.lastActivityAt)
    expect(attemptedEdit.internalNote).toBe('Ghi chú kiểm tra bất biến')
  })
})
