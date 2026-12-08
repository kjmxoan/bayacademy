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

test.describe('E5-02 — Public course registration & waitlist flow (desktop + mobile)', () => {
  test('AC-REG-01, AC-REG-02, AC-REG-03: submits open class and full class waitlist forms without login and verifies NEW records in Admin', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))

    // Distinct valid VN mobile numbers per project & form so repeated runs stay below 3/day/phone
    const phoneDigits = String(Date.now()).slice(-6)
    const openPhoneInput = isMobile
      ? `+84 932 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`
      : `+84 931 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`
    const openPhoneNormalized = isMobile ? `0932${phoneDigits}` : `0931${phoneDigits}`
    const waitlistPhoneInput = isMobile ? `0934${phoneDigits}` : `0933${phoneDigits}`
    const openEmail = `e2e.${suffix}@bayacademy.test`

    let token = ''
    let courseId: number | null = null
    const classIds: number[] = []
    const createdRegistrationIds: number[] = []

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(token.length).toBeGreaterThan(0)
      const authHeaders = { Authorization: `JWT ${token}` }

      const locRes = await request.get('/api/locations?limit=2&depth=0', { headers: authHeaders })
      const locations = ((await locRes.json()) as { docs: Array<{ id: number; name: string }> })
        .docs
      expect(locations.length).toBeGreaterThanOrEqual(2)
      const locPrimaryId = locations[0]!.id
      const locSecondaryId = locations[1]!.id

      const courseSlug = `e2e-reg-course-${suffix}`
      const courseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: `[E2E] Khóa Đăng Ký ${suffix}`,
          slug: courseSlug,
          summary: 'Khóa học kiểm thử luồng biểu mẫu đăng ký E5-02.',
          acceptsWaitlist: true,
          availableLocations: [locPrimaryId, locSecondaryId],
          referencePriceVnd: 7_500_000,
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      const openClassRes = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: `[E2E] Đợt Còn Chỗ ${suffix}`,
          course: courseId,
          location: locPrimaryId,
          startDate: futureIso(14),
          scheduleNote: 'T7–CN, 08:00–11:30',
          capacity: 10,
          priceVnd: 7_500_000,
          manuallyClosed: false,
          postponed: false,
          _status: 'published',
        },
      })
      expect(openClassRes.ok()).toBe(true)
      const openClassId = ((await openClassRes.json()) as { doc: { id: number } }).doc.id
      classIds.push(openClassId)

      const fullClassRes = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: `[E2E] Đợt Đã Đầy ${suffix}`,
          course: courseId,
          location: locSecondaryId,
          startDate: futureIso(21),
          scheduleNote: 'T2–T4–T6, 18:30–21:00',
          capacity: 4,
          priceVnd: 7_500_000,
          manuallyClosed: false,
          postponed: false,
          _status: 'published',
        },
      })
      expect(fullClassRes.ok()).toBe(true)
      const fullClassId = ((await fullClassRes.json()) as { doc: { id: number } }).doc.id
      classIds.push(fullClassId)

      // Mark second class full so its CTA becomes "Đăng ký chờ đợt sau"
      runHelper(['set-class-full', String(fullClassId)])

      // Visit course page as unauthenticated guest
      await page.goto(`/courses/${courseSlug}/`)

      const itemSelector = isMobile
        ? '[data-testid="course-class-card"]'
        : '[data-testid="course-class-row"]'

      // 1. Open class registration flow (including AC-REG-03 unchecked consent check)
      const openItem = page.locator(`${itemSelector}[data-class-status="open"]`)
      await expect(openItem).toBeVisible()
      await openItem
        .locator('[data-testid="registration-cta"][data-cta-mode="class"] button')
        .click()

      const dialog = page.locator('[data-testid="registration-dialog"]')
      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveAttribute('data-registration-mode', 'class')
      await expect(dialog.locator('[data-testid="registration-class-summary"]')).toContainText(
        `[E2E] Đợt Còn Chỗ ${suffix}`,
      )

      // On mobile 375px: sticky footer submit button stays inside viewport & zero horizontal overflow
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasOverflow).toBe(false)
      if (isMobile) {
        const footerBox = await dialog
          .locator('[data-testid="registration-sticky-footer"]')
          .boundingBox()
        const viewport = page.viewportSize()
        expect(footerBox).not.toBeNull()
        expect(viewport).not.toBeNull()
        if (footerBox && viewport) {
          expect(footerBox.y + footerBox.height).toBeLessThanOrEqual(viewport.height + 2)
        }
      }

      // Fill fields WITHOUT ticking consent -> AC-REG-03 inline error at consent checkbox
      await dialog.locator('input[name="fullName"]').fill('Nguyễn Minh Đăng')
      await dialog.locator('input[name="phone"]').fill(openPhoneInput)
      await dialog.locator('input[name="email"]').fill(openEmail)
      await dialog.locator('input[name="zalo"]').fill(openPhoneNormalized)
      await dialog.locator('textarea[name="note"]').fill('Đã có kinh nghiệm bay cơ bản.')

      await dialog.getByRole('button', { name: 'Gửi đăng ký' }).click()
      await expect(
        dialog.locator('[data-testid="registration-error-consentConfirmed"]'),
      ).toBeVisible()
      await expect(dialog.locator('[data-testid="registration-success"]')).toHaveCount(0)

      // Verify privacy policy link is rendered next to consent checkbox
      await expect(dialog.getByRole('link', { name: 'Chính sách bảo mật' })).toHaveAttribute(
        'href',
        '/p/chinh-sach-bao-mat/',
      )

      // Tick consent, wait past the 3s anti-spam minimum fill window, and submit
      await dialog.locator('input[name="consentConfirmed"]').check()
      await page.waitForTimeout(3_200)
      await dialog.getByRole('button', { name: 'Gửi đăng ký' }).click()

      const successView = dialog.locator('[data-testid="registration-success"]')
      await expect(successView).toBeVisible({ timeout: 15_000 })
      await expect(successView).toContainText('BAY đã nhận đăng ký của bạn')
      await expect(successView).toContainText('Chưa giữ chỗ')

      const openCodeText = await successView
        .locator('[data-testid="registration-success-code"]')
        .innerText()
      const openCodeMatch = openCodeText.match(/BAY-\d{4}-[A-Z2-9]{4}/)
      expect(openCodeMatch).not.toBeNull()
      const openCode = openCodeMatch![0]

      // Zero PII echoed on success screen
      const successHtml = await successView.innerText()
      expect(successHtml).not.toContain(openPhoneNormalized)
      expect(successHtml).not.toContain(openEmail)

      // Close modal
      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()
      await expect(dialog).toHaveCount(0)

      // 2. Full class waitlist registration flow (Screen 3 -> Screen 2)
      const fullItem = page.locator(`${itemSelector}[data-class-status="full"]`)
      await expect(fullItem).toContainText('Đã đủ chỗ')
      await fullItem
        .locator('[data-testid="registration-cta"][data-cta-mode="waitlist"] button')
        .click()

      await expect(dialog).toBeVisible()
      await expect(dialog).toHaveAttribute('data-registration-mode', 'waitlist')
      await expect(dialog.locator('[data-testid="registration-full-class-banner"]')).toContainText(
        `[E2E] Đợt Đã Đầy ${suffix}`,
      )

      // Full class location is pre-selected; choose preferred slot & month, fill name + phone + consent
      await dialog.locator('[data-testid="waitlist-slot-weekday"]').click()
      const monthSelect = dialog.locator('select[name="preferredMonth"]')
      const firstFutureMonth = await monthSelect.locator('option').nth(1).getAttribute('value')
      expect(firstFutureMonth).toBeTruthy()
      await monthSelect.selectOption(firstFutureMonth!)

      await dialog.locator('input[name="fullName"]').fill('Lê Thu Chờ Đợt Sau')
      await dialog.locator('input[name="phone"]').fill(waitlistPhoneInput)
      await dialog.locator('input[name="consentConfirmed"]').check()

      await page.waitForTimeout(3_200)
      await dialog.getByRole('button', { name: 'Đăng ký chờ' }).click()

      await expect(successView).toBeVisible({ timeout: 15_000 })
      const waitlistCodeText = await successView
        .locator('[data-testid="registration-success-code"]')
        .innerText()
      const waitlistCodeMatch = waitlistCodeText.match(/BAY-\d{4}-[A-Z2-9]{4}/)
      expect(waitlistCodeMatch).not.toBeNull()
      const waitlistCode = waitlistCodeMatch![0]

      await dialog.getByRole('button', { name: 'Đóng', exact: true }).click()

      // 3. Verify BOTH registrations in DB/API + Payload Admin UI with status NEW & system activity
      for (const [code, expectedType, expectedPhone] of [
        [openCode, 'class', openPhoneNormalized],
        [waitlistCode, 'waitlist', waitlistPhoneInput],
      ] as const) {
        const regRes = await request.get(
          `/api/registrations?where[code][equals]=${encodeURIComponent(code)}&depth=0`,
          { headers: authHeaders },
        )
        expect(regRes.ok()).toBe(true)
        const regDocs = (
          (await regRes.json()) as {
            docs: Array<{
              id: number
              code: string
              type: string
              status: string
              source: string
              phone: string
              consentConfirmed: boolean
              consentAt: string
            }>
          }
        ).docs
        expect(regDocs).toHaveLength(1)
        const doc = regDocs[0]!
        createdRegistrationIds.push(doc.id)
        expect(doc.type).toBe(expectedType)
        expect(doc.status).toBe('NEW')
        expect(doc.source).toBe('web')
        expect(doc.phone).toBe(expectedPhone)
        expect(doc.consentConfirmed).toBe(true)
        expect(doc.consentAt).toBeTruthy()

        const actRes = await request.get(
          `/api/registration-activities?where[registration][equals]=${doc.id}&depth=0`,
          { headers: authHeaders },
        )
        expect(actRes.ok()).toBe(true)
        const actDocs = (
          (await actRes.json()) as {
            docs: Array<{ actor: number | null; toStatus: string; note: string }>
          }
        ).docs
        expect(actDocs).toHaveLength(1)
        expect(actDocs[0]!.actor).toBeNull()
        expect(actDocs[0]!.toStatus).toBe('NEW')
        expect(actDocs[0]!.note).toContain('Khách gửi phiếu')
      }

      // Open Admin Registrations list view and confirm both newly created NEW tickets appear
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      await page.goto('/admin/collections/registrations')
      await expect(page.locator('body')).toContainText(openCode, { timeout: 15_000 })
      await expect(page.locator('body')).toContainText(waitlistCode)
      await expect(page.locator('body')).toContainText('Mới tiếp nhận')
    } finally {
      for (const id of createdRegistrationIds) {
        runHelper(['delete-registration', String(id)])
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
