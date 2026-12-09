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

test.describe('E5-10 — Manual registration creation from Admin list view (BR-REG-10)', () => {
  test('Consultant opens "+ Tạo phiếu thủ công" from list, validates consent, creates class ticket, opens detail view, and sees duplicate link on re-entry', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const digits = String(Date.now()).slice(-6)
    const rawPhone = isMobile
      ? `+84 961 ${digits.slice(0, 3)} ${digits.slice(3)}`
      : `0962 ${digits.slice(0, 3)} ${digits.slice(3)}`
    const normalizedPhone = isMobile ? `0961${digits}` : `0962${digits}`

    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultant = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )

    let locationId: number | null = null
    let courseId: number | null = null
    let classId: number | null = null
    let createdRegId: number | null = null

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
          name: `Sân bay E5-10 ${suffix}`,
          slug: `e5-10-loc-${suffix}`,
          city: 'Hà Nội',
          active: true,
        },
      })
      expect(locRes.ok()).toBe(true)
      locationId = ((await locRes.json()) as { doc: { id: number } }).doc.id

      const courseTitle = `[E2E] Khóa Flycam Manual ${suffix}`
      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: courseTitle,
          slug: `e5-10-course-${suffix}`,
          acceptsWaitlist: true,
          availableLocations: [locationId],
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const className = `Flycam Manual · K10 ${suffix}`
      const classRes = await request.post('/api/classes', {
        headers: adminHeaders,
        data: {
          name: className,
          course: courseId,
          location: locationId,
          startDate: '2027-05-10T01:00:00.000Z',
          capacity: 8,
          priceVnd: 5_200_000,
          _status: 'published',
        },
      })
      expect(classRes.ok()).toBe(true)
      classId = ((await classRes.json()) as { doc: { id: number } }).doc.id

      // Log in as consultant in browser
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: consultant.email, password: consultant.password },
      })
      expect(browserLogin.ok()).toBe(true)

      // 1) Open registrations list -> click "+ Tạo phiếu thủ công"
      await page.goto('/admin/collections/registrations')
      const createBtn = page.getByTestId('reg-manual-create-btn')
      await expect(createBtn).toBeVisible({ timeout: 15_000 })
      await expect(createBtn).toContainText('Tạo phiếu thủ công')
      await createBtn.click()

      await expect(page).toHaveURL(/\/admin\/collections\/registrations\/create/)
      await expect(page.getByTestId('manual-registration-form')).toBeVisible({ timeout: 15_000 })

      // Verify consultant sees auto-assign notice (no assignee dropdown) and source dropdown has no "web"
      await expect(page.getByTestId('manual-reg-assignee-readonly')).toBeVisible()
      await expect(page.getByTestId('manual-reg-assignee')).toHaveCount(0)
      const sourceOptions = await page
        .getByTestId('manual-reg-source')
        .locator('option')
        .evaluateAll((opts) => opts.map((el) => (el as HTMLOptionElement).value))
      expect(sourceOptions).not.toContain('web')
      expect(sourceOptions).toEqual(
        expect.arrayContaining(['phone', 'zalo', 'facebook', 'walk_in', 'other']),
      )

      // Zero horizontal overflow on 375px mobile
      if (isMobile) {
        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        )
        expect(hasOverflow).toBe(false)
      }

      // 2) Fill fields WITHOUT checking consent -> rejected with friendly validation error
      const customerName = `Nguyễn Khách Gọi ${suffix.slice(0, 12)}`
      await page.getByTestId('manual-reg-fullname').fill(customerName)
      await page.getByTestId('manual-reg-phone').fill(rawPhone)
      await page.getByTestId('manual-reg-zalo').fill(normalizedPhone)
      await page.getByTestId('manual-reg-source').selectOption('zalo')
      await page.getByTestId('manual-reg-course').selectOption(String(courseId))
      await page.getByTestId('manual-reg-class').selectOption(String(classId))
      await page.getByTestId('manual-reg-note').fill('Khách nhắn Zalo hỏi lịch khai giảng.')

      await page.getByTestId('manual-reg-submit').click()
      await expect(page.getByTestId('manual-reg-error')).toBeVisible({ timeout: 10_000 })

      // 3) Check mandatory phone/message consent and submit -> creates NEW ticket
      await page.getByTestId('manual-reg-consent').check()
      await page.getByTestId('manual-reg-submit').click()

      await expect(page.getByTestId('manual-reg-success')).toBeVisible({ timeout: 15_000 })
      const createdCode = (await page.getByTestId('manual-reg-created-code').innerText()).trim()
      expect(createdCode).toMatch(/^BAY-\d{4}-[A-Z0-9]{4}$/)

      const detailHref = await page.getByTestId('manual-reg-open-detail').getAttribute('href')
      expect(detailHref).toMatch(/\/admin\/collections\/registrations\/\d+$/)
      const matchId = /\/registrations\/(\d+)$/.exec(detailHref ?? '')
      createdRegId = matchId ? Number(matchId[1]) : null

      // 4) Click "Mở chi tiết phiếu →" and verify ticket details, source, assignee & manual creation activity
      await page.getByTestId('manual-reg-open-detail').click()
      await expect(page).toHaveURL(new RegExp(`/admin/collections/registrations/${createdRegId}`))
      await expect(page.getByTestId('registration-detail-workspace')).toBeVisible({
        timeout: 15_000,
      })
      await expect(page.getByTestId('workspace-customer-name')).toContainText(customerName)
      await expect(page.getByTestId('workspace-customer-phone')).toHaveText(normalizedPhone)
      await expect(page.getByTestId('registration-detail-workspace')).toContainText('Zalo')
      await expect(page.getByTestId('registration-detail-workspace')).toContainText('Mới tiếp nhận')
      await expect(page.getByTestId('registration-timeline')).toContainText(
        'Nhân viên tạo phiếu thủ công (nguồn: Zalo)',
      )

      // 5) Re-enter same phone + course on create screen -> shows duplicate warning with existing code & link
      await page.goto('/admin/collections/registrations/create')
      await expect(page.getByTestId('manual-registration-form')).toBeVisible({ timeout: 15_000 })
      await page.getByTestId('manual-reg-fullname').fill(customerName)
      await expect(page.getByTestId('manual-reg-fullname')).toHaveValue(customerName)
      await page.getByTestId('manual-reg-phone').fill(normalizedPhone)
      await page.getByTestId('manual-reg-source').selectOption('phone')
      await page.getByTestId('manual-reg-course').selectOption(String(courseId))
      await page.getByTestId('manual-reg-class').selectOption(String(classId))
      await page.getByTestId('manual-reg-consent').check()
      await page.getByTestId('manual-reg-submit').click()

      await expect(page.getByTestId('manual-reg-duplicate')).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('manual-reg-duplicate')).toContainText(
        `Khách đã có phiếu đang mở: ${createdCode}`,
      )
      await expect(page.getByTestId('manual-reg-duplicate-link')).toHaveAttribute(
        'href',
        `/admin/collections/registrations/${createdRegId}`,
      )
    } finally {
      const adminLoginCleanup = await request
        .post('/api/users/login', {
          data: { email: admin.email, password: admin.password },
        })
        .catch(() => null)
      const cleanupToken =
        adminLoginCleanup && adminLoginCleanup.ok()
          ? (((await adminLoginCleanup.json()) as { token?: string }).token ?? '')
          : ''
      if (cleanupToken) {
        const headers = { Authorization: `JWT ${cleanupToken}` }
        if (createdRegId !== null) {
          await request.delete(`/api/registrations/${createdRegId}`, { headers }).catch(() => {})
        }
        if (classId !== null) {
          await request.delete(`/api/classes/${classId}`, { headers }).catch(() => {})
        }
        if (courseId !== null) {
          await request.delete(`/api/courses/${courseId}`, { headers }).catch(() => {})
        }
        if (locationId !== null) {
          await request.delete(`/api/locations/${locationId}`, { headers }).catch(() => {})
        }
      }
      runHelper(['delete', String(consultant.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
