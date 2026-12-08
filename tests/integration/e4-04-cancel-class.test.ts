import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { hasCourseDisplayedClasses } from '@/domain/class'
import {
  cancelClass,
  ClassCancellationError,
  getClassCancelPanelState,
} from '@/lib/class-cancellation'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { mapCourseClassesToProps } from '@/lib/course-props'
import { resolveSlotFromDb } from '@/lib/placement'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import {
  getRegistrationTransitionPanelState,
  RegistrationTransitionError,
  transitionRegistration,
} from '@/lib/registration-transition'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

const FIXED_NOW = new Date('2027-01-15T03:00:00.000Z') // 10:00 VN

describe('E4-04 — Hủy lớp có xác nhận (BR-CLS-06, AC-CLS-04)', () => {
  let payload: Payload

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

  async function seedBaseFixture() {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e4-04@bayacademy.vn',
        name: 'Quản Trị E4-04',
        roles: ['admin'],
      }),
      createUser(payload, {
        email: 'tv-a-e4-04@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
      }),
      createUser(payload, {
        email: 'tv-b-e4-04@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
      }),
      createUser(payload, {
        email: 'editor-e4-04@bayacademy.vn',
        name: 'Biên Tập E4-04',
        roles: ['editor'],
      }),
    ])

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'san-bay-hoa-lac-e404',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'FPV Cinematic E4-04',
        slug: 'fpv-cinematic-e404',
        summary: 'Khóa FPV kiểm thử hủy lớp E4-04.',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        referencePriceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const cls = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV K01 Hủy Lớp',
        course: course.id,
        location: location.id,
        startDate: '2027-02-20T01:00:00.000Z',
        endDate: '2027-02-22T09:00:00.000Z',
        capacity: 6,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { admin, consultantA, consultantB, editor, location, course, cls }
  }

  it('AC-CLS-04 (hook guard): rejects direct publishStatus=cancelled without confirmation via both Admin access and Local API when HELD/PAID exist', async () => {
    const { admin, consultantA, course, cls } = await seedBaseFixture()

    await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Học Viên Giữ Chỗ',
          phone: '0911223344',
          course: course.id,
          class: cls.id,
          heldAt: FIXED_NOW.toISOString(),
          amountDueVnd: 7_500_000,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'PAID',
          fullName: 'Học Viên Đã Đóng Tiền',
          phone: '0911223355',
          course: course.id,
          class: cls.id,
          paidAt: FIXED_NOW.toISOString(),
          amountDueVnd: 7_500_000,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ])

    // 1. Direct Admin update (overrideAccess: false) -> rejected with Vietnamese affected count
    let adminErrText = ''
    try {
      await payload.update({
        collection: 'classes',
        id: cls.id,
        data: { publishStatus: 'cancelled' },
        user: admin,
        overrideAccess: false,
      })
    } catch (err) {
      adminErrText = JSON.stringify(err)
    }
    expect(adminErrText).toContain('2')
    expect(adminErrText).toContain('1')
    expect(adminErrText).toContain('Hủy lớp')

    // 2. Direct Local API update (overrideAccess: true, NO allowClassCancellation) -> ALSO rejected!
    await expect(
      payload.update({
        collection: 'classes',
        id: cls.id,
        data: { publishStatus: 'cancelled' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    // Class was NOT cancelled
    const unchanged = await payload.findByID({
      collection: 'classes',
      id: cls.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(unchanged.publishStatus ?? null).not.toBe('cancelled')
  })

  it('AC-CLS-04 (confirmed cancellation): previews non-PII affected list, cancels class atomically, releases HELD -> CONTACTED with activity, and marks PAID with needsRefundOrTransfer=true', async () => {
    const { admin, consultantA, consultantB, editor, course, cls } = await seedBaseFixture()

    const heldPhone1 = '0988111222'
    const heldPhone2 = '0988111333'
    const paidPhone = '0988111444'
    const newPhone = '0988111555'

    const [held1, held2, paidReg, newReg] = await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Nguyễn Văn Giữ Một',
          phone: heldPhone1,
          email: 'giu1@example.com',
          zalo: 'zalo-giu-1',
          course: course.id,
          class: cls.id,
          heldAt: '2027-01-10T02:00:00.000Z',
          amountDueVnd: 7_500_000,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Trần Thị Giữ Hai',
          phone: heldPhone2,
          course: course.id,
          class: cls.id,
          heldAt: '2027-01-11T02:00:00.000Z',
          amountDueVnd: 7_500_000,
          source: 'phone',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'PAID',
          fullName: 'Lê Minh Đã Thanh Toán',
          phone: paidPhone,
          email: 'paid@example.com',
          course: course.id,
          class: cls.id,
          paidAt: '2027-01-12T02:00:00.000Z',
          amountDueVnd: 7_500_000,
          assignedTo: consultantB.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'NEW',
          fullName: 'Phạm Chưa Giữ Chỗ',
          phone: newPhone,
          course: course.id,
          class: cls.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ])

    // 1. Preview panel is Admin-only and NEVER exposes phone/email/zalo
    expect(
      await getClassCancelPanelState(payload, { classId: cls.id, user: consultantA }),
    ).toBeNull()
    expect(await getClassCancelPanelState(payload, { classId: cls.id, user: editor })).toBeNull()
    expect(await getClassCancelPanelState(payload, { classId: cls.id, user: null })).toBeNull()

    const preview = await getClassCancelPanelState(payload, { classId: cls.id, user: admin })
    expect(preview).not.toBeNull()
    expect(preview?.isCancelled).toBe(false)
    expect(preview?.heldCount).toBe(2)
    expect(preview?.paidCount).toBe(1)
    expect(preview?.affectedRegistrations).toHaveLength(3)
    expect(preview?.affectedRegistrations.map((r) => r.code).sort()).toEqual(
      [held1.code, held2.code, paidReg.code].sort(),
    )
    const held1Row = preview?.affectedRegistrations.find((r) => r.id === held1.id)
    expect(held1Row).toMatchObject({
      code: held1.code,
      fullName: 'Nguyễn Văn Giữ Một',
      status: 'HELD',
      assignedToName: 'Tư Vấn A',
    })
    const held2Row = preview?.affectedRegistrations.find((r) => r.id === held2.id)
    expect(held2Row?.assignedToName).toBeNull()
    const paidRow = preview?.affectedRegistrations.find((r) => r.id === paidReg.id)
    expect(paidRow).toMatchObject({
      code: paidReg.code,
      fullName: 'Lê Minh Đã Thanh Toán',
      status: 'PAID',
      assignedToName: 'Tư Vấn B',
    })

    // Privacy invariant: zero phone/email/zalo in preview payload
    const previewJson = JSON.stringify(preview)
    expect(previewJson).not.toContain(heldPhone1)
    expect(previewJson).not.toContain(heldPhone2)
    expect(previewJson).not.toContain(paidPhone)
    expect(previewJson).not.toContain('giu1@example.com')
    expect(previewJson).not.toContain('paid@example.com')
    expect(previewJson).not.toContain('zalo-giu-1')
    expect(previewJson).not.toContain(newReg.code)

    // 2. Blank reason is rejected
    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: '   ',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED', statusCode: 400 })

    // 3. Confirmed cancellation executes atomically
    const reason = 'Sân bay bảo trì đột xuất'
    const result = await cancelClass(payload, {
      classId: cls.id,
      reason,
      user: admin,
      now: FIXED_NOW,
    })

    expect(result.classDoc.publishStatus).toBe('cancelled')
    expect(result.classDoc.cancelledAt).toBe(FIXED_NOW.toISOString())
    expect(result.classDoc.cancelReason).toBe(reason)
    expect(result.releasedHeldIds.sort((a, b) => a - b)).toEqual(
      [held1.id, held2.id].sort((a, b) => a - b),
    )
    expect(result.flaggedPaidIds).toEqual([paidReg.id])

    // Verify both HELD registrations transitioned to CONTACTED, cleared class & heldAt, got 1 activity
    for (const heldId of [held1.id, held2.id]) {
      const updated = await payload.findByID({
        collection: 'registrations',
        id: heldId,
        depth: 0,
        overrideAccess: true,
      })
      expect(updated.status).toBe('CONTACTED')
      expect(updated.class).toBeNull()
      expect(updated.heldAt).toBeNull()
      expect(updated.needsRefundOrTransfer).toBe(false)
      expect(updated.lastActivityAt).toBe(FIXED_NOW.toISOString())

      const acts = await payload.find({
        collection: 'registration-activities',
        where: { registration: { equals: heldId } },
        depth: 0,
        overrideAccess: true,
      })
      expect(acts.docs).toHaveLength(1)
      expect(acts.docs[0]).toMatchObject({
        kind: 'status_change',
        fromStatus: 'HELD',
        toStatus: 'CONTACTED',
        actor: admin.id,
        at: FIXED_NOW.toISOString(),
      })
      expect(acts.docs[0]?.note).toContain(`Lớp bị hủy: ${reason}`)
    }

    // Verify PAID registration stayed PAID, kept class reference, flagged needsRefundOrTransfer=true
    const updatedPaid = await payload.findByID({
      collection: 'registrations',
      id: paidReg.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(updatedPaid.status).toBe('PAID')
    expect(updatedPaid.class).toBe(cls.id)
    expect(updatedPaid.needsRefundOrTransfer).toBe(true)
    expect(updatedPaid.lastActivityAt).toBe(FIXED_NOW.toISOString())

    const paidActs = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: paidReg.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(paidActs.docs).toHaveLength(1)
    expect(paidActs.docs[0]?.kind).toBe('note')
    expect(paidActs.docs[0]?.actor).toBe(admin.id)
    expect(paidActs.docs[0]?.note).toContain(`Lớp bị hủy: ${reason}`)

    // Filterable in Admin list view for future E5-09 Dashboard alert
    const refundQueue = await payload.find({
      collection: 'registrations',
      where: { needsRefundOrTransfer: { equals: true } },
      depth: 0,
      user: admin,
      overrideAccess: false,
    })
    expect(refundQueue.docs.map((d) => d.id)).toEqual([paidReg.id])

    // NEW registration remained untouched
    const updatedNew = await payload.findByID({
      collection: 'registrations',
      id: newReg.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(updatedNew.status).toBe('NEW')
    expect(updatedNew.needsRefundOrTransfer).toBe(false)

    // Remaining seatsTaken reflects only the 1 PAID ticket (2 HELD seats were freed)
    const seatsMap = await loadSeatsTakenByClassIds(payload, [cls.id])
    expect(seatsMap.get(String(cls.id))).toBe(1)

    // Re-cancelling an already-cancelled class is rejected
    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: 'Thử hủy lần 2',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'ALREADY_CANCELLED', statusCode: 400 })
  })

  it('forbids consultant, editor, and unauthenticated users from cancelling classes (both via service and direct update)', async () => {
    const { consultantA, editor, cls } = await seedBaseFixture()

    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: 'Tư vấn viên thử hủy',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: 'Biên tập viên thử hủy',
        user: editor,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: 'Khách thử hủy',
        user: null,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', statusCode: 401 })

    // Editor cannot sneak publishStatus='cancelled' via direct collection update even with 0 registrations
    await expect(
      payload.update({
        collection: 'classes',
        id: cls.id,
        data: { publishStatus: 'cancelled' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Consultant has no update access on classes at all
    await expect(
      payload.update({
        collection: 'classes',
        id: cls.id,
        data: { publishStatus: 'cancelled' },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('rolls back the entire transaction atomically on mid-transaction error and fails closed when requireTxDb session is unavailable', async () => {
    const { admin, course, cls } = await seedBaseFixture()

    const [heldReg, paidReg] = await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Khách Rollback Giữ Chỗ',
          phone: '0977111222',
          course: course.id,
          class: cls.id,
          heldAt: '2027-01-10T02:00:00.000Z',
          amountDueVnd: 7_500_000,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'PAID',
          fullName: 'Khách Rollback Đã Đóng',
          phone: '0977111333',
          course: course.id,
          class: cls.id,
          paidAt: '2027-01-12T02:00:00.000Z',
          amountDueVnd: 7_500_000,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ])

    // 1. Mid-transaction error -> full rollback
    await expect(
      cancelClass(payload, {
        classId: cls.id,
        reason: 'Lỗi giữa chừng',
        user: admin,
        now: FIXED_NOW,
        _beforeCommitTestHook: async () => {
          throw new Error('SIMULATED_MID_TX_FAILURE')
        },
      }),
    ).rejects.toThrow('SIMULATED_MID_TX_FAILURE')

    const classAfterRollback = await payload.findByID({
      collection: 'classes',
      id: cls.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(classAfterRollback.publishStatus ?? null).not.toBe('cancelled')
    expect(classAfterRollback.cancelledAt ?? null).toBeNull()
    expect(classAfterRollback.cancelReason ?? null).toBeNull()

    const heldAfterRollback = await payload.findByID({
      collection: 'registrations',
      id: heldReg.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(heldAfterRollback.status).toBe('HELD')
    expect(heldAfterRollback.class).toBe(cls.id)
    expect(heldAfterRollback.heldAt).toBe('2027-01-10T02:00:00.000Z')

    const paidAfterRollback = await payload.findByID({
      collection: 'registrations',
      id: paidReg.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(paidAfterRollback.status).toBe('PAID')
    expect(paidAfterRollback.needsRefundOrTransfer).toBe(false)

    const actsAfterRollback = await payload.count({
      collection: 'registration-activities',
      where: {
        registration: { in: [heldReg.id, paidReg.id] },
      },
      overrideAccess: true,
    })
    expect(actsAfterRollback.totalDocs).toBe(0)

    // 2. Fail-closed when requireTxDb cannot access payload.db.sessions
    const brokenDbProxy = new Proxy(payload.db, {
      get(target, prop, receiver) {
        if (prop === 'sessions') {
          return {}
        }
        const val = Reflect.get(target, prop, receiver)
        return typeof val === 'function' ? val.bind(target) : val
      },
    })
    const brokenPayload = new Proxy(payload, {
      get(target, prop, receiver) {
        if (prop === 'db') {
          return brokenDbProxy
        }
        const val = Reflect.get(target, prop, receiver)
        return typeof val === 'function' ? val.bind(target) : val
      },
    })

    await expect(
      cancelClass(brokenPayload, {
        classId: cls.id,
        reason: 'Kiểm tra fail-closed',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ClassCancellationError &&
        err.code === 'LOCK_UNAVAILABLE' &&
        err.statusCode === 503,
    )
  })

  it('hides cancelled class from public listings/placements and blocks new public registrations and seat holds', async () => {
    const { admin, consultantA, location, course, cls } = await seedBaseFixture()

    // Create a schedule slot pointing to classes auto
    await payload.create({
      collection: 'slots',
      data: {
        key: 'home.schedule',
        label: 'Lịch khai giảng',
        enabled: true,
        mode: 'auto',
        allowedTypes: ['classes'],
        limit: 10,
        emptyBehavior: 'hide',
        autoRule: {
          sourceType: 'classes',
          statusFilter: 'upcoming_classes',
          sortBy: 'startDateAsc',
        },
      },
      overrideAccess: true,
    })

    // Before cancellation: class appears in home.schedule
    const beforeSlot = await resolveSlotFromDb(payload, 'home.schedule', { now: FIXED_NOW })
    expect(beforeSlot.items.some((item) => item.contentId === cls.id)).toBe(true)

    // Cancel class
    await cancelClass(payload, {
      classId: cls.id,
      reason: 'Không đủ học viên tối thiểu',
      user: admin,
      now: FIXED_NOW,
    })

    const cancelledCls = await payload.findByID({
      collection: 'classes',
      id: cls.id,
      depth: 0,
      overrideAccess: true,
    })

    // 1. Excluded from course page props, course display check, and home.schedule placement
    expect(
      mapCourseClassesToProps({
        classes: [
          {
            id: cancelledCls.id,
            name: cancelledCls.name,
            _status: cancelledCls._status,
            publishStatus: cancelledCls.publishStatus,
            startDate: cancelledCls.startDate,
            endDate: cancelledCls.endDate ?? null,
            capacity: cancelledCls.capacity,
            priceVnd: cancelledCls.priceVnd,
          },
        ],
        now: FIXED_NOW,
      }),
    ).toHaveLength(0)

    expect(
      hasCourseDisplayedClasses(
        [
          {
            _status: cancelledCls._status,
            publishStatus: cancelledCls.publishStatus,
            startDate: cancelledCls.startDate,
            endDate: cancelledCls.endDate ?? null,
            capacity: cancelledCls.capacity,
          },
        ],
        { now: FIXED_NOW },
      ),
    ).toBe(false)

    const afterSlot = await resolveSlotFromDb(payload, 'home.schedule', { now: FIXED_NOW })
    expect(afterSlot.items.some((item) => item.contentId === cls.id)).toBe(false)

    // 2. Public registration form (type=class) rejects cancelled class
    const publicClassRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.44',
      now: FIXED_NOW,
      input: {
        type: 'class',
        courseId: course.id,
        classId: cls.id,
        fullName: 'Khách Đăng Ký Lớp Hủy',
        phone: '0966123456',
        consentConfirmed: true,
        honeypot: '',
        startedAt: FIXED_NOW.getTime() - 10_000,
      },
    })
    expect(publicClassRes.ok).toBe(false)
    if (!publicClassRes.ok) {
      expect(publicClassRes.error).toContain('hủy')
    }

    // 3. Public waitlist referencing cancelled class is also rejected
    const publicWaitlistRes = await submitPublicRegistrationCore({
      payload,
      clientIp: '203.0.113.45',
      now: FIXED_NOW,
      input: {
        type: 'waitlist',
        courseId: course.id,
        classId: cls.id,
        preferredLocationId: location.id,
        fullName: 'Khách Chờ Tham Chiếu Lớp Hủy',
        phone: '0966123457',
        consentConfirmed: true,
        honeypot: '',
        startedAt: FIXED_NOW.getTime() - 10_000,
      },
    })
    expect(publicWaitlistRes.ok).toBe(false)

    // 4. Seat hold (CONTACTED -> HELD) rejects cancelled class and hides it from holdableClasses
    const contactedReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'early_bird',
        status: 'CONTACTED',
        fullName: 'Khách Đã Liên Hệ',
        phone: '0966123458',
        course: course.id,
        assignedTo: consultantA.id,
        source: 'phone',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    await expect(
      transitionRegistration(payload, {
        registrationId: contactedReg.id,
        to: 'HELD',
        classId: cls.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationTransitionError &&
        err.code === 'PRECONDITION_FAILED' &&
        err.message.includes('hủy'),
    )

    const panel = await getRegistrationTransitionPanelState(payload, {
      registrationId: contactedReg.id,
      user: consultantA,
    })
    expect(panel?.holdableClasses.some((c) => c.id === cls.id)).toBe(false)
  })
})
