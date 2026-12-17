import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

interface StaffUser {
  id: number | string
  email: string
  password: string
  role: string
}

const tsxBin = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const helperPath = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runHelper(args: string[]): string {
  return execFileSync(tsxBin, [helperPath, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): StaffUser {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as StaffUser
}

test.describe('UX-14 — Admin deduplication, role-hidden advanced collections & Homepage Trust Stats', () => {
  let admin: StaffUser | null = null
  let editor: StaffUser | null = null
  let adminToken = ''
  let originalTrustStats: Array<{ value: string; label: string }> = []

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    editor = parseUserJson(runHelper(['create-role', 'editor']))

    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    const settingsRes = await request.get('/api/globals/site-settings?depth=0', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    if (settingsRes.ok()) {
      const settings = (await settingsRes.json()) as {
        trustStats?: Array<{ value?: string; label?: string }>
      }
      if (Array.isArray(settings.trustStats)) {
        originalTrustStats = settings.trustStats
          .filter((item): item is { value: string; label: string } =>
            Boolean(item?.value && item?.label),
          )
          .map((item) => ({ value: item.value, label: item.label }))
      }
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: { trustStats: originalTrustStats },
        })
        .catch(() => {})
    }
    for (const staff of [editor, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Editor does NOT see Khối hiển thị, Bộ phân loại, or Navigation Chế độ nâng cao, while still using Menu tree', async ({
    browser,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Role visibility check runs under desktop project',
    )
    expect(editor).not.toBeNull()

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin')
      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })

      // Sidebar: expand Nâng cao (if present) and assert admin-only collections are hidden from Editor
      const navAside = page.locator('aside.nav')
      await expect(navAside).toBeVisible()
      await expect(navAside.locator('#nav-student-stories')).toContainText('Câu chuyện học viên')
      await expect(navAside.locator('#nav-testimonials')).toContainText('Trích dẫn ngắn')

      const advancedGroup = page.getByTestId('nav-group-Nâng cao')
      if ((await advancedGroup.count()) > 0) {
        await advancedGroup.locator('button.nav-group__toggle').click()
        await expect(advancedGroup.locator('#nav-background-videos')).toBeVisible()
      }

      await expect(navAside.locator('#nav-slots')).toHaveCount(0)
      await expect(navAside.locator('#nav-placement-items')).toHaveCount(0)
      await expect(navAside.locator('#nav-vocabularies')).toHaveCount(0)
      await expect(page.getByTestId('nav-starter-content-link')).toHaveCount(0)

      // Navigation: Editor uses visual tree editor and NEVER sees "Chế độ nâng cao" tab/link or /form
      await page.goto('/admin/globals/navigation')
      await expect(page.getByTestId('navigation-editor-page')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('nav-advanced-mode-link')).toHaveCount(0)

      await page.goto('/admin/globals/navigation/form')
      await expect(page.getByTestId('nav-advanced-forbidden')).toBeVisible({ timeout: 15_000 })

      // Homepage Editor: Editor sees Trust Stats card read-only right after Đầu trang
      await page.goto('/admin/trang-chu')
      await expect(page.getByTestId('home-trust-stats-card')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('trust-stats-readonly')).toBeVisible()
      await expect(page.getByTestId('trust-stat-save-btn')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })

  test('Admin sees deduplicated Dashboard, advanced collections, Navigation /form, and edits Trust Stats on /admin/trang-chu -> live homepage', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Admin UX-14 suite runs under desktop project')
    test.setTimeout(120_000)
    expect(admin).not.toBeNull()

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()

      // 1. Dashboard: NO duplicate 3 KPI tiles (Phiếu mới / Đã TT / Doanh thu), keeps "Thống kê chi tiết →",
      //    merged single ticket list, strictly 1 link to Cài đặt hệ thống in onboarding checklist
      await page.goto('/admin')
      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('dashboard-kpi-cards')).toBeVisible()
      await expect(page.getByTestId('dashboard-kpi-new')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-kpi-paid')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-kpi-revenue')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-kpi-stats-link')).toBeVisible()
      await expect(page.getByTestId('dashboard-kpi-stats-link')).toContainText('Thống kê chi tiết')

      // Single merged ticket list
      await expect(page.getByTestId('dashboard-today-tickets')).toHaveCount(1)
      await expect(page.getByTestId('dashboard-alerts-compact')).toHaveCount(0)

      // Onboarding checklist has strictly 1 button to /admin/globals/site-settings
      const gettingStarted = page.getByTestId('dashboard-getting-started')
      await expect(gettingStarted).toBeVisible()
      await expect(gettingStarted.locator('a[href="/admin/globals/site-settings"]')).toHaveCount(1)

      // Admin sidebar: Nâng cao contains Khối hiển thị (nâng cao), Nội dung trong khối (nâng cao),
      // Bộ phân loại, Video nền — and hides Nạp nội dung khởi tạo by default (SHOW_STARTER_CONTENT unset)
      const advancedGroup = page.getByTestId('nav-group-Nâng cao')
      await expect(advancedGroup).toBeVisible()
      await advancedGroup.locator('button.nav-group__toggle').click()

      await expect(advancedGroup.locator('#nav-slots')).toContainText('Khối hiển thị (nâng cao)')
      await expect(advancedGroup.locator('#nav-placement-items')).toContainText(
        'Nội dung trong khối (nâng cao)',
      )
      await expect(advancedGroup.locator('#nav-vocabularies')).toContainText('Bộ phân loại')
      await expect(advancedGroup.locator('#nav-background-videos')).toContainText('Video nền')
      await expect(page.getByTestId('nav-starter-content-link')).toHaveCount(0)

      // 2. SiteSettings: "Số liệu trang chủ" tab is hidden
      await page.goto('/admin/globals/site-settings')
      const visibleSettingsTabs = page.locator(
        '.tabs-field__tabs button.tabs-field__tab-button:not(.tabs-field__tab-button--hidden)',
      )
      await expect(visibleSettingsTabs).toHaveCount(6, { timeout: 20_000 })
      await expect(visibleSettingsTabs.filter({ hasText: 'Số liệu trang chủ' })).toHaveCount(0)

      // 3. Navigation: Admin sees "Chế độ nâng cao" link and can open /form
      await page.goto('/admin/globals/navigation')
      await expect(page.getByTestId('nav-advanced-mode-link')).toBeVisible({ timeout: 20_000 })
      await page.getByTestId('nav-advanced-mode-link').click()
      await expect(page).toHaveURL(/\/admin\/globals\/navigation\/form/)
      await expect(page.getByTestId('nav-advanced-back-banner')).toBeVisible()

      // 4. Homepage Editor (/admin/trang-chu): Trust Stats card directly after Đầu trang -> edit & verify on `/`
      await page.goto('/admin/trang-chu')
      const heroCard = page.getByTestId('home-block-card-home.hero')
      const trustCard = page.getByTestId('home-trust-stats-card')
      const showreelCard = page.getByTestId('home-block-card-home.showreel')

      await expect(heroCard).toBeVisible({ timeout: 20_000 })
      await expect(trustCard).toBeVisible()
      await expect(showreelCard).toBeVisible()

      const [heroBox, trustBox, showreelBox] = await Promise.all([
        heroCard.boundingBox(),
        trustCard.boundingBox(),
        showreelCard.boundingBox(),
      ])
      expect(heroBox).not.toBeNull()
      expect(trustBox).not.toBeNull()
      expect(showreelBox).not.toBeNull()
      expect(heroBox!.y).toBeLessThan(trustBox!.y)
      expect(trustBox!.y).toBeLessThan(showreelBox!.y)

      // Update first stat row (or add one if empty) and save
      const existingVal0 = page.getByTestId('trust-stat-value-0')
      if ((await existingVal0.count()) === 0) {
        await page.getByTestId('trust-stat-add-btn').click()
      }
      await page.getByTestId('trust-stat-value-0').fill('2.468+')
      await page.getByTestId('trust-stat-label-0').fill('Học viên thực chiến UX-14')

      await page.getByTestId('trust-stat-save-btn').click()
      await expect(page.getByTestId('trust-stats-feedback')).toContainText(
        'Đã lưu dải số liệu uy tín',
        { timeout: 20_000 },
      )

      // Verify updated Trust Stats immediately render on public homepage `/`
      const publicPage = await context.newPage()
      await publicPage.goto('/', { waitUntil: 'load' })
      const trustStrip = publicPage.getByTestId('trust-strip')
      await expect(trustStrip).toBeVisible()
      await expect(trustStrip).toContainText('2.468+')
      await expect(trustStrip).toContainText('Học viên thực chiến UX-14')
      await publicPage.close()
    } finally {
      await context.close()
    }
  })
})
