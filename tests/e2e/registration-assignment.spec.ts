import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseHelperJson<T>(output: string): T {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as T
}

test.describe('E5-06 — Registration assignment, "Nhận phiếu", "Trả phiếu", Admin transfer & list quick filters (BR-REG-07, AC-REG-11)', () => {
  test('Consultant claims and self-unassigns via sidebar panel + quick filters; Admin filters inactive assignees and transfers ticket', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultantA = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const consultantB = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const inactiveConsultant = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )

    const digits = String(Date.now()).slice(-6)
    const phone1 = isMobile ? `0961${digits}` : `0962${digits}`
    const phone2 = isMobile ? `0963${digits}` : `0964${digits}`
    const phone3 = isMobile ? `0965${digits}` : `0966${digits}`

    let courseId: number | null = null
    const regIds: number[] = []

    try {
      const adminLoginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)
      const adminToken = ((await adminLoginRes.json()) as { token?: string }).token ?? ''
      const adminHeaders = { Authorization: `JWT ${adminToken}` }

      // Give distinct readable names to the 3 consultants
      const nameA = `Tư Vấn A ${suffix}`
      const nameB = `Tư Vấn B ${suffix}`
      const nameInactive = `Tư Vấn Nghỉ ${suffix}`

      await Promise.all([
        request.patch(`/api/users/${consultantA.id}`, {
          headers: adminHeaders,
          data: { name: nameA },
        }),
        request.patch(`/api/users/${consultantB.id}`, {
          headers: adminHeaders,
          data: { name: nameB },
        }),
        request.patch(`/api/users/${inactiveConsultant.id}`, {
          headers: adminHeaders,
          data: { name: nameInactive },
        }),
      ])

      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: `[E2E] Khóa Phân Công ${suffix}`,
          slug: `e2e-assign-${suffix}`,
          summary: 'Khóa kiểm thử phân công phiếu đăng ký E5-06.',
          acceptsWaitlist: true,
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      // Seed 3 registrations: unassigned, assigned to B, assigned to inactiveConsultant
      const [unassignedRes, ofBRes, ofInactiveRes] = await Promise.all([
        request.post('/api/registrations', {
          headers: adminHeaders,
          data: {
            type: 'waitlist',
            fullName: `Khách Chưa Giao ${suffix}`,
            phone: phone1,
            course: courseId,
            source: 'web',
            consentConfirmed: true,
          },
        }),
        request.post('/api/registrations', {
          headers: adminHeaders,
          data: {
            type: 'waitlist',
            fullName: `Khách Của B ${suffix}`,
            phone: phone2,
            course: courseId,
            assignedTo: consultantB.id,
            source: 'phone',
            consentConfirmed: true,
          },
        }),
        request.post('/api/registrations', {
          headers: adminHeaders,
          data: {
            type: 'waitlist',
            fullName: `Khách Của Nhân Sự Nghỉ ${suffix}`,
            phone: phone3,
            course: courseId,
            assignedTo: inactiveConsultant.id,
            source: 'zalo',
            consentConfirmed: true,
          },
        }),
      ])
      expect(unassignedRes.ok()).toBe(true)
      expect(ofBRes.ok()).toBe(true)
      expect(ofInactiveRes.ok()).toBe(true)

      const regUnassigned = ((await unassignedRes.json()) as { doc: { id: number; code: string } })
        .doc
      const regOfB = ((await ofBRes.json()) as { doc: { id: number; code: string } }).doc
      const regOfInactive = ((await ofInactiveRes.json()) as { doc: { id: number; code: string } })
        .doc
      regIds.push(regUnassigned.id, regOfB.id, regOfInactive.id)

      // Deactivate inactiveConsultant AFTER ticket creation
      const deactivateRes = await request.patch(`/api/users/${inactiveConsultant.id}`, {
        headers: adminHeaders,
        data: { active: false },
      })
      expect(deactivateRes.ok()).toBe(true)

      // 1. Log in as Consultant A in browser
      const loginARes = await page.request.post('/api/users/login', {
        data: { email: consultantA.email, password: consultantA.password },
      })
      expect(loginARes.ok()).toBe(true)
      const tokenA = ((await loginARes.json()) as { token?: string }).token ?? ''
      const headersA = { Authorization: `JWT ${tokenA}` }

      // 2. Consultant A list view: sees quick filters ("Phiếu của tôi", "Chưa ai nhận") and NOT Admin-only inactive filter
      await page.goto('/admin/collections/registrations')
      const quickFilters = page.locator('[data-testid="registration-quick-filters"]')
      await expect(quickFilters).toBeVisible({ timeout: 20_000 })
      await expect(quickFilters.locator('[data-testid="reg-filter-mine"]')).toBeVisible()
      await expect(quickFilters.locator('[data-testid="reg-filter-unassigned"]')).toBeVisible()
      await expect(
        quickFilters.locator('[data-testid="reg-filter-inactive-assignee"]'),
      ).toHaveCount(0)

      await quickFilters.locator('[data-testid="reg-filter-unassigned"]').click()
      await expect(page.getByText(regUnassigned.code)).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText(regOfB.code)).toHaveCount(0)

      // 3. Before claiming, Consultant A gets 403 trying to edit regUnassigned or regOfB via REST API
      const editUnassignedBefore = await request.patch(`/api/registrations/${regUnassigned.id}`, {
        headers: headersA,
        data: { internalNote: 'Thử sửa khi chưa nhận' },
      })
      expect(editUnassignedBefore.status()).toBe(403)

      const editOtherRes = await request.patch(`/api/registrations/${regOfB.id}`, {
        headers: headersA,
        data: { internalNote: 'Thử sửa phiếu B' },
      })
      expect(editOtherRes.status()).toBe(403)

      // 4. Consultant A opens regUnassigned: transition panel shows must-claim prompt with 0 buttons, then unlocks immediately after clicking "Nhận phiếu"
      await page.goto(`/admin/collections/registrations/${regUnassigned.id}`)
      const panel = page.locator('[data-testid="registration-assignment-panel"]')
      await expect(panel).toBeVisible({ timeout: 20_000 })
      await expect(panel.locator('[data-testid="registration-assignee-name"]')).toHaveText(
        'Chưa phân công',
      )

      const transitionPanel = page.locator('[data-testid="registration-transition-panel"]')
      await expect(transitionPanel).toBeVisible()
      await expect(
        transitionPanel.locator('[data-testid="registration-transition-must-claim"]'),
      ).toContainText('Hãy bấm Nhận phiếu trước khi xử lý.')
      await expect(transitionPanel.locator('[data-testid^="transition-btn-"]')).toHaveCount(0)

      await panel.locator('[data-testid="registration-claim-btn"]').click()
      await expect(panel.locator('[data-testid="registration-assignee-name"]')).toHaveText(nameA, {
        timeout: 15_000,
      })
      await expect(transitionPanel.locator('[data-testid="transition-btn-CONTACTED"]')).toBeVisible(
        { timeout: 15_000 },
      )

      // 5. After claiming: Consultant A CAN edit own ticket, but CANNOT reassign to B via REST API (403)
      const reassignViaApiRes = await request.patch(`/api/registrations/${regUnassigned.id}`, {
        headers: headersA,
        data: { assignedTo: consultantB.id },
      })
      expect(reassignViaApiRes.status()).toBe(403)

      const editOwnRes = await request.patch(`/api/registrations/${regUnassigned.id}`, {
        headers: headersA,
        data: { internalNote: 'Đã gọi tư vấn lần 1' },
      })
      expect(editOwnRes.ok()).toBe(true)

      // 6. Consultant A clicks "Trả phiếu" with reason -> ticket returns to "Chưa phân công"
      await panel.locator('[data-testid="registration-unassign-open-btn"]').click()
      await panel
        .locator('[data-testid="registration-unassign-reason"]')
        .fill('Bận lịch đi công tác')
      await panel.locator('[data-testid="registration-unassign-confirm-btn"]').click()
      await expect(panel.locator('[data-testid="registration-assignee-name"]')).toHaveText(
        'Chưa phân công',
        { timeout: 15_000 },
      )

      // 7. Log in as Admin: filter "Người phụ trách đã nghỉ" shows regOfInactive
      const browserAdminLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserAdminLogin.ok()).toBe(true)

      await page.goto('/admin/collections/registrations')
      const adminFilters = page.locator('[data-testid="registration-quick-filters"]')
      await expect(adminFilters).toBeVisible({ timeout: 20_000 })
      const inactiveFilterBtn = adminFilters.locator('[data-testid="reg-filter-inactive-assignee"]')
      await expect(inactiveFilterBtn).toBeVisible()
      await inactiveFilterBtn.click()
      await expect(page.getByText(regOfInactive.code)).toBeVisible({ timeout: 15_000 })
      await expect(page.getByText(regOfB.code)).toHaveCount(0)

      // 8. Admin opens regOfInactive -> sees inactive assignee warning -> transfers to Consultant A with reason
      await page.goto(`/admin/collections/registrations/${regOfInactive.id}`)
      const adminPanel = page.locator('[data-testid="registration-assignment-panel"]')
      await expect(adminPanel).toBeVisible({ timeout: 20_000 })
      await expect(
        adminPanel.locator('[data-testid="registration-assignee-inactive-badge"]'),
      ).toBeVisible()

      await adminPanel.locator('[data-testid="registration-reassign-open-btn"]').click()
      const selectEl = adminPanel.locator('[data-testid="registration-reassign-select"]')
      // Deactivated user must NOT appear as a transfer target
      await expect(selectEl).not.toContainText(nameInactive)
      await selectEl.selectOption(String(consultantA.id))
      await adminPanel
        .locator('[data-testid="registration-reassign-reason"]')
        .fill('Nhân sự cũ nghỉ việc, bàn giao chăm sóc')
      await adminPanel.locator('[data-testid="registration-reassign-confirm-btn"]').click()

      await expect(adminPanel.locator('[data-testid="registration-assignee-name"]')).toHaveText(
        nameA,
        { timeout: 15_000 },
      )

      // Verify assign activity contains both old and new assignee names
      const actsRes = await request.get(
        `/api/registration-activities?where[registration][equals]=${regOfInactive.id}&where[kind][equals]=assign&depth=0`,
        { headers: adminHeaders },
      )
      expect(actsRes.ok()).toBe(true)
      const acts = ((await actsRes.json()) as { docs: Array<{ note: string }> }).docs
      expect(acts).toHaveLength(1)
      expect(acts[0]?.note).toContain(nameInactive)
      expect(acts[0]?.note).toContain(nameA)
    } finally {
      for (const regId of regIds) {
        runHelper(['delete-registration', String(regId)])
      }
      if (courseId) {
        runHelper(['delete-course', String(courseId)])
      }
      runHelper(['delete', String(inactiveConsultant.id)])
      runHelper(['delete', String(consultantB.id)])
      runHelper(['delete', String(consultantA.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
