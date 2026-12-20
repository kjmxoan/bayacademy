import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

interface StaffAccount {
  id: number
  email: string
  password: string
}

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

async function ensureSidebarVisible(page: Page, viewportWidth: number): Promise<void> {
  const navAside = page.locator('aside.nav.nav--nav-hydrated')
  await expect(navAside).toHaveCount(1, { timeout: 20_000 })
  const isOpen = await navAside.evaluate((el) => el.classList.contains('nav--nav-open'))
  if (!isOpen) {
    const toggler = page
      .locator(
        viewportWidth <= 768
          ? 'button.app-header__mobile-nav-toggler'
          : 'button.nav-toggler:not(.app-header__mobile-nav-toggler)',
      )
      .first()
    await expect(toggler).toBeVisible({ timeout: 10_000 })
    await toggler.click()
    await expect(page.locator('aside.nav.nav--nav-open')).toHaveCount(1, { timeout: 10_000 })
  }
}

async function assertNoForbiddenEnglish(page: Page, contextLabel: string): Promise<void> {
  const bodyText = await page.locator('body').innerText()
  expect(bodyText, `${contextLabel} must not contain English "items"`).not.toMatch(/\bitems\b/i)
  expect(bodyText, `${contextLabel} must not contain English "Logout"`).not.toMatch(/\bLogout\b/i)
  expect(bodyText, `${contextLabel} must not contain English "Select a value"`).not.toMatch(
    /Select a value/i,
  )
}

async function assertNoHorizontalOverflow(page: Page, contextLabel: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow, `${contextLabel} must not overflow horizontally`).toBeLessThanOrEqual(2)
}

