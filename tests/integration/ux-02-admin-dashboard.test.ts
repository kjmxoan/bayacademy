import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getAdminStatsData, getDashboardKpiData } from '@/lib/admin-stats'
import { getCrmDashboardAlerts } from '@/lib/crm-dashboard'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

// Fixed anchor "now": 2026-12-09 10:00:00 VN (= 2026-12-09T03:00:00.000Z)
// Current 30d VN: 2026-11-10 .. 2026-12-09
// Previous 30d VN: 2026-10-11 .. 2026-11-09
const FIXED_NOW = new Date('2026-12-09T03:00:00.000Z')

async function setRegCreatedAt(id: number, iso: string): Promise<void> {
  await payload.db.drizzle.execute(
    sql`UPDATE "registrations" SET created_at = ${iso}::timestamptz WHERE id = ${id}`,
  )
}

describe('UX-02 — Dashboard KPI consultant scoping, stats period deltas & zero dashboard PII (integration)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('scopes Dashboard KPI metrics strictly to own + unassigned for consultant, full data for admin, null for editor, computes 30d deltas, and excludes customer PII', async () => {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, { roles: ['admin'], name: 'Admin UX-02' }),
      createUser(payload, { roles: ['consultant'], name: 'Tư vấn A UX-02' }),
      createUser(payload, { roles: ['consultant'], name: 'Tư vấn B UX-02' }),
      createUser(payload, { roles: ['editor'], name: 'Biên tập UX-02' }),
    ])

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        thresholds: {
          waitlistThresholdDefault: 2,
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
      data: { name: 'Hà Nội', slug: 'ha-noi-ux-02', city: 'Hà Nội', active: true },
      overrideAccess: true,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa UAV UX-02',
        slug: 'uav-ux-02',
        acceptsWaitlist: true,
        waitlistThreshold: 2,
        availableLocations: [location.id],
        _status: 'published',
      },
      overrideAccess: true,
    })

    const createReg = async (opts: {
      code: string
      fullName: string
      phone: string
      status: 'NEW' | 'PAID' | 'WAITING'
      assignedTo?: number
      createdAt: string
      preferredLocation?: number
      preferredMonth?: string
    }) => {
      const reg = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true, allowCustomCode: true },
        data: {
          code: opts.code,
          type: opts.status === 'WAITING' ? 'waitlist' : 'class',
          status: opts.status,
          fullName: opts.fullName,
          phone: opts.phone,
          course: course.id,
          ...(opts.assignedTo ? { assignedTo: opts.assignedTo } : {}),
          ...(opts.preferredLocation ? { preferredLocation: opts.preferredLocation } : {}),
          ...(opts.preferredMonth ? { preferredMonth: opts.preferredMonth } : {}),
          source: 'web',
          consentConfirmed: true,
          consentAt: opts.createdAt,
          lastActivityAt: opts.createdAt,
        } as never,
        overrideAccess: true,
      })
      await setRegCreatedAt(reg.id, opts.createdAt)
      return reg
    }

    // === PREVIOUS 30d (2026-10-11 .. 2026-11-09) ===
    // 1 PAID ticket for Consultant A + 4,000,000 VND payment
    const prevA = await createReg({
      code: 'BAY-2610-AAA2',
      fullName: 'Khách Kỳ Trước A',
      phone: '0911111101',
      status: 'PAID',
      assignedTo: consultantA.id,
      createdAt: '2026-10-20T03:00:00.000Z',
    })
    await payload.create({
      collection: 'payments',
      data: {
        registration: prevA.id,
        amountVnd: 4_000_000,
        method: 'bank_transfer',
        paidAt: '2026-10-21T03:00:00.000Z',
        status: 'recorded',
      },
      overrideAccess: true,
    })

    // 1 PAID ticket for Consultant B + 10,000,000 VND payment (Consultant A MUST NOT see this!)
    const prevB = await createReg({
      code: 'BAY-2610-BBB2',
      fullName: 'Khách Bí Mật B Kỳ Trước',
      phone: '0911111102',
      status: 'PAID',
      assignedTo: consultantB.id,
      createdAt: '2026-10-25T03:00:00.000Z',
    })
    await payload.create({
      collection: 'payments',
      data: {
        registration: prevB.id,
        amountVnd: 10_000_000,
        method: 'bank_transfer',
        paidAt: '2026-10-26T03:00:00.000Z',
        status: 'recorded',
      },
      overrideAccess: true,
    })

    // === CURRENT 30d (2026-11-10 .. 2026-12-09) ===
    // 1) Consultant A: 1 PAID (+ 6,000,000 VND) + 1 NEW overdue (28h ago -> triggers alert!)
    const curAPaid = await createReg({
      code: 'BAY-2612-AAA3',
      fullName: 'Khách Kỳ Này A Paid',
      phone: '0911111103',
      status: 'PAID',
      assignedTo: consultantA.id,
      createdAt: '2026-12-02T03:00:00.000Z',
    })
    await payload.create({
      collection: 'payments',
      data: {
        registration: curAPaid.id,
        amountVnd: 6_000_000,
        method: 'bank_transfer',
        paidAt: '2026-12-03T03:00:00.000Z',
        status: 'recorded',
      },
      overrideAccess: true,
    })
    // Cancelled payment on curAPaid must NOT be counted
    await payload.create({
      collection: 'payments',
      data: {
        registration: curAPaid.id,
        amountVnd: 2_000_000,
        method: 'cash',
        paidAt: '2026-12-04T03:00:00.000Z',
        status: 'cancelled',
        cancelReason: 'Nhập nhầm',
      },
      context: { allowInitialPaymentStatus: true },
      overrideAccess: true,
    })

    await createReg({
      code: 'BAY-2612-AAA4',
      fullName: 'Khách Kỳ Này A Quá Hạn',
      phone: '0911111104',
      status: 'NEW',
      assignedTo: consultantA.id,
      createdAt: '2026-12-07T20:00:00.000Z',
    })

    // 2) Unassigned: 2 WAITING tickets forming 1 ready group (threshold = 2) -> counted for BOTH Admin & Consultant A
    await createReg({
      code: 'BAY-2612-UUU5',
      fullName: 'Khách Chờ Một',
      phone: '0911111105',
      status: 'WAITING',
      createdAt: '2026-12-05T03:00:00.000Z',
      preferredLocation: location.id,
      preferredMonth: '2027-02',
    })
    await createReg({
      code: 'BAY-2612-UUU6',
      fullName: 'Khách Chờ Hai',
      phone: '0911111106',
      status: 'WAITING',
      createdAt: '2026-12-06T03:00:00.000Z',
      preferredLocation: location.id,
      preferredMonth: '2027-02',
    })

    // 3) Consultant B: 1 PAID (+ 8,000,000 VND) -> Admin sees, Consultant A MUST NOT see!
    const curBPaid = await createReg({
      code: 'BAY-2612-BBB7',
      fullName: 'Khách Bí Mật B Kỳ Này',
      phone: '0911111107',
      status: 'PAID',
      assignedTo: consultantB.id,
      createdAt: '2026-12-04T03:00:00.000Z',
    })
    await payload.create({
      collection: 'payments',
      data: {
        registration: curBPaid.id,
        amountVnd: 8_000_000,
        method: 'bank_transfer',
        paidAt: '2026-12-05T03:00:00.000Z',
        status: 'recorded',
      },
      overrideAccess: true,
    })

    // --- 1. RBAC: Editor & Guest denied ---
    expect(await getDashboardKpiData(payload, { user: editor, now: FIXED_NOW })).toBeNull()
    expect(await getDashboardKpiData(payload, { user: null, now: FIXED_NOW })).toBeNull()

    // --- 2. Consultant A scope: ONLY own + unassigned ---
    // Current 30d for A: curAPaid + curAOverdue + 2 unassigned WAITING = 4 new, 1 paid, 6,000,000 VND
    // Previous 30d for A: prevA = 1 new, 1 paid, 4,000,000 VND
    const kpiA = await getDashboardKpiData(payload, { user: consultantA, now: FIXED_NOW })
    expect(kpiA).not.toBeNull()
    expect(kpiA?.scope).toBe('consultant')
    expect(kpiA?.newTickets.value).toBe(4)
    expect(kpiA?.newTickets.previousValue).toBe(1)
    expect(kpiA?.newTickets.delta.displayLabel).toBe('↑ +300%')
    expect(kpiA?.paidTickets.value).toBe(1)
    expect(kpiA?.paidTickets.previousValue).toBe(1)
    expect(kpiA?.paidTickets.delta.displayLabel).toBe('0%')
    expect(kpiA?.revenueVnd.value).toBe(6_000_000)
    expect(kpiA?.revenueVnd.previousValue).toBe(4_000_000)
    expect(kpiA?.revenueVnd.delta.displayLabel).toBe('↑ +50%')
    expect(kpiA?.readyWaitlistGroups.value).toBe(1)
    expect(kpiA?.readyWaitlistGroups.delta.displayLabel).toBe('—')
    // Consultant revenue link must NOT point to forbidden /admin/thong-ke
    expect(kpiA?.revenueVnd.href).toBe('/admin/collections/registrations?status=PAID')

    // Zero PII in KPI payload
    const kpiAStr = JSON.stringify(kpiA)
    expect(kpiAStr).not.toContain('Khách')
    expect(kpiAStr).not.toContain('09111111')

    // --- 3. Admin scope: ALL tickets & revenue ---
    // Current 30d total: 5 new (4 + curBPaid), 2 paid, 14,000,000 VND (6M + 8M)
    // Previous 30d total: 2 new (prevA + prevB), 2 paid, 14,000,000 VND (4M + 10M)
    const kpiAdmin = await getDashboardKpiData(payload, { user: admin, now: FIXED_NOW })
    expect(kpiAdmin).not.toBeNull()
    expect(kpiAdmin?.scope).toBe('admin')
    expect(kpiAdmin?.newTickets.value).toBe(5)
    expect(kpiAdmin?.newTickets.previousValue).toBe(2)
    expect(kpiAdmin?.newTickets.delta.displayLabel).toBe('↑ +150%')
    expect(kpiAdmin?.paidTickets.value).toBe(2)
    expect(kpiAdmin?.paidTickets.previousValue).toBe(2)
    expect(kpiAdmin?.paidTickets.delta.displayLabel).toBe('0%')
    expect(kpiAdmin?.revenueVnd.value).toBe(14_000_000)
    expect(kpiAdmin?.revenueVnd.previousValue).toBe(14_000_000)
    expect(kpiAdmin?.revenueVnd.delta.displayLabel).toBe('0%')
    expect(kpiAdmin?.revenueVnd.href).toBe('/admin/thong-ke')
    expect(kpiAdmin?.readyWaitlistGroups.value).toBe(1)

    // --- 4. /admin/thong-ke getAdminStatsData includes deltas for all 4 summary cards ---
    const stats = await getAdminStatsData(payload, {
      user: admin,
      searchParams: { preset: '30d' },
      now: FIXED_NOW,
    })
    expect(stats.summary.totalNew).toBe(5)
    expect(stats.previousSummary.totalNew).toBe(2)
    expect(stats.deltas.totalNew.displayLabel).toBe('↑ +150%')
    expect(stats.deltas.paidCount.displayLabel).toBe('0%')
    // Conversion rate: cur = 2/5 = 40%, prev = 2/2 = 100% -> (40-100)/100 = -60%
    expect(stats.deltas.conversionRate.displayLabel).toBe('↓ -60%')
    expect(stats.deltas.revenueVnd.displayLabel).toBe('0%')

    // --- 5. Requirement #6: CRM Dashboard Alerts payload contains ZERO customer fullName or phone ---
    const alertsAdmin = await getCrmDashboardAlerts(payload, { user: admin, now: FIXED_NOW })
    expect(alertsAdmin?.blocks.uncalled.totalCount).toBe(1)
    expect(alertsAdmin?.blocks.uncalled.items[0]?.code).toBe('BAY-2612-AAA4')
    const alertsStr = JSON.stringify(alertsAdmin)
    expect(alertsStr).not.toContain('Khách Kỳ Này A Quá Hạn')
    expect(alertsStr).not.toContain('0911111104')
  })
})
