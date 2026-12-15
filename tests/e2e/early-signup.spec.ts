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

function shiftDaysIso(daysDelta: number): string {
  return new Date(Date.now() + daysDelta * 24 * 60 * 60 * 1000).toISOString()
}

test.describe('E4-03 — Early sign-up flow for courses without displayed classes (AC-CRS-02)', () => {
  test('AC-CRS-02: displays early-signup block + pre-selected form (type=early_bird, status=NEW), catalog/home "Đăng ký sớm" labels, and contact-only view when acceptsWaitlist=false', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))

    // Distinct visitor IP per project so parallel E2E tests stay cleanly separated in IP rate limiter
    await page.setExtraHTTPHeaders({
      'x-forwarded-for': isMobile ? '203.0.113.202' : '203.0.113.201',
    })

    const phoneDigits = String(Date.now()).slice(-6)
    const phoneInput = isMobile
      ? `+84 936 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`
      : `+84 935 ${phoneDigits.slice(0, 3)} ${phoneDigits.slice(3)}`
    const phoneNormalized = isMobile ? `0936${phoneDigits}` : `0935${phoneDigits}`

    let token = ''
    let earlyCourseId: number | null = null
    let noWaitlistCourseId: number | null = null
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

      // Fetch 3 seeded locations: attach ONLY the first 2 to availableLocations and exclude the 3rd
      const locRes = await request.get('/api/locations?limit=3&depth=0', { headers: authHeaders })
      const locations = (
        (await locRes.json()) as { docs: Array<{ id: number; name: string; city?: string }> }
      ).docs
      expect(locations.length).toBeGreaterThanOrEqual(3)
      const loc1 = locations[0]!
      const loc2 = locations[1]!
      const locExcluded = locations[2]!

      // 1. Course with NO displayed classes (only a draft upcoming + a finished past class) & acceptsWaitlist = true
      const earlySlug = `e2e-early-signup-${suffix}`
      const earlyTitle = `[E2E] Khóa Đăng Ký Sớm ${suffix}`
      const earlyCourseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: earlyTitle,
          slug: earlySlug,
          summary: 'Khóa học kiểm thử luồng đăng ký sớm E4-03 khi chưa có lớp mở.',
          acceptsWaitlist: true,
          availableLocations: [loc1.id, loc2.id],
          referencePriceVnd: 18_500_000,
          _status: 'published',
        },
      })
      expect(earlyCourseRes.ok()).toBe(true)
      earlyCourseId = ((await earlyCourseRes.json()) as { doc: { id: number } }).doc.id

      // Add a draft upcoming class + a finished published class: neither should count as displayed!
      const draftClassRes = await request.post('/api/classes?draft=true', {
        headers: authHeaders,
        data: {
          name: `[E2E] Lớp Nháp ${suffix}`,
          course: earlyCourseId,
          location: loc1.id,
          startDate: shiftDaysIso(20),
          capacity: 8,
          priceVnd: 18_000_000,
          _status: 'draft',
        },
      })
      expect(draftClassRes.ok()).toBe(true)
      classIds.push(((await draftClassRes.json()) as { doc: { id: number } }).doc.id)

      const pastClassRes = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: `[E2E] Lớp Đã Kết Thúc ${suffix}`,
          course: earlyCourseId,
          location: loc1.id,
          startDate: shiftDaysIso(-10),
          endDate: shiftDaysIso(-8),
          capacity: 8,
          priceVnd: 18_000_000,
          _status: 'published',
        },
      })
      expect(pastClassRes.ok()).toBe(true)
      classIds.push(((await pastClassRes.json()) as { doc: { id: number } }).doc.id)

      // 2. Course with NO displayed classes & acceptsWaitlist = false
      const noWaitlistSlug = `e2e-no-waitlist-${suffix}`
      const noWaitlistTitle = `[E2E] Khóa Chưa Có Lịch ${suffix}`
      const noWaitlistRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: noWaitlistTitle,
          slug: noWaitlistSlug,
          summary: 'Khóa kiểm thử trạng thái tắt waitlist E4-03.',
          acceptsWaitlist: false,
          referencePriceVnd: 12_000_000,
          _status: 'published',
        },
      })
      expect(noWaitlistRes.ok()).toBe(true)
      noWaitlistCourseId = ((await noWaitlistRes.json()) as { doc: { id: number } }).doc.id

      // === Part A: AC-CRS-02 course with no classes & acceptsWaitlist = true ===
      await page.goto(`/courses/${earlySlug}/`)

      // Zero horizontal overflow at desktop and 375px mobile
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasOverflow).toBe(false)

      // Class table/cards are replaced by the early-signup block
      await expect(page.locator('[data-testid="course-class-list"]')).toHaveCount(0)
      const earlySection = page.locator('[data-testid="course-early-signup"]')
      await expect(earlySection).toBeVisible()
      await expect(earlySection).toContainText('Chưa có lớp phù hợp — Đăng ký sớm')

      // Reused inline form is visible, pre-selected for this course, with mode = early_bird
      const inlineForm = earlySection.locator('[data-testid="registration-inline-form"]')
      await expect(inlineForm).toBeVisible()
      await expect(inlineForm).toHaveAttribute('data-registration-mode', 'early_bird')
      await expect(
        inlineForm.locator('[data-testid="registration-early-bird-course"]'),
      ).toContainText(earlyTitle)

      // Only course.availableLocations are selectable (loc1, loc2 shown; locExcluded hidden)
      await expect(inlineForm.locator(`[data-testid="waitlist-location-${loc1.id}"]`)).toBeVisible()
      await expect(inlineForm.locator(`[data-testid="waitlist-location-${loc2.id}"]`)).toBeVisible()
      await expect(
        inlineForm.locator(`[data-testid="waitlist-location-${locExcluded.id}"]`),
      ).toHaveCount(0)

      // Mobile 375px: sticky footer stays inside viewport when interacting with inline form
      if (isMobile) {
        await inlineForm.locator('input[name="fullName"]').scrollIntoViewIfNeeded()
        const footerBox = await inlineForm
          .locator('[data-testid="registration-sticky-footer"]')
          .boundingBox()
        const viewport = page.viewportSize()
        expect(footerBox).not.toBeNull()
        expect(viewport).not.toBeNull()
        if (footerBox && viewport) {
          expect(footerBox.y + footerBox.height).toBeLessThanOrEqual(viewport.height + 2)
        }
      }

      // Fill early-signup preferences & contact info
      await inlineForm.locator(`[data-testid="waitlist-location-${loc2.id}"]`).click()
      const monthSelect = inlineForm.locator('select[name="preferredMonth"]')
      const selectedMonth = await monthSelect.locator('option').nth(1).getAttribute('value')
      expect(selectedMonth).toBeTruthy()
      await monthSelect.selectOption(selectedMonth!)
      await inlineForm.locator('[data-testid="waitlist-slot-flexible"]').click()

      await inlineForm.locator('input[name="fullName"]').fill('Trần Quốc Bảo')
      await inlineForm.locator('input[name="phone"]').fill(phoneInput)
      await inlineForm.locator('textarea[name="note"]').fill('Mong muốn học vào cuối tuần sau Tết.')
      await inlineForm.locator('input[name="consentConfirmed"]').check()

      // Wait past 3s minimum fill time and submit
      await page.waitForTimeout(3_200)
      await inlineForm.getByRole('button', { name: 'Đăng ký sớm', exact: true }).click()

      // Screen 2 confirmation reused cleanly with code and zero PII echoed
      const successView = earlySection.locator('[data-testid="registration-success"]')
      await expect(successView).toBeVisible({ timeout: 15_000 })
      await expect(successView).toContainText('BAY đã nhận đăng ký của bạn')
      await expect(successView).toContainText('Chưa giữ chỗ')

      const codeText = await successView
        .locator('[data-testid="registration-success-code"]')
        .innerText()
      const codeMatch = codeText.match(/BAY-\d{4}-[A-Z2-9]{4}/)
      expect(codeMatch).not.toBeNull()
      const registrationCode = codeMatch![0]
      expect(await successView.innerText()).not.toContain(phoneNormalized)

      // Verify record in DB/API: type = early_bird, status = NEW, source = web, system activity
      const regRes = await request.get(
        `/api/registrations?where[code][equals]=${encodeURIComponent(registrationCode)}&depth=0`,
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
            course: number
            class: number | null
            preferredLocation: number | null
            preferredMonth: string | null
            preferredSlot: string | null
            consentConfirmed: boolean
          }>
        }
      ).docs
      expect(regDocs).toHaveLength(1)
      const regDoc = regDocs[0]!
      createdRegistrationIds.push(regDoc.id)
      expect(regDoc.type).toBe('early_bird')
      expect(regDoc.status).toBe('NEW')
      expect(regDoc.source).toBe('web')
      expect(regDoc.phone).toBe(phoneNormalized)
      expect(regDoc.course).toBe(earlyCourseId)
      expect(regDoc.class).toBeNull()
      expect(regDoc.preferredLocation).toBe(loc2.id)
      expect(regDoc.preferredMonth).toBe(selectedMonth)
      expect(regDoc.preferredSlot).toBe('flexible')
      expect(regDoc.consentConfirmed).toBe(true)

      const actRes = await request.get(
        `/api/registration-activities?where[registration][equals]=${regDoc.id}&depth=0`,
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
      expect(actDocs[0]!.note).toContain('Khách gửi phiếu đăng ký sớm')

      // === Part B: Course with no displayed classes & acceptsWaitlist = false ===
      await page.goto(`/courses/${noWaitlistSlug}/`)
      const noScheduleBlock = page.locator('[data-testid="course-no-schedule"]')
      await expect(noScheduleBlock).toBeVisible()
      await expect(noScheduleBlock).toContainText('Hiện chưa có lịch khai giảng')
      // Has Zalo or call CTA, and ZERO forms or registration CTAs anywhere on the page
      const contactActionCount = await noScheduleBlock.locator('a').count()
      expect(contactActionCount).toBeGreaterThanOrEqual(1)
      await expect(page.locator('form')).toHaveCount(0)
      await expect(page.locator('[data-testid="registration-inline-form"]')).toHaveCount(0)
      await expect(page.locator('[data-testid="registration-cta"]')).toHaveCount(0)
      await expect(page.locator('[data-testid="course-early-signup"]')).toHaveCount(0)

      // === Part C: /courses/ catalog shows reference price + "Đăng ký sớm" badge (UX-09 #4); homepage course card shows "Đăng ký sớm" ===
      await page.goto('/courses/')
      const earlyCatalogCard = page
        .locator('[data-testid="course-catalog-card"]')
        .filter({ hasText: earlyTitle })
      await expect(earlyCatalogCard).toHaveCount(1)
      await expect(earlyCatalogCard).toContainText('Đăng ký sớm')
      await expect(earlyCatalogCard).not.toContainText('Từ ')
      const cardPrice = earlyCatalogCard.locator('[data-testid="course-card-price"]')
      await expect(cardPrice).toHaveText('Học phí tham khảo 18.500.000 ₫')

      await page.goto('/')
      const homeCoursesSection = page.locator('section[data-slot-key="home.courses"]')
      const earlyHomeCard = homeCoursesSection
        .locator('[data-testid="course-group-card"]')
        .filter({ hasText: earlyTitle })
      await expect(earlyHomeCard).toHaveCount(1)
      await expect(earlyHomeCard).toContainText('Đăng ký sớm')
      await expect(earlyHomeCard).not.toContainText('Từ ')
      await expect(earlyHomeCard).not.toContainText('18.500.000')

      const hotTrendEarlyCard = page
        .locator('section[data-slot-key="home.hot_trend"] [data-testid="hot-trend-card"]')
        .filter({ hasText: earlyTitle })
      await expect(hotTrendEarlyCard).toHaveCount(1)
      await expect(hotTrendEarlyCard).toContainText('Đăng ký sớm')
      await expect(hotTrendEarlyCard).not.toContainText('Từ ')

      // === Part D: Confirm early_bird NEW ticket appears in Payload Admin UI ===
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      await page.goto('/admin/collections/registrations')
      await expect(page.locator('body')).toContainText(registrationCode, { timeout: 15_000 })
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
        for (const id of [earlyCourseId, noWaitlistCourseId]) {
          if (id !== null) {
            await request.delete(`/api/courses/${id}`, { headers: authHeaders }).catch(() => {})
          }
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })
})
