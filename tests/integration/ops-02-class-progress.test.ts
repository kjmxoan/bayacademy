import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadAdminTodayTasks } from '@/lib/admin-dashboard'
import { createClassCompletePostHandler } from '@/lib/class-complete-handlers'
import { queryAdminClassList } from '@/lib/class-list'
import { completeFinishedClass, getClassStudentsPanelData } from '@/lib/class-progress'
import { transitionRegistration } from '@/lib/registration-transition'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

// Fixed anchor "now": 2026-12-15 10:00 VN (= 2026-12-15T03:00:00.000Z)
const FIXED_NOW = new Date('2026-12-15T03:00:00.000Z')
const SITE_ORIGIN = 'https://bayacademy.com.vn'
const TEST_USER_PASSWORD = 'BayAcademy!2026#Test'

async function loginAndGetCookie(email: string): Promise<string> {
  const res = await payload.login({
    collection: 'users',
    data: { email, password: TEST_USER_PASSWORD },
  })
  return `${payload.config.cookiePrefix}-token=${res.token}`
}

async function setupBaseFixture() {
  const [admin, consultantA, consultantB, editor] = await Promise.all([
    createUser(payload, { roles: ['admin'], name: 'Admin OPS02' }),
    createUser(payload, { roles: ['consultant'], name: 'Tư vấn A' }),
    createUser(payload, { roles: ['consultant'], name: 'Tư vấn B' }),
    createUser(payload, { roles: ['editor'], name: 'Biên tập viên OPS02' }),
  ])

  const location = await payload.create({
    collection: 'locations',
    data: { name: 'Sân bay Hòa Lạc OPS02', slug: 'hoa-lac-ops02', city: 'Hà Nội', active: true },
    overrideAccess: true,
  })

  const course = await payload.create({
    collection: 'courses',
    data: {
      title: 'Khóa Bay UAV OPS02',
      slug: 'khoa-bay-uav-ops02',
      acceptsWaitlist: true,
      availableLocations: [location.id],
      _status: 'published',
    },
    overrideAccess: true,
  })

  // Finished class (ended 2026-12-10 < 2026-12-15 VN)
  const finishedClass = await payload.create({
    collection: 'classes',
    data: {
      name: 'Lớp Đã Kết Thúc OPS02',
      course: course.id,
      location: location.id,
      startDate: '2026-12-08T01:00:00.000Z',
      endDate: '2026-12-10T09:00:00.000Z',
      capacity: 10,
      priceVnd: 8_000_000,
      publishStatus: 'published',
      _status: 'published',
    },
    overrideAccess: true,
  })

  // Ongoing class (2026-12-14 -> 2026-12-16 VN includes 2026-12-15)
  const ongoingClass = await payload.create({
    collection: 'classes',
    data: {
      name: 'Lớp Đang Đào Tạo OPS02',
      course: course.id,
      location: location.id,
      startDate: '2026-12-14T01:00:00.000Z',
      endDate: '2026-12-16T09:00:00.000Z',
      capacity: 8,
      priceVnd: 8_000_000,
      publishStatus: 'published',
      _status: 'published',
    },
    overrideAccess: true,
  })

  // Cancelled finished-date class
  const cancelledClass = await payload.create({
    collection: 'classes',
    context: { allowClassCancel: true },
    data: {
      name: 'Lớp Đã Hủy OPS02',
      course: course.id,
      location: location.id,
      startDate: '2026-12-01T01:00:00.000Z',
      endDate: '2026-12-03T09:00:00.000Z',
      capacity: 8,
      priceVnd: 8_000_000,
      publishStatus: 'cancelled',
      _status: 'published',
    },
    overrideAccess: true,
  })

  return {
    admin,
    consultantA,
    consultantB,
    editor,
    location,
    course,
    finishedClass,
    ongoingClass,
    cancelledClass,
  }
}

