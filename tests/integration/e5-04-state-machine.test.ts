import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { claimRegistration } from '@/lib/registration-assignment'
import {
  assertNoOpenRegistrationConflict,
  getRegistrationTransitionPanelState,
  mapOpenConflictDbError,
  RegistrationTransitionError,
  transitionRegistration,
} from '@/lib/registration-transition'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-08', '10:00:00')

describe('E5-04 — Registration state machine service (AC-REG-06, AC-REG-09, AC-REG-10 & unique conflict guard)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedFixture() {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin E5-04' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor E5-04' })
    const consultantA = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên A',
    })
    const consultantB = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên B',
    })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở Hà Nội', slug: 'ha-noi', city: 'Hà Nội', active: true },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Bay FPV',
        slug: 'khoa-bay-fpv',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const upcomingClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV · K10 (Sắp khai giảng)',
        course: course.id,
        location: location.id,
        startDate: '2027-01-20T01:00:00.000Z',
        endDate: '2027-01-22T10:00:00.000Z',
        capacity: 5,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const finishedClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV · K01 (Đã kết thúc)',
        course: course.id,
        location: location.id,
        startDate: '2026-11-01T01:00:00.000Z',
        endDate: '2026-11-03T10:00:00.000Z',
        capacity: 5,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return {
      admin,
      editor,
      consultantA,
      consultantB,
      location,
      course,
      upcomingClass,
      finishedClass,
    }
  }

  it('AC-REG-06: forbids consultant from releasing HELD seat (403); allows Admin with mandatory reason and logs exactly 1 status_change activity', async () => {
    const { admin, consultantA, course, upcomingClass } = await seedFixture()
    const earlier = new Date(FIXED_NOW.getTime() - 3_600_000).toISOString()

    const heldReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Học Viên Đang Giữ Chỗ',
        phone: '0911000001',
        course: course.id,
        class: upcomingClass.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: earlier,
        lastActivityAt: earlier,
        heldAt: earlier,
        amountDueVnd: 7_500_000,
      } as never,
      overrideAccess: true,
    })

    expect(
      (await loadSeatsTakenByClassIds(payload, [upcomingClass.id])).get(String(upcomingClass.id)),
    ).toBe(1)

    // Consultant trying HELD -> CONTACTED is rejected with 403 FORBIDDEN_TRANSITION
    await expect(
      transitionRegistration(payload, {
        registrationId: heldReg.id,
        to: 'CONTACTED',
        reason: 'Tư vấn viên tự trả chỗ',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN_TRANSITION',
      statusCode: 403,
    })

    // Consultant trying HELD -> CANCELLED is also rejected with 403 FORBIDDEN_TRANSITION
    await expect(
      transitionRegistration(payload, {
        registrationId: heldReg.id,
        to: 'CANCELLED',
        reason: 'Tư vấn viên tự hủy phiếu HELD',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'FORBIDDEN_TRANSITION',
      statusCode: 403,
    })

    // Admin trying HELD -> CONTACTED with blank reason is rejected with REASON_REQUIRED
    await expect(
      transitionRegistration(payload, {
        registrationId: heldReg.id,
        to: 'CONTACTED',
        reason: '   ',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'REASON_REQUIRED',
      statusCode: 400,
    })

    // Zero activities written so far
    const actsBefore = await payload.count({
      collection: 'registration-activities',
      where: { registration: { equals: heldReg.id } },
      overrideAccess: true,
    })
    expect(actsBefore.totalDocs).toBe(0)

    // Admin releasing HELD -> CONTACTED with reason succeeds, frees seat, updates lastActivityAt, logs 1 activity
    const result = await transitionRegistration(payload, {
      registrationId: heldReg.id,
      to: 'CONTACTED',
      reason: 'Khách xin dời lịch sang tháng sau, Admin trả chỗ lớp K10',
      user: admin,
      now: FIXED_NOW,
    })

    expect(result.registration.status).toBe('CONTACTED')
    expect(result.registration.lastActivityAt).toBe(FIXED_NOW.toISOString())
    expect(result.registration.heldAt).toBeNull()

    expect(result.activity.kind).toBe('status_change')
    expect(
      typeof result.activity.actor === 'object' ? result.activity.actor?.id : result.activity.actor,
    ).toBe(admin.id)
    expect(result.activity.fromStatus).toBe('HELD')
    expect(result.activity.toStatus).toBe('CONTACTED')
    expect(result.activity.note).toContain(upcomingClass.name)
    expect(result.activity.note).toContain('Khách xin dời lịch sang tháng sau')
    expect(result.activity.at).toBe(FIXED_NOW.toISOString())

    // Seat count drops from 1 to 0
    expect(
      (await loadSeatsTakenByClassIds(payload, [upcomingClass.id])).get(String(upcomingClass.id)) ??
        0,
    ).toBe(0)
  })

  it('AC-REG-10 & AC-REG-09: records exactly 1 status_change activity per valid transition, enforces preconditions/NOT_IMPLEMENTED_YET, and keeps status locked outside service', async () => {
    const { admin, consultantA, location, course, upcomingClass, finishedClass } =
      await seedFixture()

    const reg = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Học Viên Luồng Chuẩn',
        phone: '0922000001',
        course: course.id,
        class: upcomingClass.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    expect(reg.status).toBe('NEW')

    // Direct overrideAccess update WITHOUT allowStatusTransition context cannot bypass state machine
    const bypassed = await payload.update({
      collection: 'registrations',
      id: reg.id,
      data: { status: 'PAID' },
      overrideAccess: true,
    })
    expect(bypassed.status).toBe('NEW')

    // AC-REG-09: NEW -> PAID returns INVALID_TRANSITION
    await expect(
      transitionRegistration(payload, {
        registrationId: reg.id,
        to: 'PAID',
        reason: 'Nhảy cóc sang PAID',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
      statusCode: 400,
    })

    // NEW -> CONTACTED requires note or existing call activity
    await expect(
      transitionRegistration(payload, {
        registrationId: reg.id,
        to: 'CONTACTED',
        reason: '',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED' })

    const t1 = new Date(FIXED_NOW.getTime() + 1_000)
    const step1 = await transitionRegistration(payload, {
      registrationId: reg.id,
      to: 'CONTACTED',
      reason: 'Đã gọi tư vấn lịch khai giảng tháng 1',
      user: consultantA,
      now: t1,
    })
    expect(step1.registration.status).toBe('CONTACTED')

    // CONTACTED -> HELD is implemented in E5-05 (requires a target class)
    const heldCheckReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Học Viên Chờ Thanh Toán',
        phone: '0922000099',
        course: course.id,
        class: upcomingClass.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    // HELD -> PAID is implemented in E5-07 and rejects when recorded payments < amountDueVnd
    await expect(
      transitionRegistration(payload, {
        registrationId: heldCheckReg.id,
        to: 'PAID',
        user: consultantA,
        now: t1,
      }),
    ).rejects.toMatchObject({
      code: 'INSUFFICIENT_PAYMENT',
      statusCode: 400,
    })

    // CONTACTED -> WAITING fails without preferredLocation, succeeds when provided
    await expect(
      transitionRegistration(payload, {
        registrationId: reg.id,
        to: 'WAITING',
        user: consultantA,
        now: t1,
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' })

    const t2 = new Date(FIXED_NOW.getTime() + 2_000)
    const step2 = await transitionRegistration(payload, {
      registrationId: reg.id,
      to: 'WAITING',
      preferredLocationId: location.id,
      reason: 'Khách bận lịch tháng 1, chuyển chờ đợt sau tại Hà Nội',
      user: consultantA,
      now: t2,
    })
    expect(step2.registration.status).toBe('WAITING')

    const t3 = new Date(FIXED_NOW.getTime() + 3_000)
    const step3 = await transitionRegistration(payload, {
      registrationId: reg.id,
      to: 'CONTACTED',
      user: consultantA,
      now: t3,
    })
    expect(step3.registration.status).toBe('CONTACTED')

    // CONTACTED -> CANCELLED requires reason
    await expect(
      transitionRegistration(payload, {
        registrationId: reg.id,
        to: 'CANCELLED',
        reason: '',
        user: consultantA,
        now: t3,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED' })

    const t4 = new Date(FIXED_NOW.getTime() + 4_000)
    const step4 = await transitionRegistration(payload, {
      registrationId: reg.id,
      to: 'CANCELLED',
      reason: 'Khách báo hủy vì đi công tác dài ngày',
      cancelReasonType: 'schedule_conflict',
      user: consultantA,
      now: t4,
    })
    expect(step4.registration.status).toBe('CANCELLED')
    expect(step4.registration.cancelledAt).toBe(t4.toISOString())
    expect(step4.registration.cancelReason).toBe('Khách báo hủy vì đi công tác dài ngày')

    // AC-REG-10: Exactly 4 valid transitions -> exactly 4 status_change activities
    const acts = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: reg.id } },
      sort: 'at',
      depth: 0,
      overrideAccess: true,
    })
    expect(acts.totalDocs).toBe(4)
    expect(acts.docs.map((a) => ({ kind: a.kind, from: a.fromStatus, to: a.toStatus }))).toEqual([
      { kind: 'status_change', from: 'NEW', to: 'CONTACTED' },
      { kind: 'status_change', from: 'CONTACTED', to: 'WAITING' },
      { kind: 'status_change', from: 'WAITING', to: 'CONTACTED' },
      { kind: 'status_change', from: 'CONTACTED', to: 'CANCELLED' },
    ])

    // PAID -> COMPLETED checks class progressStatus === 'finished'
    const paidUpcoming = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'PAID',
        fullName: 'Học Viên Lớp Chưa Xong',
        phone: '0922000002',
        course: course.id,
        class: upcomingClass.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    await expect(
      transitionRegistration(payload, {
        registrationId: paidUpcoming.id,
        to: 'COMPLETED',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' })

    const paidFinished = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'PAID',
        fullName: 'Học Viên Đã Hoàn Thành',
        phone: '0922000003',
        course: course.id,
        class: finishedClass.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    const completed = await transitionRegistration(payload, {
      registrationId: paidFinished.id,
      to: 'COMPLETED',
      user: admin,
      now: FIXED_NOW,
    })
    expect(completed.registration.status).toBe('COMPLETED')
    expect(completed.activity.fromStatus).toBe('PAID')
    expect(completed.activity.toStatus).toBe('COMPLETED')
  })

  it('enforces consultant ownership scope (own tickets only; must claim unassigned first) and blocks editor/guest', async () => {
    const { admin, editor, consultantA, consultantB, course } = await seedFixture()

    const regForB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Của Tư Vấn B',
        phone: '0933000001',
        course: course.id,
        assignedTo: consultantB.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    const regUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Chưa Giao',
        phone: '0933000002',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Consultant A cannot transition Consultant B's registration
    await expect(
      transitionRegistration(payload, {
        registrationId: regForB.id,
        to: 'CONTACTED',
        reason: 'Thử chuyển phiếu của B',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ statusCode: 403 })

    // Editor and guest denied
    await expect(
      transitionRegistration(payload, {
        registrationId: regUnassigned.id,
        to: 'CONTACTED',
        reason: 'Editor thử chuyển',
        user: editor,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ statusCode: 403 })

    await expect(
      transitionRegistration(payload, {
        registrationId: regUnassigned.id,
        to: 'CONTACTED',
        reason: 'Khách thử chuyển',
        user: null,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ statusCode: 401 })

    // E5-06: Consultant A MUST claim an unassigned registration via "Nhận phiếu" before transitioning
    await expect(
      transitionRegistration(payload, {
        registrationId: regUnassigned.id,
        to: 'CONTACTED',
        reason: 'Tư vấn A thử liên hệ khi chưa nhận phiếu',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'NOT_ASSIGNED',
      statusCode: 403,
      message: 'Hãy bấm Nhận phiếu trước khi xử lý.',
    })

    // After claiming via "Nhận phiếu", Consultant A CAN transition it
    await claimRegistration(payload, {
      registrationId: regUnassigned.id,
      user: consultantA,
      now: FIXED_NOW,
    })
    const transitioned = await transitionRegistration(payload, {
      registrationId: regUnassigned.id,
      to: 'CONTACTED',
      reason: 'Tư vấn A liên hệ sau khi đã nhận phiếu',
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(transitioned.registration.status).toBe('CONTACTED')

    // Admin retains full transition access even on unassigned registrations
    const regUnassignedForAdmin = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Chưa Giao Admin Xử Lý',
        phone: '0933000003',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    const adminTransitioned = await transitionRegistration(payload, {
      registrationId: regUnassignedForAdmin.id,
      to: 'CONTACTED',
      reason: 'Admin liên hệ trực tiếp',
      user: admin,
      now: FIXED_NOW,
    })
    expect(adminTransitioned.registration.status).toBe('CONTACTED')
  })

  it('keeps CANCELLED/COMPLETED terminal per docs/03 and guards open-registration unique-index conflicts with a friendly error citing the existing code', async () => {
    const { admin, course } = await seedFixture()

    const cancelledReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'waitlist',
        status: 'CANCELLED',
        fullName: 'Khách Đã Hủy',
        phone: '0944000001',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    const openReg = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Đã Mở Phiếu Mới',
        phone: '0944000001',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Per docs/03-business-rules.md (BR-REG-04), CANCELLED is terminal -> INVALID_TRANSITION
    await expect(
      transitionRegistration(payload, {
        registrationId: cancelledReg.id,
        to: 'CONTACTED',
        reason: 'Thử mở lại phiếu đã hủy',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_TRANSITION',
      statusCode: 400,
    })

    // Defensive helper for reopening into open status catches existing open ticket with clear 409 message (never 500)
    await expect(
      assertNoOpenRegistrationConflict({
        payload,
        phone: '0944000001',
        courseId: course.id,
        excludeRegistrationId: cancelledReg.id,
      }),
    ).rejects.toMatchObject({
      code: 'OPEN_REGISTRATION_CONFLICT',
      statusCode: 409,
      message: `Khách đã có phiếu đang mở cho khóa này: ${openReg.code}`,
    })

    // PostgreSQL 23505 on registrations_open_phone_course_unique_idx maps cleanly to the same 409 DomainError
    const pgUniqueErr = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
      constraint: 'registrations_open_phone_course_unique_idx',
    })
    const mapped = await mapOpenConflictDbError(pgUniqueErr, async () => openReg.code)
    expect(mapped).toBeInstanceOf(RegistrationTransitionError)
    expect(mapped?.code).toBe('OPEN_REGISTRATION_CONFLICT')
    expect(mapped?.statusCode).toBe(409)
    expect(mapped?.message).toBe(`Khách đã có phiếu đang mở cho khóa này: ${openReg.code}`)

    // Passes cleanly when no other open registration exists for that (phone, course)
    await expect(
      assertNoOpenRegistrationConflict({
        payload,
        phone: '0944000099',
        courseId: course.id,
        excludeRegistrationId: cancelledReg.id,
      }),
    ).resolves.toBeUndefined()
  })

  it('builds role-aware Admin transition panel state (only valid buttons per status & role, zero PII)', async () => {
    const { admin, editor, consultantA, consultantB, course, upcomingClass } = await seedFixture()

    const regHeld = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Khách Giữ Chỗ Panel',
        phone: '0955000001',
        email: 'secret.panel@example.test',
        course: course.id,
        class: upcomingClass.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Admin sees HELD -> PAID, CONTACTED & CANCELLED (CONTACTED/CANCELLED require reason); zero PII in panel state
    const adminPanel = await getRegistrationTransitionPanelState(payload, {
      registrationId: regHeld.id,
      user: admin,
    })
    expect(adminPanel).not.toBeNull()
    expect(adminPanel?.canAct).toBe(true)
    expect(adminPanel?.transitions.map((t) => t.to)).toEqual(['PAID', 'CONTACTED', 'CANCELLED'])
    expect(
      adminPanel?.transitions.filter((t) => t.to !== 'PAID').every((t) => t.requiresReason),
    ).toBe(true)
    const serialized = JSON.stringify(adminPanel)
    expect(serialized).not.toContain('0955000001')
    expect(serialized).not.toContain('secret.panel@example.test')

    // Consultant A sees only HELD -> PAID on HELD (cannot release seat or cancel HELD)
    const consultantAPanel = await getRegistrationTransitionPanelState(payload, {
      registrationId: regHeld.id,
      user: consultantA,
    })
    expect(consultantAPanel?.transitions.map((t) => t.to)).toEqual(['PAID'])

    // Consultant B and Editor cannot load Consultant A's ticket panel
    expect(
      await getRegistrationTransitionPanelState(payload, {
        registrationId: regHeld.id,
        user: consultantB,
      }),
    ).toBeNull()
    expect(
      await getRegistrationTransitionPanelState(payload, {
        registrationId: regHeld.id,
        user: editor,
      }),
    ).toBeNull()
  })
})
