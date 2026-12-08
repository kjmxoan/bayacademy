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

function parseUserJson(output: string): { id: number; email: string; password: string } {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as { id: number; email: string; password: string }
}

function futureIso(daysFromNow: number): string {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString()
}

test.describe('E5-05 — Admin seat hold, class switch, seat release & live course page badge update', () => {
  test('updates "Còn N chỗ" on /courses/{slug}/ immediately after Admin holds, switches, and releases a seat', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const phoneDigits = String(Date.now()).slice(-6)
    const phone = isMobile ? `0948${phoneDigits}` : `0947${phoneDigits}`

    let token = ''
    let courseId: number | null = null
    let registrationId: number | null = null
    const classIds: number[] = []

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(token.length).toBeGreaterThan(0)
      const authHeaders = { Authorization: `JWT ${token}` }

      const locRes = await request.get('/api/locations?limit=1&depth=0', { headers: authHeaders })
      const locationId = ((await locRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(locationId).toBeDefined()

      const courseSlug = `e2e-seat-hold-${suffix}`
      const courseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: `[E2E] Khóa Giữ Chỗ ${suffix}`,
          slug: courseSlug,
          summary: 'Khóa kiểm thử giữ chỗ, đổi lớp và cập nhật số chỗ còn lại E5-05.',
          acceptsWaitlist: true,
          availableLocations: [locationId],
          referencePriceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      // Two upcoming published classes with capacity = 3 (almostFullSeats default = 2):
      // 0 seats taken -> "Còn chỗ" (3 left > 2); 1 seat taken -> "Còn 2 chỗ" (2 left <= 2)
      const class1Name = `[E2E] Đợt 1 Giữ Chỗ ${suffix}`
      const class1Res = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: class1Name,
          course: courseId,
          location: locationId,
          startDate: futureIso(14),
          scheduleNote: 'T7–CN, 08:00–11:30',
          capacity: 3,
          priceVnd: 7_500_000,
          manuallyClosed: false,
          postponed: false,
          _status: 'published',
        },
      })
      expect(class1Res.ok()).toBe(true)
      const class1Id = ((await class1Res.json()) as { doc: { id: number } }).doc.id
      classIds.push(class1Id)

      const class2Name = `[E2E] Đợt 2 Đổi Lớp ${suffix}`
      const class2Res = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: class2Name,
          course: courseId,
          location: locationId,
          startDate: futureIso(28),
          scheduleNote: 'T2–T4–T6, 18:30–21:00',
          capacity: 3,
          priceVnd: 8_500_000,
          manuallyClosed: false,
          postponed: false,
          _status: 'published',
        },
      })
      expect(class2Res.ok()).toBe(true)
      const class2Id = ((await class2Res.json()) as { doc: { id: number } }).doc.id
      classIds.push(class2Id)

      // Create a NEW registration for this course
      const regRes = await request.post('/api/registrations', {
        headers: authHeaders,
        data: {
          type: 'class',
          fullName: `Học Viên Giữ Chỗ ${suffix}`,
          phone,
          course: courseId,
          class: class1Id,
          source: 'phone',
          consentConfirmed: true,
        },
      })
      expect(regRes.ok()).toBe(true)
      registrationId = ((await regRes.json()) as { doc: { id: number } }).doc.id

      const itemSelector = isMobile
        ? '[data-testid="course-class-card"]'
        : '[data-testid="course-class-row"]'

      // 1. Before holding seat: both classes show "Còn chỗ" (3/3 seats left)
      await page.goto(`/courses/${courseSlug}/`)
      const class1CardBefore = page.locator(itemSelector).filter({ hasText: '7.500.000 ₫' })
      const class2CardBefore = page.locator(itemSelector).filter({ hasText: '8.500.000 ₫' })
      await expect(class1CardBefore).toContainText('Còn chỗ')
      await expect(class2CardBefore).toContainText('Còn chỗ')

      // 2. Log in as Admin and open the registration edit view in Payload Admin
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      await page.goto(`/admin/collections/registrations/${registrationId}`)
      const panel = page.locator('[data-testid="registration-transition-panel"]')
      await expect(panel).toBeVisible({ timeout: 20_000 })
      await expect(panel.locator('[data-testid="registration-current-status"]')).toHaveText(
        'Mới tiếp nhận',
      )

      // Transition NEW -> CONTACTED
      await panel.locator('[data-testid="transition-btn-CONTACTED"]').click()
      await panel.locator('#transition-reason-input').fill('Đã gọi tư vấn lịch học tháng tới')
      await panel.locator('[data-testid="transition-confirm-submit"]').click()
      await expect(panel.locator('[data-testid="registration-current-status"]')).toHaveText(
        'Đã liên hệ',
        { timeout: 15_000 },
      )

      // Transition CONTACTED -> HELD via "Giữ chỗ lớp học" showing remaining seats (3/3)
      await panel.locator('[data-testid="transition-btn-HELD"]').click()
      const holdSelect = panel.locator('[data-testid="transition-class-select"]')
      await expect(holdSelect).toBeVisible()
      await expect(holdSelect).toContainText('Còn 3/3 chỗ')
      await holdSelect.selectOption(String(class1Id))
      await panel.locator('[data-testid="transition-confirm-submit"]').click()

      await expect(panel.locator('[data-testid="registration-current-status"]')).toHaveText(
        'Đã giữ chỗ',
        { timeout: 15_000 },
      )
      await expect(panel.locator('[data-testid="registration-held-class-info"]')).toContainText(
        class1Name,
      )
      await expect(panel.locator('[data-testid="transition-btn-switch-class"]')).toBeVisible()

      // 3. Reload /courses/{slug}/ -> class1 immediately displays "Còn 2 chỗ" via revalidation!
      await page.goto(`/courses/${courseSlug}/`, { waitUntil: 'domcontentloaded' })
      const class1CardHeld = page.locator(itemSelector).filter({ hasText: '7.500.000 ₫' })
      const class2CardHeld = page.locator(itemSelector).filter({ hasText: '8.500.000 ₫' })
      await expect(class1CardHeld).toContainText('Còn 2 chỗ')
      await expect(class2CardHeld).toContainText('Còn chỗ')

      // 4. Admin switches held class from class1 -> class2 via "Đổi lớp"
      await page.goto(`/admin/collections/registrations/${registrationId}`)
      await expect(panel).toBeVisible({ timeout: 20_000 })
      await panel.locator('[data-testid="transition-btn-switch-class"]').click()
      const switchSelect = panel.locator('[data-testid="switch-class-select"]')
      await expect(switchSelect).toBeVisible()
      await expect(switchSelect).toContainText(class2Name)
      await switchSelect.selectOption(String(class2Id))
      await panel.locator('[data-testid="switch-class-submit"]').click()

      await expect(panel.locator('[data-testid="registration-held-class-info"]')).toContainText(
        class2Name,
        { timeout: 15_000 },
      )

      // 5. Reload /courses/{slug}/ -> class1 back to "Còn chỗ", class2 now shows "Còn 2 chỗ"!
      await page.goto(`/courses/${courseSlug}/`, { waitUntil: 'domcontentloaded' })
      await expect(page.locator(itemSelector).filter({ hasText: '7.500.000 ₫' })).toContainText(
        'Còn chỗ',
      )
      await expect(page.locator(itemSelector).filter({ hasText: '8.500.000 ₫' })).toContainText(
        'Còn 2 chỗ',
      )

      // 6. Admin releases seat (HELD -> CONTACTED) -> both classes return to "Còn chỗ"
      await page.goto(`/admin/collections/registrations/${registrationId}`)
      await expect(panel).toBeVisible({ timeout: 20_000 })
      await panel.locator('[data-testid="transition-btn-CONTACTED"]').click()
      await panel.locator('#transition-reason-input').fill('Học viên xin dời kế hoạch học')
      await panel.locator('[data-testid="transition-confirm-submit"]').click()
      await expect(panel.locator('[data-testid="registration-current-status"]')).toHaveText(
        'Đã liên hệ',
        { timeout: 15_000 },
      )

      await page.goto(`/courses/${courseSlug}/`, { waitUntil: 'domcontentloaded' })
      await expect(page.locator(itemSelector).filter({ hasText: '7.500.000 ₫' })).toContainText(
        'Còn chỗ',
      )
      await expect(page.locator(itemSelector).filter({ hasText: '8.500.000 ₫' })).toContainText(
        'Còn chỗ',
      )
    } finally {
      if (registrationId !== null) {
        runHelper(['delete-registration', String(registrationId)])
      }
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const id of classIds) {
          await request.delete(`/api/classes/${id}`, { headers: authHeaders }).catch(() => {})
        }
        if (courseId !== null) {
          await request.delete(`/api/courses/${courseId}`, { headers: authHeaders }).catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })
})