async function createReg(params: {
  courseId: number
  classId: number
  fullName: string
  phone: string
  status: 'NEW' | 'CONTACTED' | 'WAITING' | 'HELD' | 'PAID' | 'COMPLETED' | 'CANCELLED'
  assignedTo?: number | null
  paidAt?: string | null
  certificateNumber?: string | null
}) {
  return payload.create({
    collection: 'registrations',
    context: { allowInitialStatus: true, allowAssignmentChange: true },
    data: {
      code: '',
      fullName: params.fullName,
      phone: params.phone,
      course: params.courseId,
      class: params.classId,
      type: 'class',
      status: params.status,
      source: 'web',
      consentConfirmed: true,
      consentAt: '2026-12-01T02:00:00.000Z',
      lastActivityAt: '2026-12-05T02:00:00.000Z',
      amountDueVnd: 8_000_000,
      ...(params.assignedTo !== undefined && params.assignedTo !== null
        ? { assignedTo: params.assignedTo }
        : {}),
      ...(params.paidAt ? { paidAt: params.paidAt } : {}),
      ...(params.certificateNumber ? { certificateNumber: params.certificateNumber } : {}),
    },
    overrideAccess: true,
  })
}

describe('OPS-02 — Class progress tracking, roster RBAC, bulk completion endpoint, idempotency & certificateNumber (integration)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('completes PAID students on a finished class, skips non-PAID, blocks non-finished (409) & non-admin (403), is idempotent on repeat calls (no duplicate history), and updates dashboard counts', async () => {
    const {
      admin,
      consultantA,
      consultantB,
      editor,
      course,
      finishedClass,
      ongoingClass,
      cancelledClass,
    } = await setupBaseFixture()

    const paid1 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Nguyễn Văn An',
      phone: '0901234111',
      status: 'PAID',
      assignedTo: consultantA.id,
      paidAt: '2026-12-06T03:00:00.000Z',
    })
    const paid2 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Trần Thị Bình',
      phone: '0912345222',
      status: 'PAID',
      assignedTo: consultantB.id,
      paidAt: '2026-12-07T03:00:00.000Z',
    })
    const held1 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Lê Minh Châu',
      phone: '0933456333',
      status: 'HELD',
      assignedTo: null,
    })
    const cancelled1 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Phạm Quốc Dũng',
      phone: '0984567444',
      status: 'CANCELLED',
      assignedTo: consultantA.id,
    })

    // --- 1. ClassListView student counts strictly respect `overrideAccess: false` ---
    const [adminList, consultantAList, editorList] = await Promise.all([
      queryAdminClassList(payload, {
        user: admin,
        filters: { phase: 'finished', uncompleted: true },
        now: FIXED_NOW,
      }),
      queryAdminClassList(payload, {
        user: consultantA,
        filters: { phase: 'finished' },
        now: FIXED_NOW,
      }),
      queryAdminClassList(payload, {
        user: editor,
        filters: { phase: 'finished' },
        now: FIXED_NOW,
      }),
    ])

    // Admin sees 1 uncompleted finished class with exact counts (2 PAID, 1 HELD)
    expect(adminList?.onlyUncompleted).toBe(true)
    expect(adminList?.rows).toHaveLength(1)
    expect(adminList?.rows[0]).toMatchObject({
      id: finishedClass.id,
      canViewStudents: true,
      paidCount: 2,
      heldCount: 1,
      completedCount: 0,
    })

    // Consultant A only sees their own + unassigned registrations (paid1 + held1, NOT paid2 belonging to Consultant B)
    const consultantRow = consultantAList?.rows.find((r) => r.id === finishedClass.id)
    expect(consultantRow).toMatchObject({
      canViewStudents: true,
      paidCount: 1,
      heldCount: 1,
    })

    // Editor cannot see registration counts
    const editorRow = editorList?.rows.find((r) => r.id === finishedClass.id)
    expect(editorRow).toMatchObject({
      canViewStudents: false,
      paidCount: 0,
      heldCount: 0,
    })

    // --- 2. Roster panel RBAC & masked phones ---
    expect(
      await getClassStudentsPanelData(payload, {
        classId: finishedClass.id,
        user: editor,
        now: FIXED_NOW,
      }),
    ).toBeNull()

    const consultantRoster = await getClassStudentsPanelData(payload, {
      classId: finishedClass.id,
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(consultantRoster?.canCompleteClass).toBe(false)
    // Consultant A sees paid1 (own), held1 (unassigned), cancelled1 (own) — NOT paid2 (consultant B)
    expect(consultantRoster?.items.map((i) => i.id).sort()).toEqual(
      [paid1.id, held1.id, cancelled1.id].sort(),
    )
    expect(consultantRoster?.items.find((i) => i.id === paid1.id)?.maskedPhone).toBe('090****111')

    const adminRoster = await getClassStudentsPanelData(payload, {
      classId: finishedClass.id,
      user: admin,
      now: FIXED_NOW,
    })
    expect(adminRoster?.canCompleteClass).toBe(true)
    expect(adminRoster?.items).toHaveLength(4)

    // --- 3. Dashboard counts before completion ---
    const dashBefore = await loadAdminTodayTasks(payload, {
      user: admin,
      overdueCount: 0,
      now: FIXED_NOW,
    })
    expect(dashBefore.ongoingClassesCount).toBe(1)
    expect(dashBefore.uncompletedFinishedClassesCount).toBe(1)

    // --- 4. Endpoint POST /api/admin/classes/:id/complete RBAC & preconditions ---
    const handler = createClassCompletePostHandler({
      getPayloadInstance: async () => payload,
      now: () => FIXED_NOW,
      env: { NEXT_PUBLIC_SITE_URL: SITE_ORIGIN },
    })

    const [adminCookie, consultantCookie, editorCookie] = await Promise.all([
      loginAndGetCookie(admin.email),
      loginAndGetCookie(consultantA.email),
      loginAndGetCookie(editor.email),
    ])

    const makeReq = (classId: number, cookie?: string) =>
      new Request(`${SITE_ORIGIN}/api/admin/classes/${classId}/complete`, {
        method: 'POST',
        headers: {
          origin: SITE_ORIGIN,
          host: 'bayacademy.com.vn',
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify({}),
      })

    // Unauthenticated -> 401
    const guestRes = await handler(makeReq(finishedClass.id), {
      params: Promise.resolve({ id: String(finishedClass.id) }),
    })
    expect(guestRes.status).toBe(401)

    // Consultant -> 403
    const consultantRes = await handler(makeReq(finishedClass.id, consultantCookie), {
      params: Promise.resolve({ id: String(finishedClass.id) }),
    })
    expect(consultantRes.status).toBe(403)

    // Editor -> 403
    const editorRes = await handler(makeReq(finishedClass.id, editorCookie), {
      params: Promise.resolve({ id: String(finishedClass.id) }),
    })
    expect(editorRes.status).toBe(403)

    // Ongoing (not finished) class -> 409
    const ongoingRes = await handler(makeReq(ongoingClass.id, adminCookie), {
      params: Promise.resolve({ id: String(ongoingClass.id) }),
    })
    expect(ongoingRes.status).toBe(409)
    expect(((await ongoingRes.json()) as { code: string }).code).toBe('CLASS_NOT_FINISHED')

    // Cancelled class -> 409
    const cancelledRes = await handler(makeReq(cancelledClass.id, adminCookie), {
      params: Promise.resolve({ id: String(cancelledClass.id) }),
    })
    expect(cancelledRes.status).toBe(409)
    expect(((await cancelledRes.json()) as { code: string }).code).toBe('CLASS_CANCELLED')

    // --- 5. First completion call on finished class ---
    const firstRes = await handler(makeReq(finishedClass.id, adminCookie), {
      params: Promise.resolve({ id: String(finishedClass.id) }),
    })
    expect(firstRes.status).toBe(200)
    const firstBody = (await firstRes.json()) as {
      ok: boolean
      completedCount: number
      skippedCount: number
      failedCount: number
      alreadyCompleted: boolean
      completedIds: number[]
      auditLogId: number | null
    }
    expect(firstBody).toMatchObject({
      ok: true,
      completedCount: 2,
      skippedCount: 2,
      failedCount: 0,
      alreadyCompleted: false,
    })
    expect(firstBody.completedIds.sort()).toEqual([paid1.id, paid2.id].sort())
    expect(firstBody.auditLogId).toBeGreaterThan(0)

    // Verify exact DB statuses after completion
    const [rPaid1, rPaid2, rHeld1, rCancelled1] = await Promise.all([
      payload.findByID({ collection: 'registrations', id: paid1.id, overrideAccess: true }),
      payload.findByID({ collection: 'registrations', id: paid2.id, overrideAccess: true }),
      payload.findByID({ collection: 'registrations', id: held1.id, overrideAccess: true }),
      payload.findByID({ collection: 'registrations', id: cancelled1.id, overrideAccess: true }),
    ])
    expect(rPaid1.status).toBe('COMPLETED')
    expect(rPaid2.status).toBe('COMPLETED')
    expect(rHeld1.status).toBe('HELD')
    expect(rCancelled1.status).toBe('CANCELLED')

    // Verify 2 status_change activities created with actor = current Admin
    const activitiesAfterFirst = await payload.find({
      collection: 'registration-activities',
      where: {
        and: [{ kind: { equals: 'status_change' } }, { toStatus: { equals: 'COMPLETED' } }],
      },
      depth: 0,
      overrideAccess: true,
    })
    expect(activitiesAfterFirst.totalDocs).toBe(2)
    for (const act of activitiesAfterFirst.docs) {
      expect(act.actor).toBe(admin.id)
      expect(act.fromStatus).toBe('PAID')
    }

    // Verify 1 system-audit-logs entry written with action = 'class_complete'
    const auditsAfterFirst = await payload.find({
      collection: 'system-audit-logs',
      where: { action: { equals: 'class_complete' } },
      depth: 0,
      overrideAccess: true,
    })
    expect(auditsAfterFirst.totalDocs).toBe(1)

    // --- 6. Second call on same finished class -> idempotent, ZERO duplicate history ---
    const secondRes = await handler(makeReq(finishedClass.id, adminCookie), {
      params: Promise.resolve({ id: String(finishedClass.id) }),
    })
    expect(secondRes.status).toBe(200)
    const secondBody = (await secondRes.json()) as {
      ok: boolean
      completedCount: number
      skippedCount: number
      alreadyCompleted: boolean
      auditLogId: number | null
    }
    expect(secondBody).toMatchObject({
      ok: true,
      completedCount: 0,
      skippedCount: 4,
      alreadyCompleted: true,
      auditLogId: null,
    })

    const activitiesAfterSecond = await payload.count({
      collection: 'registration-activities',
      where: {
        and: [{ kind: { equals: 'status_change' } }, { toStatus: { equals: 'COMPLETED' } }],
      },
      overrideAccess: true,
    })
    expect(activitiesAfterSecond.totalDocs).toBe(2)

    const auditsAfterSecond = await payload.count({
      collection: 'system-audit-logs',
      where: { action: { equals: 'class_complete' } },
      overrideAccess: true,
    })
    expect(auditsAfterSecond.totalDocs).toBe(1)

    // --- 7. Dashboard uncompletedFinishedClassesCount drops from 1 -> 0 ---
    const dashAfter = await loadAdminTodayTasks(payload, {
      user: admin,
      overdueCount: 0,
      now: FIXED_NOW,
    })
    expect(dashAfter.uncompletedFinishedClassesCount).toBe(0)
  })

  it('continues processing remaining PAID registrations when one fails inside the sequential batch and reports per-ticket errors', async () => {
    const { admin, course, finishedClass } = await setupBaseFixture()

    const regA = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Học viên Lỗi',
      phone: '0901000001',
      status: 'PAID',
      paidAt: '2026-12-06T03:00:00.000Z',
    })
    const regB = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Học viên Thành Công',
      phone: '0901000002',
      status: 'PAID',
      paidAt: '2026-12-06T04:00:00.000Z',
    })

    const result = await completeFinishedClass(payload, {
      classId: finishedClass.id,
      actor: admin,
      now: FIXED_NOW,
      transitionFn: async (p, params) => {
        if (Number(params.registrationId) === regA.id) {
          throw new Error('Lỗi giả lập ở phiếu đầu tiên')
        }
        return transitionRegistration(p, params)
      },
    })

    expect(result.completedCount).toBe(1)
    expect(result.failedCount).toBe(1)
    expect(result.completedIds).toEqual([regB.id])
    expect(result.errors).toHaveLength(1)
    expect(result.errors[0]).toMatchObject({
      registrationId: regA.id,
      code: regA.code,
      message: 'Lỗi giả lập ở phiếu đầu tiên',
    })

    const [afterA, afterB] = await Promise.all([
      payload.findByID({ collection: 'registrations', id: regA.id, overrideAccess: true }),
      payload.findByID({ collection: 'registrations', id: regB.id, overrideAccess: true }),
    ])
    expect(afterA.status).toBe('PAID')
    expect(afterB.status).toBe('COMPLETED')
  })

  it('enforces unique non-null certificateNumber, allows multiple blanks/nulls, and restricts edits to Admin only', async () => {
    const { admin, consultantA, course, finishedClass } = await setupBaseFixture()

    const reg1 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Học viên CC 1',
      phone: '0902000001',
      status: 'COMPLETED',
      assignedTo: consultantA.id,
    })
    const reg2 = await createReg({
      courseId: course.id,
      classId: finishedClass.id,
      fullName: 'Học viên CC 2',
      phone: '0902000002',
      status: 'COMPLETED',
      assignedTo: consultantA.id,
    })

    // Empty / whitespace strings normalize to null and do NOT conflict
    await payload.update({
      collection: 'registrations',
      id: reg1.id,
      data: { certificateNumber: '   ' },
      user: admin,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'registrations',
      id: reg2.id,
      data: { certificateNumber: '' },
      user: admin,
      overrideAccess: false,
    })

    // Admin assigns unique certificateNumber to reg1
    const updated1 = await payload.update({
      collection: 'registrations',
      id: reg1.id,
      data: { certificateNumber: '  BAY-UAV-2026-009  ' },
      user: admin,
      overrideAccess: false,
    })
    expect(updated1.certificateNumber).toBe('BAY-UAV-2026-009')

    // Duplicate certificateNumber on reg2 MUST be rejected
    await expect(
      payload.update({
        collection: 'registrations',
        id: reg2.id,
        data: { certificateNumber: 'BAY-UAV-2026-009' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Confirm reg2 still has null certificateNumber
    const reg2AfterDup = await payload.findByID({
      collection: 'registrations',
      id: reg2.id,
      overrideAccess: true,
    })
    expect(reg2AfterDup.certificateNumber ?? null).toBeNull()

    // Consultant CANNOT edit certificateNumber (field access update: isAdminField strips mutation)
    await payload.update({
      collection: 'registrations',
      id: reg1.id,
      data: { certificateNumber: 'HACKED-CERT-999' },
      user: consultantA,
      overrideAccess: false,
    })
    const reg1AfterConsultant = await payload.findByID({
      collection: 'registrations',
      id: reg1.id,
      overrideAccess: true,
    })
    expect(reg1AfterConsultant.certificateNumber).toBe('BAY-UAV-2026-009')
  })
})
