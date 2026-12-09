import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { cancelClass } from '@/lib/class-cancellation'
import { getCrmDashboardAlerts } from '@/lib/crm-dashboard'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E5-09 — CRM Dashboard 4 alert blocks, Vietnam timezone follow-up & non-destructive guarantees (BR-REG-09, AC-REG-07, AC-REG-14)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function backdateRegistrationCreatedAt(regId: number, isoDate: string) {
    const db = payload.db as unknown as {
      drizzle?: { execute: (q: unknown) => Promise<unknown> }
      pool?: { query: (text: string, values: unknown[]) => Promise<unknown> }
    }
    if (db.drizzle) {
      await db.drizzle.execute(
        sql`UPDATE "registrations" SET created_at = ${isoDate}::timestamptz WHERE id = ${regId}`,
      )
      return
    }
    if (db.pool) {
      await db.pool.query('UPDATE "registrations" SET created_at = $1::timestamptz WHERE id = $2', [
        isoDate,
        regId,
      ])
    }
  }

  async function seedFixture() {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e5-09@bayacademy.vn',
        name: 'Quản Trị E5-09',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e5-09@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e5-09@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e5-09@bayacademy.vn',
        name: 'Biên Tập E5-09',
        roles: ['editor'],
        active: true,
      }),
    ])

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        thresholds: {
          waitlistThresholdDefault: 5,
          almostFullSeats: 2,
          alertNewHours: 24,
          alertHeldDays: 3,
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'hoa-lac-e5-09',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Dashboard E5-09',
        slug: 'fpv-dashboard-e5-09',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const [activeClass, cancelledClass] = await Promise.all([
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV K09 Đang Mở',
          course: course.id,
          location: location.id,
          startDate: '2027-03-20T01:00:00.000Z',
          capacity: 10,
          priceVnd: 7_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV K09 Đã Hủy',
          course: course.id,
          location: location.id,
          startDate: '2027-04-20T01:00:00.000Z',
          capacity: 10,
          priceVnd: 7_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    return { admin, consultantA, consultantB, editor, course, activeClass, cancelledClass }
  }

  it('AC-REG-14, AC-REG-07, VN nextFollowUpAt (23:30 UTC previous day), and cancelled-class PAID alert — strictly read-only, never mutates HELD', async () => {
    const { admin, consultantA, consultantB, editor, course, activeClass, cancelledClass } =
      await seedFixture()

    // Reference time: 2026-12-09 10:00:00 VN === 2026-12-09T03:00:00.000Z
    const NOW = new Date('2026-12-09T03:00:00.000Z')

    // 1) AC-REG-14: NEW ticket created 25 hours ago (alertNewHours = 24) -> MUST appear in "Chưa gọi"
    const uncalledOldA = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Chưa Gọi 25h',
        phone: '0911000001',
        course: course.id,
        class: activeClass.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    await backdateRegistrationCreatedAt(
      uncalledOldA.id,
      new Date(NOW.getTime() - 25 * 3600_000).toISOString(),
    )

    // Fresh NEW ticket created 5 hours ago -> MUST NOT appear in "Chưa gọi"
    const freshNew = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Mới 5h',
        phone: '0911000002',
        course: course.id,
        class: activeClass.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    await backdateRegistrationCreatedAt(
      freshNew.id,
      new Date(NOW.getTime() - 5 * 3600_000).toISOString(),
    )

    // 2) AC-REG-07: HELD ticket 10 days ago (alertHeldDays = 3) -> stays HELD, appears in "Giữ chỗ lâu chưa chuyển khoản"
    const held10DaysA = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Khách Giữ Chỗ 10 Ngày',
        phone: '0911000003',
        course: course.id,
        class: activeClass.id,
        assignedTo: consultantA.id,
        heldAt: new Date(NOW.getTime() - 10 * 86_400_000).toISOString(),
        amountDueVnd: 7_500_000,
        source: 'phone',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // 3) Follow-up date edge case: 2026-12-08T23:30:00.000Z === 2026-12-09 06:30 VN (TODAY in VN!)
    const followUpTodayVn = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'CONTACTED',
        fullName: 'Khách Hẹn Gọi 23:30 UTC Hôm Trước',
        phone: '0911000004',
        course: course.id,
        assignedTo: consultantA.id,
        nextFollowUpAt: '2026-12-08T23:30:00.000Z',
        source: 'zalo',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Follow-up tomorrow in VN: 2026-12-09T17:30:00.000Z === 2026-12-10 00:30 VN (TOMORROW -> EXCLUDED!)
    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'CONTACTED',
        fullName: 'Khách Hẹn Ngày Mai VN',
        phone: '0911000005',
        course: course.id,
        assignedTo: consultantA.id,
        nextFollowUpAt: '2026-12-09T17:30:00.000Z',
        source: 'zalo',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // 4) PAID ticket whose class is cancelled -> MUST appear in "Cần xử lý hoàn tiền / chuyển lớp"
    const paidCancelledClassA = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'PAID',
        fullName: 'Khách PAID Lớp Bị Hủy',
        phone: '0911000006',
        course: course.id,
        class: cancelledClass.id,
        assignedTo: consultantA.id,
        paidAt: new Date(NOW.getTime() - 2 * 86_400_000).toISOString(),
        amountDueVnd: 7_500_000,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
    await cancelClass(payload, {
      classId: cancelledClass.id,
      reason: 'Thời tiết xấu dài ngày',
      user: admin,
      now: NOW,
    })

    // 5) Ticket assigned to Consultant B (uncalled 30h) -> Admin sees it, Consultant A MUST NOT!
    const uncalledOfB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Của B Chưa Gọi',
        phone: '0911000007',
        course: course.id,
        assignedTo: consultantB.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    await backdateRegistrationCreatedAt(
      uncalledOfB.id,
      new Date(NOW.getTime() - 30 * 3600_000).toISOString(),
    )

    // Unassigned ticket uncalled 28h -> BOTH Admin and Consultant A see it!
    const uncalledUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Chưa Giao 28h',
        phone: '0911000008',
        course: course.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })
    await backdateRegistrationCreatedAt(
      uncalledUnassigned.id,
      new Date(NOW.getTime() - 28 * 3600_000).toISOString(),
    )

    // Editor & Guest get null
    expect(await getCrmDashboardAlerts(payload, { user: editor, now: NOW })).toBeNull()
    expect(await getCrmDashboardAlerts(payload, { user: null, now: NOW })).toBeNull()

    // Consultant A: sees own + unassigned ONLY (never Consultant B's ticket!)
    const dashA = await getCrmDashboardAlerts(payload, { user: consultantA, now: NOW })
    expect(dashA).not.toBeNull()
    expect(dashA?.blocks.uncalled.totalCount).toBe(2)
    expect(dashA?.blocks.uncalled.items.map((i) => i.id)).toEqual([
      uncalledUnassigned.id,
      uncalledOldA.id,
    ])
    expect(dashA?.blocks.uncalled.items.some((i) => i.id === uncalledOfB.id)).toBe(false)

    expect(dashA?.blocks.heldOverdue.totalCount).toBe(1)
    expect(dashA?.blocks.heldOverdue.items[0]?.id).toBe(held10DaysA.id)
    expect(dashA?.blocks.heldOverdue.items[0]?.ageLabel).toBe('10 ngày trước')

    expect(dashA?.blocks.followUpDue.totalCount).toBe(1)
    expect(dashA?.blocks.followUpDue.items[0]?.id).toBe(followUpTodayVn.id)
    expect(dashA?.blocks.followUpDue.items[0]?.ageLabel).toBe('Hôm nay 06:30')

    expect(dashA?.blocks.refundOrTransfer.totalCount).toBe(1)
    expect(dashA?.blocks.refundOrTransfer.items[0]?.id).toBe(paidCancelledClassA.id)

    // Privacy check: no phone numbers serialized into dashboard payload
    expect(JSON.stringify(dashA)).not.toContain('0911000001')
    expect(JSON.stringify(dashA)).not.toContain('0911000007')

    // AC-REG-07: Confirm held10DaysA is STILL HELD in DB (never auto-released!)
    const stillHeld = await payload.findByID({
      collection: 'registrations',
      id: held10DaysA.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stillHeld.status).toBe('HELD')

    // Admin sees ALL (including Consultant B) and can filter by Consultant B
    const dashAdminAll = await getCrmDashboardAlerts(payload, { user: admin, now: NOW })
    expect(dashAdminAll?.blocks.uncalled.totalCount).toBe(3)

    const dashAdminFilterB = await getCrmDashboardAlerts(payload, {
      user: admin,
      assigneeFilter: consultantB.id,
      now: NOW,
    })
    expect(dashAdminFilterB?.blocks.uncalled.totalCount).toBe(1)
    expect(dashAdminFilterB?.blocks.uncalled.items[0]?.id).toBe(uncalledOfB.id)
    expect(dashAdminFilterB?.blocks.heldOverdue.totalCount).toBe(0)
  })
})
