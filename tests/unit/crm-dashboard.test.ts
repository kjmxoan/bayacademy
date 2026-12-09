import { describe, expect, it } from 'vitest'

import {
  buildDashboardAlertWheres,
  computeAlertCutoffs,
  formatElapsedDurationVi,
  formatFollowUpUrgencyVi,
} from '@/lib/crm-dashboard'

describe('E5-09 — CRM Dashboard alert cutoffs, Vietnam date boundary & duration formatters', () => {
  it('computes exact uncalled, held-overdue, and Vietnam end-of-day follow-up cutoffs (including 23:30 UTC edge case)', () => {
    // 2026-12-08T23:30:00.000Z === 2026-12-09 06:30:00 in Asia/Ho_Chi_Minh (+07:00)
    const nowUtcPrevDayVnToday = new Date('2026-12-08T23:30:00.000Z')
    const cutoffs = computeAlertCutoffs(nowUtcPrevDayVnToday, {
      alertNewHours: 24,
      alertHeldDays: 3,
    })

    // 24 hours before 2026-12-08T23:30Z -> 2026-12-07T23:30Z
    expect(cutoffs.uncalledBeforeIso).toBe('2026-12-07T23:30:00.000Z')
    // 3 days before 2026-12-08T23:30Z -> 2026-12-05T23:30Z
    expect(cutoffs.heldBeforeIso).toBe('2026-12-05T23:30:00.000Z')
    // Start of VN tomorrow (2026-12-10 00:00:00 +07:00) === 2026-12-09T17:00:00.000Z
    expect(cutoffs.followUpBeforeIso).toBe('2026-12-09T17:00:00.000Z')

    // Verify 2026-12-08T23:30Z (2026-12-09 06:30 VN) is < followUpBeforeIso (included today)
    expect('2026-12-08T23:30:00.000Z' < cutoffs.followUpBeforeIso).toBe(true)
    // Verify 2026-12-09T16:59:59.999Z (2026-12-09 23:59:59 VN) is included today
    expect('2026-12-09T16:59:59.999Z' < cutoffs.followUpBeforeIso).toBe(true)
    // Verify 2026-12-09T17:00:00.000Z (2026-12-10 00:00:00 VN = tomorrow) is excluded
    expect('2026-12-09T17:00:00.000Z' < cutoffs.followUpBeforeIso).toBe(false)
  })

  it('formats elapsed durations and follow-up urgency labels in Vietnamese using Asia/Ho_Chi_Minh', () => {
    const now = new Date('2026-12-09T03:00:00.000Z') // 10:00 09/12/2026 VN

    expect(formatElapsedDurationVi('2026-12-09T02:25:00.000Z', now)).toBe('35 phút trước')
    expect(formatElapsedDurationVi('2026-12-08T02:00:00.000Z', now)).toBe('25 giờ trước')
    expect(formatElapsedDurationVi('2026-11-29T03:00:00.000Z', now)).toBe('10 ngày trước')

    // 2026-12-08T23:30:00.000Z === 06:30 09/12/2026 VN (same VN day as now!)
    expect(formatFollowUpUrgencyVi('2026-12-08T23:30:00.000Z', now)).toBe('Hôm nay 06:30')
    // 2026-12-07T02:00:00.000Z === 09:00 07/12/2026 VN (2 VN days earlier)
    expect(formatFollowUpUrgencyVi('2026-12-07T02:00:00.000Z', now)).toBe('Quá hạn 2 ngày (07/12)')
  })

  it('builds indexed Where clauses for all 4 alert blocks and respects Admin assigneeFilter only for Admins', () => {
    const now = new Date('2026-12-09T03:00:00.000Z')
    const adminWheres = buildDashboardAlertWheres({
      now,
      thresholds: { alertNewHours: 24, alertHeldDays: 3 },
      assigneeFilter: 42,
      isAdmin: true,
    })

    expect(JSON.stringify(adminWheres.uncalled)).toContain('"assignedTo":{"equals":42}')
    expect(JSON.stringify(adminWheres.heldOverdue)).toContain('"heldAt"')
    expect(JSON.stringify(adminWheres.followUpDue)).toContain('"nextFollowUpAt"')
    expect(JSON.stringify(adminWheres.refundOrTransfer)).toContain('"needsRefundOrTransfer"')
    expect(JSON.stringify(adminWheres.refundOrTransfer)).toContain('"class.publishStatus"')

    // Non-admin cannot pass an arbitrary assigneeFilter to query another consultant's alerts
    const consultantWheres = buildDashboardAlertWheres({
      now,
      thresholds: { alertNewHours: 24, alertHeldDays: 3 },
      assigneeFilter: 42,
      isAdmin: false,
    })
    expect(JSON.stringify(consultantWheres.uncalled)).not.toContain('"equals":42')
  })
})
