import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  ANONYMIZED_FULL_NAME,
  isAnonymizedPhoneHash,
  isMaskedAuditPhone,
  PRIVACY_UTF8_BOM,
  REDACTED_ACTIVITY_NOTE,
} from '@/domain/privacy'
import { getAdminStatsData } from '@/lib/admin-stats'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import {
  executePrivacyDataRequest,
  exportPrivacyDataByPhone,
  loadRecentPrivacyAuditLogs,
  lookupPrivacyDataByPhone,
  PRIVACY_LOOKUP_RATE_LIMIT_MAX,
  PrivacyRequestError,
  resetPrivacyLookupRateLimiter,
} from '@/lib/privacy-requests'
import { toUtcIso } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

async function expectPrivacyError(
  promise: Promise<unknown>,
  expectedCode: string,
  expectedStatus: number,
): Promise<void> {
  let caught: unknown
  try {
    await promise
  } catch (err) {
    caught = err
  }
  expect(caught).toBeInstanceOf(PrivacyRequestError)
  const privacyErr = caught as PrivacyRequestError
  expect(privacyErr.code).toBe(expectedCode)
  expect(privacyErr.statusCode).toBe(expectedStatus)
}

async function seedCourseAndClass(admin: { id: number }) {
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: 'Bãi bay kiểm thử E7-03',
      slug: `e7-03-loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      city: 'Hà Nội',
      address: 'Hòa Lạc, Hà Nội',
      active: true,
    },
    overrideAccess: true,
  })

  const course = await payload.create({
    collection: 'courses',
    data: {
      title: 'Khóa học kiểm thử quyền dữ liệu',
      slug: `e7-03-course-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary: 'Khóa học kiểm thử ẩn danh và xóa dữ liệu cá nhân.',
      acceptsWaitlist: true,
      availableLocations: [location.id],
      _status: 'published',
    },
    user: admin,
    overrideAccess: true,
  })

  const startDate = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000)
  const endDate = new Date(Date.now() + 23 * 24 * 60 * 60 * 1000)

  const cls = await payload.create({
    collection: 'classes',
    data: {
      name: 'Lớp kiểm thử E7-03 K01',
      course: course.id,
      location: location.id,
      startDate: toUtcIso(startDate),
      endDate: toUtcIso(endDate),
      capacity: 10,
      priceVnd: 7_500_000,
      publishStatus: 'published',
      _status: 'published',
    },
    overrideAccess: true,
  })

  return { location, course, cls }
}

