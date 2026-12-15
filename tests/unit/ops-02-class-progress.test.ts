import { describe, expect, it } from 'vitest'

import {
  canShowCompleteClassButton,
  countClassRegistrationsByStatus,
  maskRosterPhone,
  summarizeClassStudentCounts,
} from '@/domain/class'
import { createClassCompletePostHandler } from '@/lib/class-complete-handlers'
import { buildClassListHref, parseClassListSearchParams } from '@/lib/list-query'

describe('OPS-02 — Class progress domain helpers, RBAC button visibility, phone masking, and URL filters', () => {
  it('counts class registrations accurately by status and computes seatsTaken = HELD + PAID', () => {
    const counts = summarizeClassStudentCounts([
      'PAID',
      'PAID',
      'HELD',
      'COMPLETED',
      'COMPLETED',
      'COMPLETED',
      'CANCELLED',
      'NEW',
      'CONTACTED',
    ])

    expect(counts).toEqual({
      paid: 2,
      held: 1,
      completed: 3,
      cancelled: 1,
      other: 2,
      seatsTaken: 3,
      total: 9,
    })

    const grouped = countClassRegistrationsByStatus([
      { classId: 10, status: 'PAID' },
      { classId: 10, status: 'HELD' },
      { classId: '10', status: 'PAID' },
      { classId: 20, status: 'COMPLETED' },
      { classId: null, status: 'PAID' },
      { classId: undefined, status: 'HELD' },
    ])

    expect(grouped.size).toBe(2)
    expect(grouped.get('10')).toMatchObject({
      paid: 2,
      held: 1,
      completed: 0,
      seatsTaken: 3,
      total: 3,
    })
    expect(grouped.get('20')).toMatchObject({
      paid: 0,
      held: 0,
      completed: 1,
      seatsTaken: 0,
      total: 1,
    })
  })

  it('shows "Chốt hoàn thành cả lớp" button strictly for Admins on non-cancelled finished classes', () => {
    expect(
      canShowCompleteClassButton({
        isAdmin: true,
        progressStatus: 'finished',
        publishStatus: 'published',
      }),
    ).toBe(true)

    expect(
      canShowCompleteClassButton({
        isAdmin: true,
        progressStatus: 'finished',
        publishStatus: 'hidden',
      }),
    ).toBe(true)

    // Non-finished classes -> hidden even for Admin
    expect(
      canShowCompleteClassButton({
        isAdmin: true,
        progressStatus: 'ongoing',
        publishStatus: 'published',
      }),
    ).toBe(false)
    expect(
      canShowCompleteClassButton({
        isAdmin: true,
        progressStatus: 'upcoming',
        publishStatus: 'published',
      }),
    ).toBe(false)

    // Cancelled finished class -> hidden
    expect(
      canShowCompleteClassButton({
        isAdmin: true,
        progressStatus: 'finished',
        publishStatus: 'cancelled',
      }),
    ).toBe(false)

    // Non-admin roles (Consultant, Editor) -> always hidden
    expect(
      canShowCompleteClassButton({
        isAdmin: false,
        progressStatus: 'finished',
        publishStatus: 'published',
      }),
    ).toBe(false)
  })

  it('masks student phones as 090****111 and handles anonymized/invalid values safely', () => {
    expect(maskRosterPhone('0901234111')).toBe('090****111')
    expect(maskRosterPhone('+84 901 234 111')).toBe('090****111')
    expect(maskRosterPhone('anon_0123456789abcdef0123456789abcdef')).toBe('Đã ẩn danh')
    expect(maskRosterPhone('')).toBe('***')
    expect(maskRosterPhone(null)).toBe('***')
  })

  it('parses and builds uncompleted finished class list query params cleanly', () => {
    expect(parseClassListSearchParams({ phase: 'finished', uncompleted: '1' })).toEqual({
      phase: 'finished',
      uncompleted: true,
      page: 1,
      view: 'progress',
    })

    // Passing uncompleted=1 without phase auto-selects finished phase
    expect(parseClassListSearchParams({ uncompleted: '1' })).toEqual({
      phase: 'finished',
      uncompleted: true,
      page: 1,
      view: 'progress',
    })

    // uncompleted=1 on non-finished phase is ignored safely
    expect(parseClassListSearchParams({ phase: 'ongoing', uncompleted: '1' })).toEqual({
      phase: 'ongoing',
      page: 1,
      view: 'progress',
    })

    expect(buildClassListHref({ phase: 'finished', uncompleted: true })).toBe(
      '/admin/collections/classes?phase=finished&uncompleted=1',
    )
    expect(buildClassListHref({ phase: 'ongoing', uncompleted: true })).toBe(
      '/admin/collections/classes?phase=ongoing',
    )
  })

  it('rejects cross-origin CSRF requests on POST /api/admin/classes/:id/complete with 403', async () => {
    const handler = createClassCompletePostHandler({
      env: { NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn' },
    })

    const res = await handler(
      new Request('https://bayacademy.com.vn/api/admin/classes/12/complete', {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          host: 'bayacademy.com.vn',
          'content-type': 'application/json',
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: '12' }) },
    )

    expect(res.status).toBe(403)
    const body = (await res.json()) as { ok: boolean; code: string }
    expect(body.ok).toBe(false)
    expect(body.code).toBe('CSRF_FORBIDDEN')
  })

  it('wires classStudentsPanel into Classes Tab 1, certificateNumber into Registrations sidebar, and class_complete into SystemAuditLogs', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    const classesCol = config.collections.find((c) => c.slug === 'classes')!
    const tabsField = classesCol.fields.find((f) => f.type === 'tabs')
    expect(tabsField?.type).toBe('tabs')
    if (tabsField?.type === 'tabs') {
      const mainTab = tabsField.tabs.find((t) => t.label === 'Thông tin chính')
      const rosterField = mainTab?.fields.find(
        (f) => f.type === 'ui' && 'name' in f && f.name === 'classStudentsPanel',
      )
      expect(rosterField).toBeDefined()
    }

    const regsCol = config.collections.find((c) => c.slug === 'registrations')!
    const certField = regsCol.fields.find(
      (f) => f.type === 'text' && 'name' in f && f.name === 'certificateNumber',
    )
    expect(certField).toBeDefined()
    if (certField?.type === 'text') {
      expect(certField.unique).toBe(true)
      expect(certField.admin?.position).toBe('sidebar')
    }

    const auditCol = config.collections.find((c) => c.slug === 'system-audit-logs')!
    const actionField = auditCol.fields.find(
      (f) => f.type === 'select' && 'name' in f && f.name === 'action',
    )
    expect(actionField?.type).toBe('select')
    if (actionField?.type === 'select') {
      const values = actionField.options.map((opt) => (typeof opt === 'string' ? opt : opt.value))
      expect(values).toContain('class_complete')
    }
  }, 20_000)
})