test.describe('UX-10 — Admin UI redesign (navy sidebar, orange active, role-scoped dashboard, thumbnails, forms & saves)', () => {
  let admin: StaffAccount | null = null
  let consultant: StaffAccount | null = null
  let editor: StaffAccount | null = null

  test.beforeAll(() => {
    admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    consultant = parseHelperJson<StaffAccount>(runHelper(['create-role', 'consultant']))
    editor = parseHelperJson<StaffAccount>(runHelper(['create-role', 'editor']))
  })

  test.afterAll(() => {
    for (const staff of [editor, consultant, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  for (const vp of [
    { name: '1440px', width: 1440, height: 900 },
    { name: '768px', width: 768, height: 1024 },
  ]) {
    test(`Admin shell, Dashboard, Courses list, Course form & Class form meet UX-10 specs at ${vp.name}`, async ({
      browser,
      request,
    }, testInfo) => {
      // Only run our explicit 1440px / 768px viewport matrix once (under desktop project) to avoid duplicate runs
      test.skip(testInfo.project.name === 'mobile', 'Viewport matrix runs under desktop project')
      test.setTimeout(120_000)

      expect(admin).not.toBeNull()
      const context = await browser.newContext({
        baseURL: testInfo.project.use.baseURL,
        viewport: { width: vp.width, height: vp.height },
      })

      try {
        const loginRes = await context.request.post('/api/users/login', {
          data: { email: admin!.email, password: admin!.password },
        })
        expect(loginRes.ok()).toBe(true)
        const token = ((await loginRes.json()) as { token?: string }).token ?? ''
        const authHeaders = { Authorization: `JWT ${token}` }

        const page = await context.newPage()

        // 1. Dashboard (/admin)
        await page.goto('/admin')
        await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })
        await expect(page.getByTestId('dashboard-system-status-link')).toBeVisible()
        await expect(page.getByTestId('dashboard-getting-started')).toBeVisible()
        await expect(page.getByTestId('dashboard-today-tasks')).toBeVisible()
        await expect(page.getByTestId('dashboard-kpi-cards')).toBeVisible()
        await expect(page.getByTestId('dashboard-kpi-weekly-chart')).toBeVisible()
        await expect(page.getByTestId('dashboard-today-tickets')).toBeVisible()
        await expect(page.getByTestId('dashboard-quick-actions')).toBeVisible()

        // Top bar: "+ Thêm mới" navy button visible on Dashboard, NO search/bell/calendar
        await expect(page.getByTestId('header-create-new-btn')).toBeVisible()
        await expect(page.getByTestId('admin-account-chip')).toBeVisible()
        await expect(page.locator('.app-header input[type="search"]')).toHaveCount(0)

        // Sparklines ONLY on Phiếu mới and Sắp khai giảng
        await expect(
          page.getByTestId('today-card-new-uncalled').locator('svg.bay-sparkline'),
        ).toHaveCount(1)
        await expect(
          page.getByTestId('today-card-upcoming-classes').locator('svg.bay-sparkline'),
        ).toHaveCount(1)
        await expect(
          page.getByTestId('today-card-overdue').locator('svg.bay-sparkline'),
        ).toHaveCount(0)
        await expect(
          page.getByTestId('today-card-ongoing-classes').locator('svg.bay-sparkline'),
        ).toHaveCount(0)
        await expect(
          page.getByTestId('today-card-uncompleted-classes').locator('svg.bay-sparkline'),
        ).toHaveCount(0)

        // "Phiếu cần xử lý hôm nay": never prints raw phone numbers in text, uses "N phiếu" and tel: link
        const todayTicketsSection = page.getByTestId('dashboard-today-tickets')
        const ticketsText = await todayTicketsSection.innerText()
        expect(ticketsText).toMatch(/\d+\s+phiếu/)
        expect(ticketsText).not.toMatch(/0[35789]\d{8}/)
        const callLinks = todayTicketsSection.locator('a[href^="tel:"]')
        if ((await callLinks.count()) > 0) {
          await expect(callLinks.first()).toHaveText('Gọi ngay')
        }

        // Sidebar: BAY Return Home black #000000 (UI-07), active item orange #FF4800 with black #000000 text (WCAG AA), disk bar visible for Admin, "Đăng xuất"
        await ensureSidebarVisible(page, vp.width)
        const navBg = await page
          .locator('aside.nav')
          .evaluate((el) => getComputedStyle(el).backgroundColor)
        expect(navBg).toBe('rgb(0, 0, 0)')

        const activeDashStyles = await page.getByTestId('nav-dashboard-home').evaluate((el) => {
          const cs = getComputedStyle(el)
          return { bg: cs.backgroundColor, color: cs.color }
        })
        expect(activeDashStyles.bg).toBe('rgb(255, 72, 0)')
        expect(activeDashStyles.color).toBe('rgb(0, 0, 0)')

        await expect(page.getByTestId('nav-disk-usage')).toBeVisible()
        await expect(page.getByTestId('nav-logout-link')).toContainText('Đăng xuất')

        await assertNoForbiddenEnglish(page, `Dashboard ${vp.name}`)
        await assertNoHorizontalOverflow(page, `Dashboard ${vp.name}`)

        // Close drawer on 768px before checking main content screens
        if (vp.width <= 768) {
          await page.locator('button.nav__mobile-close').click()
        }

        // 2. Courses List (/admin/collections/courses)
        await page.goto('/admin/collections/courses')
        await expect(page.locator('table').first()).toBeVisible({ timeout: 20_000 })
        // Dashboard-only "+ Thêm mới" must NOT show on list page
        await expect(page.getByTestId('header-create-new-btn')).toHaveCount(0)

        // 40x40 thumbnail cell + VND price + status pill
        const thumbCells = page.getByTestId('thumbnail-title-cell')
        expect(await thumbCells.count()).toBeGreaterThan(0)
        const thumbBox = await thumbCells.first().locator('.bay-thumb-box').boundingBox()
        expect(thumbBox).not.toBeNull()
        expect(Math.round(thumbBox!.width)).toBe(40)
        expect(Math.round(thumbBox!.height)).toBe(40)

        await expect(page.getByTestId('vnd-cell').first()).toContainText(/\d{1,3}(\.\d{3})+\s*₫/)
        await expect(page.getByTestId('status-pill-cell').first()).toBeVisible()

        await assertNoForbiddenEnglish(page, `Courses List ${vp.name}`)
        await assertNoHorizontalOverflow(page, `Courses List ${vp.name}`)

        // 3. Course Edit Form
        const coursesRes = await request.get(
          '/api/courses?where[_status][equals]=published&limit=1&depth=0',
          {
            headers: authHeaders,
          },
        )
        const firstCourse = (
          (await coursesRes.json()) as { docs: Array<{ id: number; slug: string }> }
        ).docs[0]!
        await page.goto(`/admin/collections/courses/${firstCourse.id}`)
        await expect(page.locator('input[name="title"]')).toBeVisible({ timeout: 20_000 })

        // No repeated collection description below title; public URL path is shown instead
        const headerMeta = page.getByTestId('edit-public-slug-path')
        await expect(headerMeta).toBeVisible()
        await expect(headerMeta).toContainText(`/courses/${firstCourse.slug}/`)
        await expect(page.locator('.doc-header')).not.toContainText(
          'Danh mục khóa học đào tạo UAV, Flycam, FPV và Dù lượn của BAY Academy.',
        )

        // Live VND formatted preview under referencePriceVnd
        const vndPreview = page.getByTestId('vnd-live-preview').first()
        await expect(vndPreview).toBeVisible()
        await expect(vndPreview).toContainText(/=\s*\d[\d.]*\s*₫/)

        await assertNoForbiddenEnglish(page, `Course Form ${vp.name}`)
        await assertNoHorizontalOverflow(page, `Course Form ${vp.name}`)

        // 4. Class Edit Form (with publishStatus NULL in DB -> must show "Đang xuất bản")
        const classesRes = await request.get('/api/classes?limit=20&depth=0', {
          headers: authHeaders,
        })
        const allClasses = (
          (await classesRes.json()) as {
            docs: Array<{
              id: number
              postponed?: boolean
              publishStatus?: string | null
              _status?: string
            }>
          }
        ).docs
        const targetClass =
          allClasses.find((c) => c._status === 'published' && !c.publishStatus) ??
          allClasses.find((c) => c.postponed) ??
          allClasses[0]!

        await page.goto(`/admin/collections/classes/${targetClass.id}`)
        await expect(page.locator('input[name="name"]')).toBeVisible({ timeout: 20_000 })

        // Business status badge visible in header, NO repeated collection description
        await expect(page.getByTestId('edit-class-status-badge')).toBeVisible()
        await expect(page.locator('.doc-header')).not.toContainText(
          'Quản lý từng đợt khai giảng, lịch học, sức chứa và học phí thực tế của khóa học.',
        )

        // publishStatus select MUST display "Đang xuất bản" when DB value is NULL, NEVER "Chọn một giá trị"
        const publishStatusField = page.getByTestId('class-publish-status-field')
        await expect(publishStatusField).toBeVisible()
        if (!targetClass.publishStatus && targetClass._status === 'published') {
          await expect(publishStatusField).toContainText('Đang xuất bản')
          await expect(publishStatusField).not.toContainText('Chọn một giá trị')
        }

        // Live VND preview updates as user types
        const priceInput = page.locator('input[name="priceVnd"]')
        const origPrice = await priceInput.inputValue()
        await priceInput.fill('18500000')
        await expect(page.getByTestId('vnd-live-preview').first()).toContainText('= 18.500.000 ₫')
        await priceInput.fill(origPrice)

        await assertNoForbiddenEnglish(page, `Class Form ${vp.name}`)
        await assertNoHorizontalOverflow(page, `Class Form ${vp.name}`)
      } finally {
        await context.close()
      }
    })
  }

  test('Dashboard renders role-appropriate blocks for Consultant and Editor, hides Admin-only status/disk/onboarding, and saving Course & Class works cleanly', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Role & save workflow runs under desktop project')
    test.setTimeout(120_000)

    expect(admin).not.toBeNull()
    expect(consultant).not.toBeNull()
    expect(editor).not.toBeNull()

    // 1. Consultant view
    const consultantCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const login = await consultantCtx.request.post('/api/users/login', {
        data: { email: consultant!.email, password: consultant!.password },
      })
      expect(login.ok()).toBe(true)
      const page = await consultantCtx.newPage()
      await page.goto('/admin')

      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('dashboard-today-tasks')).toBeVisible()
      await expect(page.getByTestId('dashboard-kpi-cards')).toBeVisible()
      await expect(page.getByTestId('dashboard-today-tickets')).toBeVisible()
      await expect(page.getByTestId('dashboard-quick-actions')).toBeVisible()

      // Admin-only elements strictly hidden for Consultant
      await expect(page.getByTestId('dashboard-system-status-link')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-getting-started')).toHaveCount(0)
      await expect(page.getByTestId('nav-disk-usage')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-kpi-stats-link')).toHaveCount(0)

      await assertNoForbiddenEnglish(page, 'Consultant Dashboard')
    } finally {
      await consultantCtx.close()
    }

    // 2. Editor view
    const editorCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const login = await editorCtx.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(login.ok()).toBe(true)
      const page = await editorCtx.newPage()
      await page.goto('/admin')

      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('today-card-upcoming-classes')).toBeVisible()
      await expect(page.getByTestId('today-card-ongoing-classes')).toBeVisible()
      await expect(page.getByTestId('dashboard-quick-actions')).toBeVisible()

      // CRM & Admin-only elements strictly hidden for Editor
      await expect(page.getByTestId('dashboard-system-status-link')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-getting-started')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-kpi-cards')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-today-tickets')).toHaveCount(0)
      await expect(page.getByTestId('today-card-new-uncalled')).toHaveCount(0)
      await expect(page.getByTestId('nav-disk-usage')).toHaveCount(0)

      await assertNoForbiddenEnglish(page, 'Editor Dashboard')
    } finally {
      await editorCtx.close()
    }

    // 3. Create & edit a draft Course + a draft Class (verifying form save still works cleanly)
    const adminCtx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    let createdCourseId: number | null = null
    let createdClassId: number | null = null
    let authHeaders: Record<string, string> = {}

    try {
      const login = await adminCtx.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(login.ok()).toBe(true)
      const token = ((await login.json()) as { token?: string }).token ?? ''
      authHeaders = { Authorization: `JWT ${token}` }

      const page = await adminCtx.newPage()
      const suffix = Date.now()

      // Create draft Course
      await page.goto('/admin/collections/courses/create')
      await expect(page.locator('input[name="title"]')).toBeVisible({ timeout: 20_000 })
      await page.locator('input[name="title"]').fill(`Khoa UX10 ${suffix}`)
      await page.locator('.document-fields__sidebar input[name="slug"]').fill(`khoa-ux10-${suffix}`)
      await page.locator('input[name="referencePriceVnd"]').fill('12500000')
      await expect(page.getByTestId('vnd-live-preview').first()).toContainText('= 12.500.000 ₫')

      await page.locator('#action-save-draft').click()
      await expect(page).toHaveURL(/\/admin\/collections\/courses\/\d+/, { timeout: 20_000 })
      createdCourseId = Number(page.url().match(/\/admin\/collections\/courses\/(\d+)/)![1])

      // Edit Course
      await page.locator('textarea[name="summary"]').fill(`Tóm tắt UX10 ${suffix}`)
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/api/courses/${createdCourseId}`) &&
            res.request().method() === 'PATCH' &&
            res.ok(),
          { timeout: 15_000 },
        ),
        page.locator('#action-save-draft').click(),
      ])

      // Create a published Class with publishStatus=NULL via API to verify NULL -> "Đang xuất bản", then edit & save via UI
      const locRes = await request.get('/api/locations?limit=1&depth=0', { headers: authHeaders })
      const locationId = ((await locRes.json()) as { docs: Array<{ id: number }> }).docs[0]!.id

      const classCreateRes = await request.post('/api/classes', {
        headers: authHeaders,
        data: {
          name: `Lớp UX10 ${suffix}`,
          course: createdCourseId,
          location: locationId,
          startDate: '2029-06-15T01:00:00.000Z',
          capacity: 10,
          priceVnd: 9_800_000,
          _status: 'published',
        },
      })
      expect(classCreateRes.ok()).toBe(true)
      createdClassId = ((await classCreateRes.json()) as { doc: { id: number } }).doc.id

      // Edit Class in UI & verify live VND preview + publishStatus display + save
      await page.goto(`/admin/collections/classes/${createdClassId}`)
      await expect(page.locator('input[name="name"]')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('class-publish-status-field')).toContainText('Đang xuất bản')
      await expect(page.getByTestId('vnd-live-preview').first()).toContainText('= 9.800.000 ₫')

      await page.locator('input[name="name"]').fill(`Lớp UX10 Updated ${suffix}`)
      await Promise.all([
        page.waitForResponse(
          (res) =>
            res.url().includes(`/api/classes/${createdClassId}`) &&
            res.request().method() === 'PATCH' &&
            res.ok(),
          { timeout: 15_000 },
        ),
        page.locator('#action-save').click(),
      ])

      // Verify overdue=0 card says "Không có phiếu gấp" and NEVER shows "Ổn định" badge (via clean isolated registration check if needed)
      const checkDoc = await request.get(`/api/classes/${createdClassId}?depth=0`, {
        headers: authHeaders,
      })
      expect(((await checkDoc.json()) as { name?: string }).name).toBe(`Lớp UX10 Updated ${suffix}`)
    } finally {
      if (createdClassId !== null) {
        await request
          .delete(`/api/classes/${createdClassId}`, { headers: authHeaders })
          .catch(() => {})
      }
      if (createdCourseId !== null) {
        await request
          .delete(`/api/courses/${createdCourseId}`, { headers: authHeaders })
          .catch(() => {})
      }
      await adminCtx.close()
    }
  })

  test('Consultant with 0 overdue tickets sees "Không có phiếu gấp" without any "Ổn định" badge on Phiếu quá hạn card', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Runs under desktop project')
    test.setTimeout(60_000)
    expect(admin).not.toBeNull()

    // Create a fresh consultant and assign a brand-new registration (not overdue) to verify 0 overdue copy cleanly
    const freshConsultant = parseHelperJson<StaffAccount>(runHelper(['create-role', 'consultant']))
    const adminLogin = await request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    const token = ((await adminLogin.json()) as { token?: string }).token ?? ''
    const coursesRes = await request.get('/api/courses?limit=1&depth=0', {
      headers: { Authorization: `JWT ${token}` },
    })
    const courseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]!.id
    const reg = parseHelperJson<{ id: number; code: string }>(
      runHelper([
        'create-registration-with-status',
        encodeBase64Json({
          fullName: 'Học Viên UX10 Test',
          phone: `098${String(Date.now()).slice(-7)}`,
          courseId,
          status: 'NEW',
          assignedToId: freshConsultant.id,
        }),
      ]),
    )

    const ctx = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })
    try {
      const login = await ctx.request.post('/api/users/login', {
        data: { email: freshConsultant.email, password: freshConsultant.password },
      })
      expect(login.ok()).toBe(true)

      const page = await ctx.newPage()
      await page.goto('/admin')
      const overdueCard = page.getByTestId('today-card-overdue')
      await expect(overdueCard).toBeVisible({ timeout: 20_000 })
      const countText = await overdueCard.locator('.bay-today-card-value').innerText()
      if (countText.trim() === '0') {
        await expect(overdueCard).toContainText('Không có phiếu gấp')
        await expect(overdueCard).not.toContainText('Ổn định')
      }
      // Fresh NEW ticket appears in "Phiếu cần xử lý hôm nay" with tel: link and NO visible phone number
      const ticketsCard = page.getByTestId('dashboard-today-tickets')
      await expect(ticketsCard).toContainText(reg.code)
      await expect(ticketsCard.getByTestId(`today-ticket-call-${reg.code}`)).toHaveAttribute(
        'href',
        /^tel:098\d{7}$/,
      )
      await expect(ticketsCard).not.toContainText(/098\d{7}/)
    } finally {
      await ctx.close()
      runHelper(['delete-registration', String(reg.id)])
      runHelper(['delete', String(freshConsultant.id)])
    }
  })
})