describe('E7-03 — Privacy Data Rights (Export, Anonymize, Delete, Student Story Unpublish, Audit Log)', () => {
  const savedSalt = process.env.PRIVACY_HASH_SALT

  beforeAll(async () => {
    process.env.PRIVACY_HASH_SALT = 'integration-test-privacy-salt-0123456789abcdef'
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    resetPrivacyLookupRateLimiter()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    process.env.PRIVACY_HASH_SALT = savedSalt
    await destroyTestPayload(payload)
  })

  it('anonymizes PII while preserving E5-12 stats (revenue, funnel, seats), blocks hard delete when payments exist, exports JSON/CSV, and unpublishes related student stories', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị E7-03' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn E7-03' })
    const { course, cls } = await seedCourseAndClass(admin)

    const customerPhone = '0912345678'
    const now = new Date()

    const paidReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'PAID',
        fullName: 'Nguyễn Minh Quân',
        phone: customerPhone,
        email: 'quan.nguyen@example.test',
        zalo: '0912345678',
        course: course.id,
        class: cls.id,
        assignedTo: consultant.id,
        source: 'web',
        note: 'Muốn học cuối tuần tại Hòa Lạc',
        internalNote: 'Khách hẹn đóng tiền qua VietQR',
        amountDueVnd: 7_500_000,
        heldAt: toUtcIso(new Date(now.getTime() - 2 * 3600 * 1000)),
        paidAt: toUtcIso(new Date(now.getTime() - 3600 * 1000)),
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Add activities: 1 non-PII status transition, 1 PII call note, 1 resubmit activity
    const statusAct = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: paidReg.id,
        kind: 'status_change',
        fromStatus: 'HELD',
        toStatus: 'PAID',
        note: 'Xác nhận đã thu đủ học phí.',
        at: toUtcIso(now),
      },
      overrideAccess: true,
    })
    const piiCallAct = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: paidReg.id,
        kind: 'call',
        note: 'Đã gọi anh Nguyễn Minh Quân qua số 0912 345 678 xác nhận lịch khai giảng.',
        at: toUtcIso(now),
      },
      overrideAccess: true,
    })
    const resubmitAct = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: paidReg.id,
        kind: 'resubmit',
        note: 'Khách gửi lại biểu mẫu với email quan.nguyen@example.test',
        at: toUtcIso(now),
      },
      overrideAccess: true,
    })

    // Record accounting payment
    const payment = await payload.create({
      collection: 'payments',
      data: {
        registration: paidReg.id,
        amountVnd: 7_500_000,
        method: 'bank_transfer',
        status: 'recorded',
        paidAt: toUtcIso(now),
        bankRef: 'FT20261210E703',
        note: 'Nhận chuyển khoản đủ từ anh Nguyễn Minh Quân',
      },
      user: admin,
      overrideAccess: true,
    })

    // Published student story linked via internal studentPhone
    const story = await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện học viên Minh Quân',
        slug: 'cau-chuyen-minh-quan-e703',
        studentName: 'Anh Minh Quân',
        studentPhone: customerPhone,
        course: course.id,
        outcomeHeadline: 'Làm phi công quay sự kiện',
        consentConfirmed: true,
        consentNote: 'Tin nhắn Zalo ngày 08/12/2026',
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Verify public anonymous read NEVER leaks studentPhone
    const publicStoryRes = await payload.find({
      collection: 'student-stories',
      where: { id: { equals: story.id } },
      overrideAccess: false,
    })
    expect(publicStoryRes.docs).toHaveLength(1)
    expect(publicStoryRes.docs[0]?.studentPhone).toBeUndefined()

    // Snapshot E5-12 stats and class seatsTaken BEFORE anonymization
    const statsBefore = await getAdminStatsData(payload, {
      user: admin,
      searchParams: { preset: '30d' },
      now,
    })
    const seatsBefore = await loadSeatsTakenByClassIds(payload, [cls.id])
    expect(statsBefore.summary.totalNew).toBe(1)
    expect(statsBefore.summary.paidCount).toBe(1)
    expect(statsBefore.summary.revenueVnd).toBe(7_500_000)
    expect(seatsBefore.get(String(cls.id))).toBe(1)

    // 1. Lookup summary: returns counts + codes only, blocks hard delete due to payment
    const summary = await lookupPrivacyDataByPhone(payload, {
      phone: '+84 912 345 678',
      reason: 'Khách yêu cầu xem dữ liệu qua số 0912345678',
      user: admin,
      now,
    })
    expect(summary.maskedPhone).toBe('09xx xxx 678')
    expect(summary.counts).toEqual({
      registrations: 1,
      activities: 3,
      payments: 1,
      studentStories: 1,
      total: 6,
    })
    expect(summary.registrations[0]?.code).toBe(paidReg.code)
    expect(summary.eligibility.canHardDelete).toBe(false)
    expect(summary.eligibility.defaultMode).toBe('anonymize')

    // 2. Attempting hard delete when payments exist MUST be rejected (409)
    await expectPrivacyError(
      executePrivacyDataRequest(payload, {
        phone: customerPhone,
        mode: 'delete',
        confirmLast4: '5678',
        reason: 'Thử xóa phiếu đã có khoản thu',
        user: admin,
        now,
      }),
      'DELETE_BLOCKED_HAS_PAYMENTS',
      409,
    )

    // 3. Export JSON & UTF-8 BOM CSV
    const jsonExport = await exportPrivacyDataByPhone(payload, {
      phone: customerPhone,
      format: 'json',
      user: admin,
      now,
    })
    expect(jsonExport.filename).toContain('09xx-xxx-678')
    expect(jsonExport.filename).not.toContain('0912345678')
    const parsedExport = JSON.parse(jsonExport.content) as {
      registrations: Array<{ code: string; fullName: string }>
      payments: Array<{ amountVnd: number }>
      studentStories: Array<{ slug: string }>
    }
    expect(parsedExport.registrations[0]?.code).toBe(paidReg.code)
    expect(parsedExport.payments[0]?.amountVnd).toBe(7_500_000)
    expect(parsedExport.studentStories[0]?.slug).toBe('cau-chuyen-minh-quan-e703')

    const csvExport = await exportPrivacyDataByPhone(payload, {
      phone: customerPhone,
      format: 'csv',
      user: admin,
      now,
    })
    expect(csvExport.content.startsWith(PRIVACY_UTF8_BOM)).toBe(true)
    expect(csvExport.content).toContain(paidReg.code)
    expect(csvExport.content).toContain('7500000')

    // 4. Execute Anonymization
    const anonResult = await executePrivacyDataRequest(payload, {
      phone: customerPhone,
      mode: 'anonymize',
      confirmLast4: '5678',
      reason: 'Khách yêu cầu ẩn danh theo Nghị định 13/2023/NĐ-CP',
      user: admin,
      now,
    })
    expect(anonResult.mode).toBe('anonymize')
    expect(anonResult.affectedRegistrations).toBe(1)
    expect(anonResult.affectedActivities).toBe(2) // piiCallAct + resubmitAct redacted
    expect(anonResult.affectedPayments).toBe(1)
    expect(anonResult.affectedStudentStories).toBe(1)

    // Verify registration PII wiped while financial & status fields intact
    const updatedReg = await payload.findByID({
      collection: 'registrations',
      id: paidReg.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(updatedReg.fullName).toBe(ANONYMIZED_FULL_NAME)
    expect(isAnonymizedPhoneHash(updatedReg.phone)).toBe(true)
    expect(updatedReg.phone).not.toBe(customerPhone)
    expect(updatedReg.email).toBeNull()
    expect(updatedReg.zalo).toBeNull()
    expect(updatedReg.note).toBeNull()
    expect(updatedReg.internalNote).toBeNull()
    expect(updatedReg.anonymizedAt).toBeTruthy()
    expect(updatedReg.status).toBe('PAID')
    expect(updatedReg.amountDueVnd).toBe(7_500_000)

    // Verify activity PII redaction & non-PII preservation
    const [reloadedStatusAct, reloadedCallAct, reloadedResubmitAct, reloadedPayment] =
      await Promise.all([
        payload.findByID({
          collection: 'registration-activities',
          id: statusAct.id,
          depth: 0,
          overrideAccess: true,
        }),
        payload.findByID({
          collection: 'registration-activities',
          id: piiCallAct.id,
          depth: 0,
          overrideAccess: true,
        }),
        payload.findByID({
          collection: 'registration-activities',
          id: resubmitAct.id,
          depth: 0,
          overrideAccess: true,
        }),
        payload.findByID({
          collection: 'payments',
          id: payment.id,
          depth: 0,
          overrideAccess: true,
        }),
      ])
    expect(reloadedStatusAct.note).toBe('Xác nhận đã thu đủ học phí.')
    expect(reloadedStatusAct.toStatus).toBe('PAID')
    expect(reloadedCallAct.note).toBe(REDACTED_ACTIVITY_NOTE)
    expect(reloadedResubmitAct.note).toBe(REDACTED_ACTIVITY_NOTE)
    expect(reloadedPayment.amountVnd).toBe(7_500_000)
    expect(reloadedPayment.status).toBe('recorded')
    expect(reloadedPayment.bankRef).toBe('FT20261210E703')
    expect(reloadedPayment.note).toBe(REDACTED_ACTIVITY_NOTE)

    // Verify student story transitioned to draft (BR-STY-01) and studentPhone cleared
    const updatedStory = await payload.findByID({
      collection: 'student-stories',
      id: story.id,
      draft: true,
      depth: 0,
      overrideAccess: true,
    })
    expect(updatedStory._status).toBe('draft')
    expect(updatedStory.consentConfirmed).toBe(false)
    expect(updatedStory.studentPhone).toBeNull()

    // Verify E5-12 stats (revenue, funnel, totalNew, paidCount) & seatsTaken are 100% UNCHANGED!
    const statsAfter = await getAdminStatsData(payload, {
      user: admin,
      searchParams: { preset: '30d' },
      now,
    })
    const seatsAfter = await loadSeatsTakenByClassIds(payload, [cls.id])
    expect(statsAfter.summary).toEqual(statsBefore.summary)
    expect(statsAfter.funnel).toEqual(statsBefore.funnel)
    expect(seatsAfter.get(String(cls.id))).toBe(seatsBefore.get(String(cls.id)))

    // Verify all 4 audit logs exist, contain masked phone only, and never store full customer phone
    const logs = await loadRecentPrivacyAuditLogs(payload, { user: admin, limit: 20 })
    expect(logs.map((l) => l.action).sort()).toEqual([
      'anonymize',
      'export_csv',
      'export_json',
      'lookup',
    ])
    for (const log of logs) {
      expect(isMaskedAuditPhone(log.maskedPhone)).toBe(true)
      expect(log.maskedPhone).toBe('09xx xxx 678')
      expect(log.reason).not.toContain('0912345678')
    }
  })

  it('hard-deletes a HELD registration with zero payments inside a locked transaction, frees the class seat, and unpublishes related student stories', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin Delete' })
    const { course, cls } = await seedCourseAndClass(admin)
    const customerPhone = '0988111222'
    const now = new Date()

    const heldReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Trần Gia Bảo',
        phone: customerPhone,
        course: course.id,
        class: cls.id,
        source: 'web',
        amountDueVnd: 7_500_000,
        heldAt: toUtcIso(now),
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: heldReg.id,
        kind: 'status_change',
        fromStatus: 'CONTACTED',
        toStatus: 'HELD',
        note: 'Giữ chỗ lớp K01',
        at: toUtcIso(now),
      },
      overrideAccess: true,
    })

    const story = await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện Gia Bảo',
        slug: 'cau-chuyen-gia-bao-e703',
        studentName: 'Gia Bảo',
        studentPhone: customerPhone,
        course: course.id,
        outcomeHeadline: 'Tốt nghiệp khóa UAV',
        consentConfirmed: true,
        consentNote: 'Email xác nhận ngày 09/12/2026',
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Seat is taken before delete
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id))).toBe(1)

    // Wrong last 4 digits rejected
    await expectPrivacyError(
      executePrivacyDataRequest(payload, {
        phone: customerPhone,
        mode: 'delete',
        confirmLast4: '9999',
        reason: 'Khách yêu cầu xóa dữ liệu',
        user: admin,
        now,
      }),
      'INVALID_CONFIRMATION',
      400,
    )

    // Execute hard delete with valid confirmation
    const delResult = await executePrivacyDataRequest(payload, {
      phone: customerPhone,
      mode: 'delete',
      confirmLast4: '1222',
      reason: 'Khách hủy nhu cầu và yêu cầu xóa dữ liệu cá nhân',
      user: admin,
      now,
    })
    expect(delResult.mode).toBe('delete')
    expect(delResult.affectedRegistrations).toBe(1)
    expect(delResult.affectedActivities).toBe(1)
    expect(delResult.affectedStudentStories).toBe(1)

    // Registration and activities are permanently gone
    const remainingRegs = await payload.find({
      collection: 'registrations',
      where: { id: { equals: heldReg.id } },
      overrideAccess: true,
    })
    expect(remainingRegs.totalDocs).toBe(0)

    const remainingActs = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: heldReg.id } },
      overrideAccess: true,
    })
    expect(remainingActs.totalDocs).toBe(0)

    // Seat returned atomically to class (seatsTaken 1 -> 0)
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id)) ?? 0).toBe(0)

    // Student story moved to draft
    const updatedStory = await payload.findByID({
      collection: 'student-stories',
      id: story.id,
      draft: true,
      depth: 0,
      overrideAccess: true,
    })
    expect(updatedStory._status).toBe('draft')
    expect(updatedStory.studentPhone).toBeNull()
  })

  it('rejects consultant, editor, inactive admin, and guests (403/401), enforces immutable audit logs via API, and rate-limits excessive lookups', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin Auth' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant Auth' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor Auth' })
    const inactiveAdmin = await createUser(payload, {
      roles: ['admin'],
      name: 'Inactive Admin',
      active: false,
    })

    // Non-admin & unauthenticated actors denied on every service method
    for (const denied of [consultant, editor, inactiveAdmin]) {
      await expectPrivacyError(
        lookupPrivacyDataByPhone(payload, { phone: '0912345678', user: denied }),
        'FORBIDDEN',
        403,
      )
      await expectPrivacyError(
        exportPrivacyDataByPhone(payload, { phone: '0912345678', format: 'json', user: denied }),
        'FORBIDDEN',
        403,
      )
      await expectPrivacyError(
        executePrivacyDataRequest(payload, {
          phone: '0912345678',
          mode: 'anonymize',
          confirmLast4: '5678',
          reason: 'Không có quyền',
          user: denied,
        }),
        'FORBIDDEN',
        403,
      )
      await expectPrivacyError(
        loadRecentPrivacyAuditLogs(payload, { user: denied }),
        'FORBIDDEN',
        403,
      )
    }

    await expectPrivacyError(
      lookupPrivacyDataByPhone(payload, { phone: '0912345678', user: null }),
      'UNAUTHORIZED',
      401,
    )

    // Perform 1 valid lookup as admin to create an audit log
    await lookupPrivacyDataByPhone(payload, { phone: '0912345678', user: admin })

    // Admin can read audit logs via Payload API; consultant, editor & guest cannot
    const adminAuditList = await payload.find({
      collection: 'privacy-audit-logs',
      user: admin,
      overrideAccess: false,
    })
    expect(adminAuditList.totalDocs).toBe(1)
    const auditId = adminAuditList.docs[0]!.id

    await expect(
      payload.find({ collection: 'privacy-audit-logs', user: consultant, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'privacy-audit-logs', user: editor, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'privacy-audit-logs', overrideAccess: false }),
    ).rejects.toThrow()

    // Audit log is strictly immutable via Payload API — even Admin cannot create, update, or delete
    await expect(
      payload.create({
        collection: 'privacy-audit-logs',
        data: {
          actor: admin.id,
          actorName: 'Giả mạo',
          at: toUtcIso(new Date()),
          action: 'lookup',
          maskedPhone: '09xx xxx 678',
          reason: 'Cố tạo tay qua API',
          affectedRegistrations: 0,
          affectedActivities: 0,
          affectedPayments: 0,
          affectedStudentStories: 0,
          affectedTotal: 0,
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'privacy-audit-logs',
        id: auditId,
        data: { reason: 'Sửa nhật ký' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'privacy-audit-logs',
        id: auditId,
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Rate limit check: consume remaining lookups up to PRIVACY_LOOKUP_RATE_LIMIT_MAX, next fails with 429
    const fixedNow = new Date()
    resetPrivacyLookupRateLimiter()
    for (let i = 0; i < PRIVACY_LOOKUP_RATE_LIMIT_MAX; i += 1) {
      await lookupPrivacyDataByPhone(payload, {
        phone: '0912345678',
        user: admin,
        now: fixedNow,
      })
    }
    await expectPrivacyError(
      lookupPrivacyDataByPhone(payload, {
        phone: '0912345678',
        user: admin,
        now: fixedNow,
      }),
      'RATE_LIMITED',
      429,
    )
  })
})
