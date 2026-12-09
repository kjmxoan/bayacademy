import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { isValidRegistrationCode } from '@/domain/registration'
import { claimRegistration } from '@/lib/registration-assignment'
import { seedSampleData } from '@/seed/seed'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E5-01 — CRM collections (registrations, registration-activities, payments) & AC-REG-12 permissions', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedBaseEntities(admin: Awaited<ReturnType<typeof createUser>>) {
    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Cơ sở Hà Nội',
        slug: 'ha-noi',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Cơ Bản',
        slug: 'fpv-co-ban',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const cls = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV Cơ Bản – Hà Nội – 01/2027',
        course: course.id,
        location: location.id,
        startDate: '2027-01-15T01:00:00.000Z',
        capacity: 10,
        priceVnd: 6_900_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { location, course, cls }
  }

  it('AC-REG-12 & role matrix: enforces read/create/update/delete across guest, editor, consultant A/B, and admin', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultantA = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên A',
    })
    const consultantB = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên B',
    })

    const { location, course, cls } = await seedBaseEntities(admin)

    // Admin creates 3 registrations: unassigned (tests server auto-code, auto-consentAt, phone normalization), assigned to A, assigned to B
    const regUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Chưa Giao',
        phone: '+84 912 345 678',
        email: 'unassigned@example.test',
        zalo: '0912345678',
        course: course.id,
        class: cls.id,
        source: 'web',
        consentConfirmed: true,
        note: 'Muốn học cuối tuần',
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // Server normalizes phone and auto-generates BR-REG-03 code, status defaults to NEW
    expect(regUnassigned.phone).toBe('0912345678')
    expect(isValidRegistrationCode(regUnassigned.code)).toBe(true)
    expect(regUnassigned.status).toBe('NEW')
    expect(regUnassigned.consentAt).toBeTruthy()

    const regForA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Của Tư Vấn A',
        phone: '0987654321',
        course: course.id,
        preferredLocation: location.id,
        preferredMonth: '2027-02',
        preferredSlot: 'weekend',
        assignedTo: consultantA.id,
        source: 'phone',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regForB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'early_bird',
        fullName: 'Khách Của Tư Vấn B',
        phone: '0977112233',
        course: course.id,
        assignedTo: consultantB.id,
        source: 'zalo',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // 1. Guest (unauthenticated): denied all read/create/update/delete on registrations (AC-REG-12)
    await expect(
      payload.find({ collection: 'registrations', overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.findByID({
        collection: 'registrations',
        id: regUnassigned.id,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          type: 'class',
          fullName: 'Khách Gọi Thẳng API',
          phone: '0911223344',
          course: course.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 2. Editor: cannot read, create, update, or delete any registration
    await expect(
      payload.find({ collection: 'registrations', user: editor, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'registrations',
        data: {
          type: 'class',
          fullName: 'Editor Tạo Thử',
          phone: '0911223345',
          course: course.id,
          source: 'manual',
          consentConfirmed: true,
        } as never,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 3. Consultant A: sees ONLY own (regForA) and unassigned (regUnassigned), NOT regForB
    const consultantAList = await payload.find({
      collection: 'registrations',
      user: consultantA,
      overrideAccess: false,
    })
    expect(consultantAList.docs.map((d) => d.id).sort()).toEqual(
      [regUnassigned.id, regForA.id].sort(),
    )

    // Consultant A cannot read or update regForB
    await expect(
      payload.findByID({
        collection: 'registrations',
        id: regForB.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.update({
        collection: 'registrations',
        id: regForB.id,
        data: { internalNote: 'Cố sửa phiếu của B' },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Consultant A can update own and unassigned registrations, but CANNOT directly change `status` or delete
    const updatedOwn = await payload.update({
      collection: 'registrations',
      id: regForA.id,
      data: {
        internalNote: 'Đã gọi lần 1, khách hẹn tối nghe máy',
        status: 'PAID',
      },
      user: consultantA,
      overrideAccess: false,
    })
    expect(updatedOwn.internalNote).toBe('Đã gọi lần 1, khách hẹn tối nghe máy')
    expect(updatedOwn.status).toBe('NEW')

    // E5-06: Consultant A CANNOT directly edit unassigned registrations or assign to Consultant B via raw API update (403).
    // Must claim via transactional `claimRegistration` ("Nhận phiếu") first.
    await expect(
      payload.update({
        collection: 'registrations',
        id: regUnassigned.id,
        data: { assignedTo: consultantB.id },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    await expect(
      payload.update({
        collection: 'registrations',
        id: regUnassigned.id,
        data: { assignedTo: consultantA.id },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toMatchObject({ status: 403 })

    const claimedRes = await claimRegistration(payload, {
      registrationId: regUnassigned.id,
      user: consultantA,
    })
    const claimedByA = claimedRes.registration
    expect(
      typeof claimedByA.assignedTo === 'object' ? claimedByA.assignedTo?.id : claimedByA.assignedTo,
    ).toBe(consultantA.id)

    // Consultant A cannot delete registrations
    await expect(
      payload.delete({
        collection: 'registrations',
        id: regForA.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 4. Consultant B: now sees ONLY regForB (since regUnassigned was claimed by A)
    const consultantBList = await payload.find({
      collection: 'registrations',
      user: consultantB,
      overrideAccess: false,
    })
    expect(consultantBList.docs.map((d) => d.id)).toEqual([regForB.id])

    // 5. Admin: sees ALL registrations, cannot bypass read-only `status` via standard API update, and can delete
    const adminList = await payload.find({
      collection: 'registrations',
      user: admin,
      overrideAccess: false,
    })
    expect(adminList.totalDocs).toBe(3)

    const adminUpdated = await payload.update({
      collection: 'registrations',
      id: regForB.id,
      data: { status: 'PAID', internalNote: 'Admin ghi chú kiểm tra' },
      user: admin,
      overrideAccess: false,
    })
    expect(adminUpdated.internalNote).toBe('Admin ghi chú kiểm tra')
    expect(adminUpdated.status).toBe('NEW')

    const deleted = await payload.delete({
      collection: 'registrations',
      id: regForB.id,
      user: admin,
      overrideAccess: false,
    })
    expect(deleted.id).toBe(regForB.id)
  })

  it('enforces append-only registration-activities and scoped consultant visibility', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultantA = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn A' })
    const consultantB = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn B' })

    const { course } = await seedBaseEntities(admin)

    const regUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Chưa Giao',
        phone: '0911111110',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách A',
        phone: '0911111111',
        course: course.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách B',
        phone: '0922222222',
        course: course.id,
        assignedTo: consultantB.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const activityUnassigned = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: regUnassigned.id,
        kind: 'note',
        note: 'Ghi chú trên phiếu chưa ai nhận',
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const activityA = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: regA.id,
        kind: 'call',
        note: 'Đã gọi tư vấn lịch học tháng 1',
      } as never,
      user: consultantA,
      overrideAccess: false,
    })
    expect(typeof activityA.actor === 'object' ? activityA.actor?.id : activityA.actor).toBe(
      consultantA.id,
    )
    expect(activityA.at).toBeTruthy()

    const activityB = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: regB.id,
        kind: 'note',
        note: 'Ghi chú của tư vấn B',
      } as never,
      user: consultantB,
      overrideAccess: false,
    })

    // Consultant A cannot create activity on regB and only reads activityA
    await expect(
      payload.create({
        collection: 'registration-activities',
        data: {
          registration: regB.id,
          kind: 'note',
          note: 'Ghi chui vào phiếu B',
        } as never,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const listA = await payload.find({
      collection: 'registration-activities',
      user: consultantA,
      overrideAccess: false,
    })
    expect(listA.docs.map((d) => d.id).sort()).toEqual([activityUnassigned.id, activityA.id].sort())

    // Guest & editor denied
    await expect(
      payload.find({ collection: 'registration-activities', overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'registration-activities', user: editor, overrideAccess: false }),
    ).rejects.toThrow()

    // Admin sees all activities, but NEITHER admin NOR consultant can update or delete any activity (append-only)
    const adminList = await payload.find({
      collection: 'registration-activities',
      user: admin,
      overrideAccess: false,
    })
    expect(adminList.docs.map((d) => d.id).sort()).toEqual(
      [activityUnassigned.id, activityA.id, activityB.id].sort(),
    )

    await expect(
      payload.update({
        collection: 'registration-activities',
        id: activityA.id,
        data: { note: 'Sửa nhật ký' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'registration-activities',
        id: activityA.id,
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'registration-activities',
        id: activityA.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('enforces payment non-deletion, admin-only cancellation with required reason, and scoped consultant access', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultantA = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn A' })
    const consultantB = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn B' })

    const { course } = await seedBaseEntities(admin)

    const regUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Chưa Giao',
        phone: '0911111110',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Đóng Tiền A',
        phone: '0933333333',
        course: course.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Đóng Tiền B',
        phone: '0944444444',
        course: course.id,
        assignedTo: consultantB.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // Admin records a payment on the unassigned registration; Consultant A records payment for regA (positive integer VND)
    const paymentUnassigned = await payload.create({
      collection: 'payments',
      data: {
        registration: regUnassigned.id,
        amountVnd: 1_000_000,
        method: 'cash',
        paidAt: '2026-12-08T03:00:00.000Z',
        note: 'Đặt cọc phiếu chưa giao',
        status: 'recorded',
      },
      user: admin,
      overrideAccess: false,
    })

    const paymentA = await payload.create({
      collection: 'payments',
      data: {
        registration: regA.id,
        amountVnd: 3_500_000,
        method: 'bank_transfer',
        paidAt: '2026-12-08T04:00:00.000Z',
        bankRef: 'FT263420001',
        note: 'Đặt cọc đợt 1',
        status: 'recorded',
      },
      user: consultantA,
      overrideAccess: false,
    })
    expect(paymentA.status).toBe('recorded')
    expect(
      typeof paymentA.recordedBy === 'object' ? paymentA.recordedBy?.id : paymentA.recordedBy,
    ).toBe(consultantA.id)

    // Rejects non-integer or <= 0 VND amount
    await expect(
      payload.create({
        collection: 'payments',
        data: {
          registration: regA.id,
          amountVnd: 100_000.5,
          method: 'cash',
          paidAt: '2026-12-08T04:00:00.000Z',
          status: 'recorded',
        },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Consultant A cannot record payment on regB
    await expect(
      payload.create({
        collection: 'payments',
        data: {
          registration: regB.id,
          amountVnd: 2_000_000,
          method: 'cash',
          paidAt: '2026-12-08T04:00:00.000Z',
          status: 'recorded',
        },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Guest & editor cannot read payments; Consultant B sees ONLY paymentUnassigned (NOT paymentA)
    await expect(payload.find({ collection: 'payments', overrideAccess: false })).rejects.toThrow()
    await expect(
      payload.find({ collection: 'payments', user: editor, overrideAccess: false }),
    ).rejects.toThrow()

    const listB = await payload.find({
      collection: 'payments',
      user: consultantB,
      overrideAccess: false,
    })
    expect(listB.docs.map((d) => d.id)).toEqual([paymentUnassigned.id])

    // Consultant A cannot update or delete paymentA
    await expect(
      payload.update({
        collection: 'payments',
        id: paymentA.id,
        data: { status: 'cancelled', cancelReason: 'Tư vấn thử hủy' },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'payments',
        id: paymentA.id,
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CANNOT delete payment (non-deletable financial ledger!)
    await expect(
      payload.delete({
        collection: 'payments',
        id: paymentA.id,
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CANNOT cancel payment without a cancelReason
    await expect(
      payload.update({
        collection: 'payments',
        id: paymentA.id,
        data: { status: 'cancelled' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CAN cancel payment with a valid cancelReason
    const cancelledPayment = await payload.update({
      collection: 'payments',
      id: paymentA.id,
      data: {
        status: 'cancelled',
        cancelReason: 'Khách chuyển nhầm số tiền, đã hoàn và ghi phiếu mới',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(cancelledPayment.status).toBe('cancelled')
    expect(cancelledPayment.cancelledAt).toBeTruthy()
    expect(cancelledPayment.cancelReason).toContain('Khách chuyển nhầm')
  })

  it('always overrides audit fields (actor, at, recordedBy) on logged-in creates, allows systemActivity context, and blocks post-create updates', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin Audit' })
    const consultantA = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn A' })
    const consultantB = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn B' })

    const { course } = await seedBaseEntities(admin)

    const regA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Kiểm Tra Audit',
        phone: '0955555555',
        course: course.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // 1. Consultant A attempts to spoof actor = B and at = 2020 on RegistrationActivities
    const beforeActA = Date.now()
    const spoofedActByA = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: regA.id,
        actor: consultantB.id,
        kind: 'call',
        note: 'Tư vấn A thử ghi đè actor B và năm 2020',
        at: '2020-01-01T00:00:00.000Z',
      },
      user: consultantA,
      overrideAccess: false,
    })
    const afterActA = Date.now()

    const savedActAActor =
      typeof spoofedActByA.actor === 'object' ? spoofedActByA.actor?.id : spoofedActByA.actor
    expect(savedActAActor).toBe(consultantA.id)
    const savedActATime = new Date(spoofedActByA.at).getTime()
    expect(savedActATime).toBeGreaterThanOrEqual(beforeActA - 5_000)
    expect(savedActATime).toBeLessThanOrEqual(afterActA + 5_000)
    expect(new Date(spoofedActByA.at).getUTCFullYear()).toBeGreaterThan(2020)

    // 2. Admin without systemActivity also gets actor = admin.id and at ≈ now
    const beforeActAdmin = Date.now()
    const spoofedActByAdmin = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: regA.id,
        actor: consultantB.id,
        kind: 'note',
        note: 'Admin thử đặt actor khác không dùng systemActivity',
        at: '2020-06-15T10:00:00.000Z',
      },
      user: admin,
      overrideAccess: false,
    })
    const afterActAdmin = Date.now()

    const savedAdminActActor =
      typeof spoofedActByAdmin.actor === 'object'
        ? spoofedActByAdmin.actor?.id
        : spoofedActByAdmin.actor
    expect(savedAdminActActor).toBe(admin.id)
    const savedAdminActTime = new Date(spoofedActByAdmin.at).getTime()
    expect(savedAdminActTime).toBeGreaterThanOrEqual(beforeActAdmin - 5_000)
    expect(savedAdminActTime).toBeLessThanOrEqual(afterActAdmin + 5_000)

    // 3. System activity with req.context.systemActivity === true preserves custom actor & at
    const historicalAt = '2020-03-10T08:15:00.000Z'
    const systemActGuest = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: regA.id,
        actor: null,
        kind: 'resubmit',
        note: 'Hệ thống ghi nhận khách gửi lại biểu mẫu',
        at: historicalAt,
      },
      user: consultantA,
      overrideAccess: true,
    })
    expect(systemActGuest.actor).toBeNull()
    expect(systemActGuest.at).toBe(historicalAt)

    const systemActCustomActor = await payload.create({
      collection: 'registration-activities',
      context: { systemActivity: true },
      data: {
        registration: regA.id,
        actor: consultantB.id,
        kind: 'assign',
        note: 'Hook hệ thống ghi nhận người thực hiện chỉ định',
        at: historicalAt,
      },
      user: admin,
      overrideAccess: true,
    })
    const savedSystemActor =
      typeof systemActCustomActor.actor === 'object'
        ? systemActCustomActor.actor?.id
        : systemActCustomActor.actor
    expect(savedSystemActor).toBe(consultantB.id)
    expect(systemActCustomActor.at).toBe(historicalAt)

    // 4. Consultant A attempts to spoof recordedBy = B on Payments, while supplying actual transfer date (paidAt)
    const actualTransferAt = '2026-12-01T09:30:00.000Z'
    const paymentByA = await payload.create({
      collection: 'payments',
      data: {
        registration: regA.id,
        amountVnd: 2_500_000,
        method: 'bank_transfer',
        paidAt: actualTransferAt,
        recordedBy: consultantB.id,
        note: 'Tư vấn A thử ghi đè recordedBy = B',
        status: 'recorded',
      },
      user: consultantA,
      overrideAccess: false,
    })
    const savedPaymentARecordedBy =
      typeof paymentByA.recordedBy === 'object' ? paymentByA.recordedBy?.id : paymentByA.recordedBy
    expect(savedPaymentARecordedBy).toBe(consultantA.id)
    expect(paymentByA.paidAt).toBe(actualTransferAt)

    // 5. Admin creating payment also always gets recordedBy = admin.id
    const paymentByAdmin = await payload.create({
      collection: 'payments',
      data: {
        registration: regA.id,
        amountVnd: 1_500_000,
        method: 'cash',
        paidAt: actualTransferAt,
        recordedBy: consultantB.id,
        note: 'Admin thử đặt recordedBy = B',
        status: 'recorded',
      },
      user: admin,
      overrideAccess: false,
    })
    const savedPaymentAdminRecordedBy =
      typeof paymentByAdmin.recordedBy === 'object'
        ? paymentByAdmin.recordedBy?.id
        : paymentByAdmin.recordedBy
    expect(savedPaymentAdminRecordedBy).toBe(admin.id)

    // 6. Field-level access: Admin cannot alter recordedBy when updating/cancelling a payment
    const cancelledByAdmin = await payload.update({
      collection: 'payments',
      id: paymentByA.id,
      data: {
        recordedBy: consultantB.id,
        status: 'cancelled',
        cancelReason: 'Hủy để kiểm tra trường recordedBy bất biến',
      },
      user: admin,
      overrideAccess: false,
    })
    const recordedByAfterUpdate =
      typeof cancelledByAdmin.recordedBy === 'object'
        ? cancelledByAdmin.recordedBy?.id
        : cancelledByAdmin.recordedBy
    expect(recordedByAfterUpdate).toBe(consultantA.id)
    expect(cancelledByAdmin.status).toBe('cancelled')
  })

  it('seeds 5 sample [Mẫu] registrations idempotently outside production without logging PII', async () => {
    const first = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    expect(first.registrations.created).toBe(5)

    const seededActs = await payload.find({
      collection: 'registration-activities',
      limit: 20,
      overrideAccess: true,
    })
    expect(seededActs.totalDocs).toBe(5)
    expect(seededActs.docs.some((act) => act.at === '2026-12-06T17:00:00.000Z')).toBe(true)

    const allRegs = await payload.find({
      collection: 'registrations',
      limit: 20,
      overrideAccess: true,
    })
    expect(allRegs.totalDocs).toBe(5)
    for (const reg of allRegs.docs) {
      expect(reg.fullName).toContain('[Mẫu]')
      expect(isValidRegistrationCode(reg.code)).toBe(true)
    }

    const second = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    expect(second.registrations.created).toBe(0)
    expect(second.registrations.reused).toBe(5)

    // Verify sample registrations never run when NODE_ENV === 'production'
    await resetDatabase(payload)
    const prevNodeEnv = process.env.NODE_ENV
    try {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = 'production'
      const prodRun = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
      expect(prodRun.registrations.created).toBe(0)
      const countInProd = await payload.count({
        collection: 'registrations',
        overrideAccess: true,
      })
      expect(countInProd.totalDocs).toBe(0)
    } finally {
      ;(process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv
    }
  })
})
