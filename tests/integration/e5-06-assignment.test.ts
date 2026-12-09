import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  buildRegistrationQuickFilterWhere,
  claimRegistration,
  getRegistrationAssignmentPanelState,
  reassignRegistration,
  RegistrationAssignmentError,
  unassignOwnRegistration,
} from '@/lib/registration-assignment'
import {
  getRegistrationTransitionPanelState,
  RegistrationTransitionError,
  transitionRegistration,
} from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-09', '10:00:00')

describe('E5-06 — Phân công, "Nhận phiếu", quyền sửa theo người phụ trách (BR-REG-07, AC-REG-11)', () => {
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
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e5-06@bayacademy.vn',
        name: 'Quản Trị E5-06',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e5-06@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e5-06@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e5-06@bayacademy.vn',
        name: 'Biên Tập E5-06',
        roles: ['editor'],
        active: true,
      }),
    ])

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'hoa-lac-e5-06',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Phân Công E5-06',
        slug: 'fpv-phan-cong-e5-06',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const cls = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV K01 E5-06',
        course: course.id,
        location: location.id,
        startDate: '2027-02-20T01:00:00.000Z',
        capacity: 5,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { admin, consultantA, consultantB, editor, location, course, cls }
  }

  it('AC-REG-11 & ownership edit scope: consultant reads own + unassigned, edits ONLY own (403 on unassigned and other consultant tickets), and edits after claiming', async () => {
    const { admin, consultantA, consultantB, course } = await seedFixture()

    const [regUnassigned, regForA, regForB] = await Promise.all([
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Chưa Ai Nhận',
          phone: '0910000001',
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Của Tư Vấn A',
          phone: '0910000002',
          course: course.id,
          assignedTo: consultantA.id,
          source: 'phone',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Của Tư Vấn B',
          phone: '0910000003',
          course: course.id,
          assignedTo: consultantB.id,
          source: 'zalo',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
    ])

    // 1. Consultant A reads own + unassigned, NOT B's ticket
    const visibleToA = await payload.find({
      collection: 'registrations',
      user: consultantA,
      overrideAccess: false,
    })
    expect(visibleToA.docs.map((d) => d.id).sort()).toEqual([regUnassigned.id, regForA.id].sort())

    // 2. AC-REG-11: Consultant A trying to read or edit Consultant B's ticket -> denied (404 on scoped findByID, 403 on update)
    await expect(
      payload.findByID({
        collection: 'registrations',
        id: regForB.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        [403, 404].includes(Number((err as { status?: unknown }).status)),
    )

    await expect(
      payload.update({
        collection: 'registrations',
        id: regForB.id,
        data: { internalNote: 'Cố sửa phiếu B' },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 3. E5-06 #4: Consultant A CANNOT directly edit an unassigned ticket until claimed -> 403 Forbidden
    await expect(
      payload.update({
        collection: 'registrations',
        id: regUnassigned.id,
        data: { internalNote: 'Cố sửa khi chưa nhận phiếu' },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 4. Consultant A CAN edit own ticket (preserving assignedTo)
    const updatedOwn = await payload.update({
      collection: 'registrations',
      id: regForA.id,
      data: { internalNote: 'Khách hẹn gọi lại lúc 15h' },
      user: consultantA,
      overrideAccess: false,
    })
    expect(updatedOwn.internalNote).toBe('Khách hẹn gọi lại lúc 15h')

    // 5. After Consultant A claims regUnassigned via claimRegistration, A CAN edit it and B loses read access
    const claimed = await claimRegistration(payload, {
      registrationId: regUnassigned.id,
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(extractRelationId(claimed.registration.assignedTo)).toBe(consultantA.id)
    expect(claimed.activity.kind).toBe('assign')
    expect(extractRelationId(claimed.activity.actor)).toBe(consultantA.id)

    const editedAfterClaim = await payload.update({
      collection: 'registrations',
      id: regUnassigned.id,
      data: { internalNote: 'Đã nhận và ghi chú thành công' },
      user: consultantA,
      overrideAccess: false,
    })
    expect(editedAfterClaim.internalNote).toBe('Đã nhận và ghi chú thành công')

    await expect(
      payload.findByID({
        collection: 'registrations',
        id: regUnassigned.id,
        user: consultantB,
        overrideAccess: false,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        typeof err === 'object' &&
        err !== null &&
        'status' in err &&
        [403, 404].includes(Number((err as { status?: unknown }).status)),
    )
  })

  it('race-safe "Nhận phiếu" (FOR UPDATE + requireTxDb): 2 consultants claiming simultaneously -> exactly 1 wins, loser sees "Phiếu đã được <tên> nhận", never overwrites', async () => {
    const { admin, consultantA, consultantB, course } = await seedFixture()

    for (let i = 0; i < 5; i += 1) {
      const reg = await payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: `Khách Đua Nhận Phiếu ${i}`,
          phone: `092000000${i}`,
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      })

      const outcomes = await Promise.allSettled([
        claimRegistration(payload, { registrationId: reg.id, user: consultantA, now: FIXED_NOW }),
        claimRegistration(payload, { registrationId: reg.id, user: consultantB, now: FIXED_NOW }),
      ])

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled')
      const rejected = outcomes.filter((o) => o.status === 'rejected')

      expect(fulfilled).toHaveLength(1)
      expect(rejected).toHaveLength(1)

      const winnerReg = fulfilled[0]!.value.registration
      const winnerId = extractRelationId(winnerReg.assignedTo)
      const winnerName = winnerId === consultantA.id ? consultantA.name : consultantB.name

      const loserErr = rejected[0]!.reason
      expect(loserErr).toBeInstanceOf(RegistrationAssignmentError)
      expect((loserErr as RegistrationAssignmentError).code).toBe('ALREADY_ASSIGNED')
      expect((loserErr as RegistrationAssignmentError).statusCode).toBe(409)
      expect((loserErr as RegistrationAssignmentError).message).toContain(
        `Phiếu đã được ${winnerName} nhận`,
      )

      // Exactly 1 assign activity persisted and DB still belongs to winner
      const fresh = await payload.findByID({
        collection: 'registrations',
        id: reg.id,
        depth: 0,
        overrideAccess: true,
      })
      expect(extractRelationId(fresh.assignedTo)).toBe(winnerId)

      const acts = await payload.find({
        collection: 'registration-activities',
        where: { registration: { equals: reg.id } },
        depth: 0,
        overrideAccess: true,
      })
      expect(acts.docs).toHaveLength(1)
      expect(acts.docs[0]?.kind).toBe('assign')
      expect(extractRelationId(acts.docs[0]?.actor)).toBe(winnerId)
    }

    // Admin can also claim an unassigned ticket
    const regForAdmin = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Admin Nhận',
        phone: '0920000099',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    const adminClaimed = await claimRegistration(payload, {
      registrationId: regForAdmin.id,
      user: admin,
      now: FIXED_NOW,
    })
    expect(extractRelationId(adminClaimed.registration.assignedTo)).toBe(admin.id)
    expect(adminClaimed.activity.kind).toBe('assign')

    // Fail-closed when requireTxDb session is unavailable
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

    const regForFailClosed = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Kiểm Tra Khóa',
        phone: '0920000088',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    await expect(
      claimRegistration(brokenPayload, {
        registrationId: regForFailClosed.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationAssignmentError &&
        err.code === 'LOCK_UNAVAILABLE' &&
        err.statusCode === 503,
    )
  })

  it('blocks consultant from assigning to others or unassigning others (403 via API/hook), and allows self-unassign ("Trả phiếu") ONLY on NEW/CONTACTED/WAITING with mandatory reason', async () => {
    const { admin, consultantA, consultantB, course, cls } = await seedFixture()

    const [regOwnNew, regOwnHeld, regOwnPaid, regForB] = await Promise.all([
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Phiếu Mới Của A',
          phone: '0930000001',
          course: course.id,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Phiếu Giữ Chỗ Của A',
          phone: '0930000002',
          course: course.id,
          class: cls.id,
          heldAt: FIXED_NOW.toISOString(),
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
          fullName: 'Phiếu Đã Đóng Của A',
          phone: '0930000003',
          course: course.id,
          class: cls.id,
          paidAt: FIXED_NOW.toISOString(),
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Phiếu Của B',
          phone: '0930000004',
          course: course.id,
          assignedTo: consultantB.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
    ])

    // 1. Consultant A trying to assign own ticket to Consultant B via API -> 403 Forbidden
    await expect(
      payload.update({
        collection: 'registrations',
        id: regOwnNew.id,
        data: { assignedTo: consultantB.id },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 2. Consultant A trying to directly clear assignedTo via API bypassing "Trả phiếu" -> 403 Forbidden
    await expect(
      payload.update({
        collection: 'registrations',
        id: regOwnNew.id,
        data: { assignedTo: null },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 3. Consultant A trying to create a registration assigned to Consultant B -> 403 Forbidden
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Tạo Hộ Cho B',
          phone: '0930000005',
          course: course.id,
          assignedTo: consultantB.id,
          source: 'phone',
          consentConfirmed: true,
        } as never,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 4. Consultant A cannot self-unassign Consultant B's ticket or call Admin reassign
    await expect(
      unassignOwnRegistration(payload, {
        registrationId: regForB.id,
        reason: 'Cố trả phiếu người khác',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      reassignRegistration(payload, {
        registrationId: regOwnNew.id,
        targetUserId: consultantB.id,
        reason: 'Tư vấn viên tự chuyển',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    // 5. Self-unassign requires non-blank reason & only allowed on NEW/CONTACTED/WAITING (NOT HELD/PAID)
    await expect(
      unassignOwnRegistration(payload, {
        registrationId: regOwnNew.id,
        reason: '   ',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED', statusCode: 400 })

    await expect(
      unassignOwnRegistration(payload, {
        registrationId: regOwnHeld.id,
        reason: 'Muốn trả phiếu HELD',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'STATUS_NOT_ALLOWED', statusCode: 400 })

    await expect(
      unassignOwnRegistration(payload, {
        registrationId: regOwnPaid.id,
        reason: 'Muốn trả phiếu PAID',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'STATUS_NOT_ALLOWED', statusCode: 400 })

    // 6. Valid self-unassign on own NEW ticket succeeds, clears assignedTo, logs 1 assign activity
    const returned = await unassignOwnRegistration(payload, {
      registrationId: regOwnNew.id,
      reason: 'Nghỉ phép đột xuất, trả về hàng chờ chung',
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(returned.registration.assignedTo).toBeNull()
    expect(returned.registration.lastActivityAt).toBe(FIXED_NOW.toISOString())
    expect(returned.activity.kind).toBe('assign')
    expect(extractRelationId(returned.activity.actor)).toBe(consultantA.id)
    expect(returned.activity.note).toContain('Nghỉ phép đột xuất, trả về hàng chờ chung')
  })

  it('allows Admin to reassign tickets to active consultant/admin with reason and activity naming old and new assignees, rejecting editors and inactive users', async () => {
    const { admin, consultantA, consultantB, editor, course } = await seedFixture()

    const regForA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Cần Chuyển Giao',
        phone: '0940000001',
        course: course.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // Blank reason -> 400
    await expect(
      reassignRegistration(payload, {
        registrationId: regForA.id,
        targetUserId: consultantB.id,
        reason: '',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED', statusCode: 400 })

    // Editor-only target -> rejected
    await expect(
      reassignRegistration(payload, {
        registrationId: regForA.id,
        targetUserId: editor.id,
        reason: 'Chuyển thử cho biên tập viên',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_ASSIGNEE', statusCode: 400 })

    // Same assignee -> rejected
    await expect(
      reassignRegistration(payload, {
        registrationId: regForA.id,
        targetUserId: consultantA.id,
        reason: 'Chuyển cho chính người cũ',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'SAME_ASSIGNEE', statusCode: 400 })

    // Valid Admin transfer from Consultant A -> Consultant B
    const transferred = await reassignRegistration(payload, {
      registrationId: regForA.id,
      targetUserId: consultantB.id,
      reason: 'Phân bổ lại ca trực cuối tuần',
      user: admin,
      now: FIXED_NOW,
    })

    expect(extractRelationId(transferred.registration.assignedTo)).toBe(consultantB.id)
    expect(transferred.registration.lastActivityAt).toBe(FIXED_NOW.toISOString())
    expect(transferred.activity.kind).toBe('assign')
    expect(extractRelationId(transferred.activity.actor)).toBe(admin.id)
    expect(transferred.activity.note).toContain(consultantA.name)
    expect(transferred.activity.note).toContain(consultantB.name)
    expect(transferred.activity.note).toContain('Phân bổ lại ca trực cuối tuần')
  })

  it('blocks deactivated users from claiming or receiving tickets, and supports quick filters ("Phiếu của tôi", "Chưa ai nhận", Admin-only "Người phụ trách đã nghỉ")', async () => {
    const { admin, consultantA, consultantB, editor, course } = await seedFixture()

    const [regUnassigned, regActiveA, regBeforeDeactivateB] = await Promise.all([
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Chưa Giao Filter',
          phone: '0950000001',
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Của Tư Vấn Đang Làm',
          phone: '0950000002',
          course: course.id,
          assignedTo: consultantA.id,
          source: 'phone',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Của Tư Vấn Sắp Nghỉ',
          phone: '0950000003',
          course: course.id,
          assignedTo: consultantB.id,
          source: 'zalo',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
    ])

    // Deactivate Consultant B
    await payload.update({
      collection: 'users',
      id: consultantB.id,
      data: { active: false },
      user: admin,
      overrideAccess: false,
    })

    // 1. Deactivated Consultant B cannot claim (even with stale in-memory active=true object!)
    await expect(
      claimRegistration(payload, {
        registrationId: regUnassigned.id,
        user: { ...consultantB, active: false },
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'INACTIVE_USER', statusCode: 403 })

    await expect(
      claimRegistration(payload, {
        registrationId: regUnassigned.id,
        user: { ...consultantB, active: true },
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'INACTIVE_USER', statusCode: 403 })

    // 2. Admin cannot reassign or directly assign a ticket to deactivated Consultant B
    await expect(
      reassignRegistration(payload, {
        registrationId: regActiveA.id,
        targetUserId: consultantB.id,
        reason: 'Thử chuyển cho nhân sự đã nghỉ',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'INACTIVE_ASSIGNEE', statusCode: 400 })

    await expect(
      payload.update({
        collection: 'registrations',
        id: regActiveA.id,
        data: { assignedTo: consultantB.id },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 3. Quick filters: "Phiếu của tôi", "Chưa ai nhận", and Admin-only "Người phụ trách đã nghỉ"
    const mineRes = await payload.find({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('mine', { userId: consultantA.id }),
      user: consultantA,
      overrideAccess: false,
    })
    expect(mineRes.docs.map((d) => d.id)).toEqual([regActiveA.id])

    const unassignedRes = await payload.find({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('unassigned', { userId: consultantA.id }),
      user: consultantA,
      overrideAccess: false,
    })
    expect(unassignedRes.docs.map((d) => d.id)).toEqual([regUnassigned.id])

    const inactiveAssigneeRes = await payload.find({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('inactive_assignee', {
        userId: admin.id,
        isAdmin: true,
      }),
      user: admin,
      overrideAccess: false,
    })
    expect(inactiveAssigneeRes.docs.map((d) => d.id)).toEqual([regBeforeDeactivateB.id])

    // 4. Panel state highlights inactive assignee for Admin, excludes inactive users & editors from assignableUsers, and leaks ZERO PII
    const adminPanel = await getRegistrationAssignmentPanelState(payload, {
      registrationId: regBeforeDeactivateB.id,
      user: admin,
    })
    expect(adminPanel).not.toBeNull()
    expect(adminPanel?.currentAssigneeId).toBe(consultantB.id)
    expect(adminPanel?.currentAssigneeActive).toBe(false)
    expect(adminPanel?.canReassign).toBe(true)
    const assignableIds = adminPanel?.assignableUsers.map((u) => u.id) ?? []
    expect(assignableIds).toContain(consultantA.id)
    expect(assignableIds).toContain(admin.id)
    expect(assignableIds).not.toContain(consultantB.id)
    expect(assignableIds).not.toContain(editor.id)
    expect(JSON.stringify(adminPanel)).not.toContain('0950000003')
  })

  it('enforces "Phải Nhận phiếu trước khi xử lý" for consultants across transitions, panel UI, activities, and payments while preserving Admin and systemActivity access', async () => {
    const { admin, consultantA, course } = await seedFixture()

    const [unassignedForConsultant, unassignedForAdmin] = await Promise.all([
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Chờ Tư Vấn Nhận',
          phone: '0960000001',
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'waitlist',
          fullName: 'Khách Admin Xử Lý Trực Tiếp',
          phone: '0960000002',
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
    ])

    // 1. Before claiming: Consultant A is blocked from transitioning, adding activity, or recording payment
    const panelBeforeClaim = await getRegistrationTransitionPanelState(payload, {
      registrationId: unassignedForConsultant.id,
      user: consultantA,
    })
    expect(panelBeforeClaim).not.toBeNull()
    expect(panelBeforeClaim?.canAct).toBe(false)
    expect(panelBeforeClaim?.needsClaim).toBe(true)
    expect(panelBeforeClaim?.transitions).toEqual([])

    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedForConsultant.id,
        to: 'CONTACTED',
        reason: 'Cố chuyển khi chưa nhận phiếu',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationTransitionError &&
        err.code === 'NOT_ASSIGNED' &&
        err.statusCode === 403 &&
        err.message === 'Hãy bấm Nhận phiếu trước khi xử lý.',
    )

    await expect(
      payload.create({
        collection: 'registration-activities',
        data: {
          registration: unassignedForConsultant.id,
          kind: 'call',
          note: 'Cố ghi nhật ký khi chưa nhận phiếu',
        } as never,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      payload.create({
        collection: 'payments',
        data: {
          registration: unassignedForConsultant.id,
          amountVnd: 2_000_000,
          method: 'bank_transfer',
          paidAt: FIXED_NOW.toISOString(),
          status: 'recorded',
        },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    // 2. System activity (`req.context.systemActivity === true`) on unassigned ticket still succeeds
    const systemAct = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: unassignedForConsultant.id,
        actor: null,
        kind: 'resubmit',
        note: 'Khách gửi lại biểu mẫu từ website.',
        at: FIXED_NOW.toISOString(),
      },
      overrideAccess: true,
    })
    expect(systemAct.kind).toBe('resubmit')

    // 3. Admin retains full rights on unassigned registrations (transition, activity, payment)
    const adminAct = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: unassignedForAdmin.id,
        kind: 'call',
        note: 'Admin gọi xác nhận trực tiếp',
      } as never,
      user: admin,
      overrideAccess: false,
    })
    expect(adminAct.kind).toBe('call')

    const adminPayment = await payload.create({
      collection: 'payments',
      data: {
        registration: unassignedForAdmin.id,
        amountVnd: 1_500_000,
        method: 'cash',
        paidAt: FIXED_NOW.toISOString(),
        status: 'recorded',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(adminPayment.amountVnd).toBe(1_500_000)

    const adminTransitioned = await transitionRegistration(payload, {
      registrationId: unassignedForAdmin.id,
      to: 'CONTACTED',
      reason: 'Admin xử lý phiếu chưa phân công',
      user: admin,
      now: FIXED_NOW,
    })
    expect(adminTransitioned.registration.status).toBe('CONTACTED')

    // 4. After Consultant A claims via "Nhận phiếu", transition panel unlocks and all 3 actions succeed
    await claimRegistration(payload, {
      registrationId: unassignedForConsultant.id,
      user: consultantA,
      now: FIXED_NOW,
    })

    const panelAfterClaim = await getRegistrationTransitionPanelState(payload, {
      registrationId: unassignedForConsultant.id,
      user: consultantA,
    })
    expect(panelAfterClaim?.canAct).toBe(true)
    expect(panelAfterClaim?.needsClaim).toBe(false)
    expect(panelAfterClaim?.transitions.map((t) => t.to)).toEqual(['CONTACTED', 'CANCELLED'])

    const consultantAct = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: unassignedForConsultant.id,
        kind: 'call',
        note: 'Đã nhận phiếu và gọi tư vấn thành công',
      } as never,
      user: consultantA,
      overrideAccess: false,
    })
    expect(consultantAct.kind).toBe('call')

    const consultantTransitioned = await transitionRegistration(payload, {
      registrationId: unassignedForConsultant.id,
      to: 'CONTACTED',
      reason: 'Đã gọi tư vấn sau khi nhận phiếu',
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(consultantTransitioned.registration.status).toBe('CONTACTED')

    const consultantPayment = await payload.create({
      collection: 'payments',
      data: {
        registration: unassignedForConsultant.id,
        amountVnd: 2_500_000,
        method: 'bank_transfer',
        paidAt: FIXED_NOW.toISOString(),
        status: 'recorded',
      },
      user: consultantA,
      overrideAccess: false,
    })
    expect(consultantPayment.amountVnd).toBe(2_500_000)
  })
})
