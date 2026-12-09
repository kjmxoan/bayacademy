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

function encodeBase64Json(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), 'utf8').toString('base64')
}

test.describe('E5-09 — Admin CRM Dashboard 4 alert blocks, RBAC scoping, follow-up picker & disabled PAID button when underpaid', () => {
  test('Shows scoped 4 alert blocks on /admin, opens detail screen on click with disabled PAID button + shortfall hint, supports inline follow-up scheduling, Admin assignee filter, and hides CRM alerts from Editor', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const digits = String(Date.now()).slice(-6)
    const prefix = isMobile ? '096' : '095'

    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultantA = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const consultantB = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const editor = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'editor']),
    )

    let locationId: number | null = null
    let courseId: number | null = null
    let classId: number | null = null
    const regIds: number[] = []

    try {
      const adminLoginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)
      const adminToken = ((await adminLoginRes.json()) as { token?: string }).token ?? ''
      const adminHeaders = { Authorization: `JWT ${adminToken}` }

      const locRes = await request.post('/api/locations', {
        headers: adminHeaders,
        data: {
          name: `Sân bay E5-09 ${suffix}`,
          slug: `e5-09-loc-${suffix}`,
          city: 'Hà Nội',
          active: true,
        },
      })
      expect(locRes.ok()).toBe(true)
      locationId = ((await locRes.json()) as { doc: { id: number } }).doc.id

      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: `[E2E] Khóa Dashboard ${suffix}`,
          slug: `e2e-dash-${suffix}`,
          summary: 'Khóa kiểm thử Dashboard cảnh báo E5-09.',
          acceptsWaitlist: true,
          availableLocations: [locationId],
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const classRes = await request.post('/api/classes', {
        headers: adminHeaders,
        data: {
          name: `Lớp Dashboard ${suffix}`,
          course: courseId,
          location: locationId,
          startDate: '2027-05-15T01:00:00.000Z',
          capacity: 10,
          priceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(classRes.ok()).toBe(true)
      classId = ((await classRes.json()) as { doc: { id: number } }).doc.id

      const nowMs = Date.now()
      const hoursAgo = (h: number) => new Date(nowMs - h * 3600_000).toISOString()
      const daysAgo = (d: number) => new Date(nowMs - d * 86_400_000).toISOString()

      // Seed 5 registrations covering all 4 blocks + Consultant B isolation
      const uncalledReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: `Khách Chưa Gọi ${suffix}`,
            phone: `${prefix}1${digits}`,
            courseId,
            classId,
            status: 'NEW',
            assignedToId: consultantA.id,
            backdateCreatedAt: hoursAgo(26),
          }),
        ]),
      )
      const heldOverdueReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: `Khách Giữ Chỗ Lâu ${suffix}`,
            phone: `${prefix}2${digits}`,
            courseId,
            classId,
            status: 'HELD',
            assignedToId: consultantA.id,
            amountDueVnd: 7_500_000,
            heldAt: daysAgo(10),
          }),
        ]),
      )
      const followUpReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: `Khách Đến Hẹn Gọi ${suffix}`,
            phone: `${prefix}3${digits}`,
            courseId,
            status: 'CONTACTED',
            assignedToId: consultantA.id,
            nextFollowUpAt: hoursAgo(1),
          }),
        ]),
      )
      const refundReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: `Khách Cần Hoàn Tiền ${suffix}`,
            phone: `${prefix}4${digits}`,
            courseId,
            classId,
            status: 'PAID',
            assignedToId: consultantA.id,
            amountDueVnd: 7_500_000,
            needsRefundOrTransfer: true,
          }),
        ]),
      )
      const otherBReg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: `Khách Bí Mật B ${suffix}`,
            phone: `${prefix}5${digits}`,
            courseId,
            status: 'NEW',
            assignedToId: consultantB.id,
            backdateCreatedAt: hoursAgo(30),
          }),
        ]),
      )

      regIds.push(uncalledReg.id, heldOverdueReg.id, followUpReg.id, refundReg.id, otherBReg.id)

      // 1. Consultant A opens /admin Dashboard -> sees all 4 blocks with own tickets, NEVER sees Consultant B's ticket
      const loginARes = await page.request.post('/api/users/login', {
        data: { email: consultantA.email, password: consultantA.password },
      })
      expect(loginARes.ok()).toBe(true)

      await page.goto('/admin')
      await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('dashboard-assignee-filter')).toHaveCount(0)

      await expect(page.getByTestId(`dashboard-item-uncalled-${uncalledReg.code}`)).toBeVisible()
      await expect(
        page.getByTestId(`dashboard-item-heldOverdue-${heldOverdueReg.code}`),
      ).toBeVisible()
      await expect(page.getByTestId(`dashboard-item-followUpDue-${followUpReg.code}`)).toBeVisible()
      await expect(
        page.getByTestId(`dashboard-item-refundOrTransfer-${refundReg.code}`),
      ).toBeVisible()

      // Consultant A MUST NEVER see Consultant B's alert
      await expect(page.getByTestId('crm-dashboard-alerts')).not.toContainText(otherBReg.code)

      if (isMobile) {
        const dashOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(dashOverflow).toBeLessThanOrEqual(2)
      }

      // 2. Click heldOverdue alert -> opens 1-screen detail view, status stays HELD, PAID button disabled with "Còn thiếu 7.500.000 ₫"
      await page.getByTestId(`dashboard-item-heldOverdue-${heldOverdueReg.code}`).click()
      await expect(page.getByTestId('registration-detail-workspace')).toBeVisible({
        timeout: 20_000,
      })
      await expect(page.getByTestId('workspace-registration-code')).toHaveText(heldOverdueReg.code)
      await expect(page.getByTestId('registration-current-status')).toHaveText('Đã giữ chỗ')
      await expect(page.getByTestId('transition-btn-PAID')).toBeDisabled()
      await expect(page.getByTestId('transition-paid-shortfall-hint')).toContainText(
        'Còn thiếu 7.500.000 ₫',
      )

      // 3. Set inline follow-up reminder directly on detail workspace
      await page.getByTestId('followup-input').fill('2027-01-15T09:30')
      await page.getByTestId('followup-save-btn').click()
      await expect(page.getByTestId('followup-success')).toContainText('09:30 15/01/2027', {
        timeout: 15_000,
      })
      await expect(page.getByTestId('workspace-followup-label')).toContainText('09:30 15/01/2027')

      // 4. Admin opens /admin Dashboard -> sees assignee filter dropdown, filters by Consultant B -> sees ONLY B's alert
      const browserAdminLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserAdminLogin.ok()).toBe(true)

      await page.goto('/admin')
      await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 20_000 })
      const filterSelect = page.getByTestId('dashboard-assignee-filter')
      await expect(filterSelect).toBeVisible()
      await filterSelect.selectOption(String(consultantB.id))

      await expect(page.getByTestId(`dashboard-item-uncalled-${otherBReg.code}`)).toBeVisible({
        timeout: 15_000,
      })
      await expect(page.getByTestId(`dashboard-item-uncalled-${uncalledReg.code}`)).toHaveCount(0)

      // 5. Editor opens /admin -> CRM alerts block is completely hidden
      const editorLoginRes = await page.request.post('/api/users/login', {
        data: { email: editor.email, password: editor.password },
      })
      expect(editorLoginRes.ok()).toBe(true)

      await page.goto('/admin')
      await expect(page.getByTestId('crm-dashboard-alerts')).toHaveCount(0)
    } finally {
      for (const id of regIds) {
        runHelper(['delete-registration', String(id)])
      }
      if (classId !== null || locationId !== null) {
        const loginRes = await request
          .post('/api/users/login', {
            data: { email: admin.email, password: admin.password },
          })
          .catch(() => null)
        if (loginRes && loginRes.ok()) {
          const token = ((await loginRes.json()) as { token?: string }).token ?? ''
          const headers = { Authorization: `JWT ${token}` }
          if (classId !== null) {
            await request.delete(`/api/classes/${classId}`, { headers }).catch(() => {})
          }
          if (courseId !== null) {
            runHelper(['delete-course', String(courseId)])
          }
          if (locationId !== null) {
            await request.delete(`/api/locations/${locationId}`, { headers }).catch(() => {})
          }
        }
      } else if (courseId !== null) {
        runHelper(['delete-course', String(courseId)])
      }
      runHelper(['delete', String(editor.id)])
      runHelper(['delete', String(consultantB.id)])
      runHelper(['delete', String(consultantA.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
