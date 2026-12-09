import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getAdminStatsData, StatsAccessError } from '@/lib/admin-stats'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

// Fixed anchor "now": 2025-06-09 10:00:00 VN (= 2025-06-09T03:00:00.000Z)
const FIXED_NOW = new Date('2025-06-09T03:00:00.000Z')

async function setRegistrationCreatedAt(id: number, iso: string): Promise<void> {
  await payload.db.drizzle.execute(
    sql`UPDATE "registrations" SET created_at = ${iso}::timestamptz WHERE id = ${id}`,
  )
}

describe('E5-12 — Admin statistics SQL aggregation, VN timezone boundary & RBAC (integration)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedStatsFixture() {
    const adminUser = await createUser(payload, { roles: ['admin'], name: 'Quản trị Thống kê' })
    const inactiveAdminUser = await createUser(payload, {
      roles: ['admin'],
      name: 'Quản trị Đã nghỉ',
      active: false,
    })
    const consultantA = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên An',
    })
    const consultantB = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên Bình',
    })
    const editorUser = await createUser(payload, {
      roles: ['editor'],
      name: 'Biên tập viên Chi',
    })

    const courseAlpha = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Cơ Bản',
        slug: 'fpv-co-ban-stats',
        summary: 'Khóa test thống kê Alpha',
        acceptsWaitlist: true,
        _status: 'published',
      },
      overrideAccess: true,
    })

    const courseBeta = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam Chuyên Nghiệp',
        slug: 'flycam-chuyen-nghiep-stats',
        summary: 'Khóa test thống kê Beta',
        acceptsWaitlist: true,
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Reg 1: Created 2025-06-08 23:30:00 VN (= 2025-06-08T16:30:00.000Z) — NEW, web, Alpha, Consultant A, due follow-up today VN
    const reg1 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2506-AAA2',
        type: 'class',
        status: 'NEW',
        fullName: 'Khách Bí Mật Một',
        phone: '0911000001',
        email: 'secret1@example.com',
        zalo: 'zalo-secret-1',
        course: courseAlpha.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: '2025-06-08T16:30:00.000Z',
        lastActivityAt: '2025-06-08T16:30:00.000Z',
        // 2025-06-09 08:00 VN (due today VN at FIXED_NOW)
        nextFollowUpAt: '2025-06-09T01:00:00.000Z',
      },
      context: { allowInitialStatus: true },
      overrideAccess: true,
    })
    await setRegistrationCreatedAt(reg1.id, '2025-06-08T16:30:00.000Z')

    // Reg 2: Created 2025-06-09 00:30:00 VN (= 2025-06-08T17:30:00.000Z) — PAID, phone, Alpha, Consultant A
    // Has 2 recorded payments (May 31 22:00 VN & Jun 01 00:30 VN) + 1 cancelled payment (must be excluded!)
    const reg2 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2506-AAA3',
        type: 'class',
        status: 'PAID',
        fullName: 'Khách Bí Mật Hai',
        phone: '0911000002',
        course: courseAlpha.id,
        assignedTo: consultantA.id,
        source: 'phone',
        consentConfirmed: true,
        consentAt: '2025-06-08T17:30:00.000Z',
        lastActivityAt: '2025-06-08T18:00:00.000Z',
        heldAt: '2025-06-08T17:45:00.000Z',
        paidAt: '2025-06-08T18:00:00.000Z',
        amountDueVnd: 5_000_000,
        // Future follow-up (Jun 12 VN) -> NOT overdue
        nextFollowUpAt: '2025-06-12T02:00:00.000Z',
      },
      context: { allowInitialStatus: true },
      overrideAccess: true,
    })
    await setRegistrationCreatedAt(reg2.id, '2025-06-08T17:30:00.000Z')

    await payload.create({
      collection: 'registration-activities',
      data: {
        registration: reg2.id,
        actor: consultantA.id,
        kind: 'status_change',
        fromStatus: 'NEW',
        toStatus: 'CONTACTED',
        note: 'Đã gọi tư vấn',
        at: '2025-06-08T17:40:00.000Z',
      },
      context: { systemActivity: true },
      overrideAccess: true,
    })

    // Recorded payment #1: 2025-05-31 22:00 VN (= 2025-05-31T15:00:00.000Z) -> month 2025-05
    await payload.create({
      collection: 'payments',
      data: {
        registration: reg2.id,
        amountVnd: 2_000_000,
        method: 'bank_transfer',
        paidAt: '2025-05-31T15:00:00.000Z',
        recordedBy: consultantA.id,
        status: 'recorded',
      },
      context: { allowInitialPaymentStatus: true },
      overrideAccess: true,
    })

    // Recorded payment #2: 2025-06-01 00:30 VN (= 2025-05-31T17:30:00.000Z) -> month 2025-06 (VN month boundary!)
    await payload.create({
      collection: 'payments',
      data: {
        registration: reg2.id,
        amountVnd: 3_000_000,
        method: 'bank_transfer',
        paidAt: '2025-05-31T17:30:00.000Z',
        recordedBy: consultantA.id,
        status: 'recorded',
      },
      context: { allowInitialPaymentStatus: true },
      overrideAccess: true,
    })

    // Cancelled payment (9_999_999 VND) -> MUST be excluded from revenue!
    await payload.create({
      collection: 'payments',
      data: {
        registration: reg2.id,
        amountVnd: 9_999_999,
        method: 'cash',
        paidAt: '2025-06-05T03:00:00.000Z',
        recordedBy: adminUser.id,
        status: 'cancelled',
        cancelReason: 'Nhập trùng giao dịch test',
      },
      context: { allowInitialPaymentStatus: true },
      overrideAccess: true,
    })

    // Reg 3: Created 2025-05-28 10:00 VN — COMPLETED (paid & completed), zalo, Beta, Consultant B
    const reg3 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2505-AAA4',
        type: 'class',
        status: 'COMPLETED',
        fullName: 'Khách Bí Mật Ba',
        phone: '0911000003',
        course: courseBeta.id,
        assignedTo: consultantB.id,
        source: 'zalo',
        consentConfirmed: true,
        consentAt: '2025-05-28T03:00:00.000Z',
        lastActivityAt: '2025-06-05T03:00:00.000Z',
        heldAt: '2025-05-29T03:00:00.000Z',
        paidAt: '2025-05-30T03:00:00.000Z',
        amountDueVnd: 4_000_000,
        // Past nextFollowUpAt on COMPLETED ticket is NOT an open overdue follow-up!
        nextFollowUpAt: '2025-05-29T03:00:00.000Z',
      },
      context: { allowInitialStatus: true },
      overrideAccess: true,
    })
    await setRegistrationCreatedAt(reg3.id, '2025-05-28T03:00:00.000Z')

    await payload.create({
      collection: 'payments',
      data: {
        registration: reg3.id,
        amountVnd: 4_000_000,
        method: 'bank_transfer',
        paidAt: '2025-06-02T03:00:00.000Z',
        recordedBy: consultantB.id,
        status: 'recorded',
      },
      context: { allowInitialPaymentStatus: true },
      overrideAccess: true,
    })

    // Reg 4: Created 2025-06-02 10:00 VN — CANCELLED AFTER historically reaching HELD (activity toStatus='HELD')
    // source facebook, Alpha, Consultant B
    const reg4 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2506-AAA5',
        type: 'class',
        status: 'CANCELLED',
        fullName: 'Khách Bí Mật Bốn',
        phone: '0911000004',
        course: courseAlpha.id,
        assignedTo: consultantB.id,
        source: 'facebook',
        consentConfirmed: true,
        consentAt: '2025-06-02T03:00:00.000Z',
        lastActivityAt: '2025-06-04T03:00:00.000Z',
      },
      context: { allowInitialStatus: true },
      overrideAccess: true,
    })
    await setRegistrationCreatedAt(reg4.id, '2025-06-02T03:00:00.000Z')

    await payload.create({
      collection: 'registration-activities',
      data: {
        registration: reg4.id,
        actor: consultantB.id,
        kind: 'status_change',
        fromStatus: 'CONTACTED',
        toStatus: 'HELD',
        note: 'Giữ chỗ trước khi hủy',
        at: '2025-06-03T03:00:00.000Z',
      },
      context: { systemActivity: true },
      overrideAccess: true,
    })

    // Reg 5: Created 2025-06-03 10:00 VN — CONTACTED, web, Beta, Unassigned, overdue follow-up yesterday
    const reg5 = await payload.create({
      collection: 'registrations',
      data: {
        code: 'BAY-2506-AAA6',
        type: 'waitlist',
        status: 'CONTACTED',
        fullName: 'Khách Bí Mật Năm',
        phone: '0911000005',
        course: courseBeta.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: '2025-06-03T03:00:00.000Z',
        lastActivityAt: '2025-06-03T04:00:00.000Z',
        nextFollowUpAt: '2025-06-08T02:00:00.000Z',
      },
      context: { allowInitialStatus: true },
      overrideAccess: true,
    })
    await setRegistrationCreatedAt(reg5.id, '2025-06-03T03:00:00.000Z')

    return {
      adminUser,
      inactiveAdminUser,
      consultantA,
      consultantB,
      editorUser,
      courseAlpha,
      courseBeta,
    }
  }

  it('rejects guest, consultant, editor, and inactive admin with 401/403 on server', async () => {
    const { consultantA, editorUser, inactiveAdminUser } = await seedStatsFixture()

    await expect(getAdminStatsData(payload, { user: null, now: FIXED_NOW })).rejects.toMatchObject({
      code: 'UNAUTHORIZED',
      statusCode: 401,
    })

    await expect(
      getAdminStatsData(payload, { user: consultantA, now: FIXED_NOW }),
    ).rejects.toBeInstanceOf(StatsAccessError)

    await expect(
      getAdminStatsData(payload, { user: consultantA, now: FIXED_NOW }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      getAdminStatsData(payload, { user: editorUser, now: FIXED_NOW }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      getAdminStatsData(payload, { user: inactiveAdminUser, now: FIXED_NOW }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })
  })

  it('aggregates exact KPI, historical funnel, courses, sources, VN monthly revenue, consultants, and strips all customer PII', async () => {
    const { adminUser, consultantA, consultantB, courseAlpha, courseBeta } =
      await seedStatsFixture()

    const stats = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: {
        preset: 'custom',
        from: '2025-05-25',
        to: '2025-06-09',
        group: 'day',
      },
      now: FIXED_NOW,
    })

    // Exact summary KPIs
    expect(stats.summary.totalNew).toBe(5)
    expect(stats.summary.paidCount).toBe(2) // reg2 (PAID) + reg3 (COMPLETED)
    expect(stats.summary.conversionRate).toBe(40) // 2 / 5 = 40%
    expect(stats.summary.revenueVnd).toBe(9_000_000) // 2M + 3M + 4M (cancelled 9,999,999 excluded!)
    expect(stats.summary.paymentCount).toBe(3)

    // Historical funnel (reg4 reached HELD via activity before CANCELLED):
    // NEW=5 (100%), CONTACTED=4 (80% vs prev), HELD=3 (75% vs prev), PAID=2 (66.7% vs prev)
    expect(stats.funnel).toEqual([
      expect.objectContaining({
        stage: 'NEW',
        count: 5,
        rateFromPrevious: 100,
        rateFromStart: 100,
      }),
      expect.objectContaining({
        stage: 'CONTACTED',
        count: 4,
        rateFromPrevious: 80,
        rateFromStart: 80,
      }),
      expect.objectContaining({
        stage: 'HELD',
        count: 3,
        rateFromPrevious: 75,
        rateFromStart: 60,
      }),
      expect.objectContaining({
        stage: 'PAID',
        count: 2,
        rateFromPrevious: 66.7,
        rateFromStart: 40,
      }),
    ])

    // Course breakdown
    const alphaRow = stats.byCourse.find((c) => c.courseId === courseAlpha.id)
    const betaRow = stats.byCourse.find((c) => c.courseId === courseBeta.id)
    expect(alphaRow).toMatchObject({
      totalCount: 3,
      paidCount: 1,
      conversionRate: 33.3,
      sharePercent: 60,
    })
    expect(betaRow).toMatchObject({
      totalCount: 2,
      paidCount: 1,
      conversionRate: 50,
      sharePercent: 40,
    })

    // Source breakdown: web=2, phone=1, zalo=1, facebook=1
    expect(stats.bySource).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source: 'web', totalCount: 2, paidCount: 0, sharePercent: 40 }),
        expect.objectContaining({ source: 'phone', totalCount: 1, paidCount: 1, sharePercent: 20 }),
        expect.objectContaining({ source: 'zalo', totalCount: 1, paidCount: 1, sharePercent: 20 }),
        expect.objectContaining({
          source: 'facebook',
          totalCount: 1,
          paidCount: 0,
          sharePercent: 20,
        }),
      ]),
    )

    // Monthly revenue VN boundary check:
    // pay2a (2025-05-31 22:00 VN) = 2,000,000 in 2025-05
    // pay2b (2025-06-01 00:30 VN) + pay3 (2025-06-02 10:00 VN) = 7,000,000 in 2025-06
    expect(stats.monthlyRevenue).toEqual([
      expect.objectContaining({
        monthKey: '2025-05',
        label: '05/2025',
        revenueVnd: 2_000_000,
        paymentCount: 1,
      }),
      expect.objectContaining({
        monthKey: '2025-06',
        label: '06/2025',
        revenueVnd: 7_000_000,
        paymentCount: 2,
      }),
    ])

    // Consultant performance rows
    const rowA = stats.consultants.find((c) => c.consultantId === consultantA.id)
    expect(rowA).toMatchObject({
      consultantId: consultantA.id,
      consultantName: 'Tư vấn viên An',
      assignedCount: 2,
      paidCount: 1,
      conversionRate: 50,
      revenueVnd: 5_000_000,
      overdueFollowUpCount: 1,
    })

    const rowB = stats.consultants.find((c) => c.consultantId === consultantB.id)
    expect(rowB).toMatchObject({
      consultantId: consultantB.id,
      consultantName: 'Tư vấn viên Bình',
      assignedCount: 2,
      paidCount: 1,
      conversionRate: 50,
      revenueVnd: 4_000_000,
      overdueFollowUpCount: 0,
    })

    const unassignedRow = stats.consultants.find((c) => c.isUnassigned)
    expect(unassignedRow).toMatchObject({
      consultantId: null,
      assignedCount: 1,
      paidCount: 0,
      revenueVnd: 0,
      overdueFollowUpCount: 1,
    })

    // Zero customer PII anywhere in serialized payload
    const serialized = JSON.stringify(stats)
    expect(serialized).not.toContain('Khách Bí Mật')
    expect(serialized).not.toContain('091100000')
    expect(serialized).not.toContain('secret1@example.com')
    expect(serialized).not.toContain('zalo-secret-1')
  })

  it('places 23:30 VN and 00:30 VN registrations into their exact respective VN calendar days', async () => {
    const { adminUser } = await seedStatsFixture()

    const twoDayStats = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: {
        preset: 'custom',
        from: '2025-06-08',
        to: '2025-06-09',
        group: 'day',
      },
      now: FIXED_NOW,
    })

    expect(twoDayStats.timeSeries).toEqual([
      expect.objectContaining({ bucketKey: '2025-06-08', totalCount: 1, paidCount: 0 }),
      expect.objectContaining({ bucketKey: '2025-06-09', totalCount: 1, paidCount: 1 }),
    ])

    // Query ONLY today (2025-06-09 VN) -> ONLY reg2 (00:30 VN Jun 09), NOT reg1 (23:30 VN Jun 08)
    const todayOnly = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: { preset: 'today' },
      now: FIXED_NOW,
    })
    expect(todayOnly.range.fromDateKey).toBe('2025-06-09')
    expect(todayOnly.range.toDateKey).toBe('2025-06-09')
    expect(todayOnly.summary.totalNew).toBe(1)
    expect(todayOnly.summary.paidCount).toBe(1)
    expect(todayOnly.summary.conversionRate).toBe(100)
  })

  it('handles empty periods cleanly (zero divide-by-zero) and aggregates week/month buckets accurately', async () => {
    const { adminUser } = await seedStatsFixture()

    const emptyStats = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: {
        preset: 'custom',
        from: '2024-01-01',
        to: '2024-01-07',
      },
      now: FIXED_NOW,
    })
    expect(emptyStats.summary).toEqual({
      totalNew: 0,
      paidCount: 0,
      conversionRate: 0,
      revenueVnd: 0,
      paymentCount: 0,
    })
    expect(emptyStats.byCourse).toEqual([])
    expect(emptyStats.bySource).toEqual([])
    expect(emptyStats.funnel.every((step) => step.count === 0 && step.rateFromPrevious === 0)).toBe(
      true,
    )

    const weeklyStats = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: {
        preset: 'custom',
        from: '2025-05-25',
        to: '2025-06-09',
        group: 'week',
      },
      now: FIXED_NOW,
    })
    expect(weeklyStats.effectiveGranularity).toBe('week')
    const weeklySum = weeklyStats.timeSeries.reduce((acc, pt) => acc + pt.totalCount, 0)
    expect(weeklySum).toBe(5)

    const monthlyStats = await getAdminStatsData(payload, {
      user: adminUser,
      searchParams: {
        preset: 'custom',
        from: '2025-05-25',
        to: '2025-06-09',
        group: 'month',
      },
      now: FIXED_NOW,
    })
    expect(monthlyStats.effectiveGranularity).toBe('month')
    expect(monthlyStats.timeSeries).toEqual([
      expect.objectContaining({ bucketKey: '2025-05', totalCount: 1, paidCount: 1 }),
      expect.objectContaining({ bucketKey: '2025-06', totalCount: 4, paidCount: 1 }),
    ])
  })
})
