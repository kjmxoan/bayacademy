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

function parseUserJson(output: string): StaffAccount {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as StaffAccount
}

async function ensureAdminSidebarOpen(page: Page, isMobile: boolean): Promise<void> {
  const navAside = page.locator('aside.nav.nav--nav-hydrated')
  await expect(navAside).toHaveCount(1, { timeout: 20_000 })
  const isOpen = await navAside.evaluate((el) => el.classList.contains('nav--nav-open'))
  if (!isOpen) {
    const toggler = page
      .locator(
        isMobile
          ? 'button.app-header__mobile-nav-toggler'
          : 'button.nav-toggler:not(.app-header__mobile-nav-toggler)',
      )
      .first()
    await expect(toggler).toBeVisible({ timeout: 10_000 })
    await toggler.click()
    await expect(page.locator('aside.nav.nav--nav-open')).toHaveCount(1, { timeout: 10_000 })
  }
}

test.describe('UX-06 — Admin usability: 5 menu groups, upgraded dashboard, Vietnamese terminology, VND/VN date cells, and default light theme', () => {
  let admin: StaffAccount | null = null
  let consultant: StaffAccount | null = null

  test.beforeAll(() => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    consultant = parseUserJson(runHelper(['create-role', 'consultant']))
  })

  test.afterAll(() => {
    for (const staff of [admin, consultant]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Admin sees exact 5 menu & dashboard group order with Nâng cao collapsed, Today tasks + Quick actions + dismissible Getting Started, VND/VN date/badge cells, hidden API tab, and zero jargon', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(90_000)
    expect(admin).not.toBeNull()
    const isMobile = testInfo.project.name === 'mobile'

    // Start fresh context with dark OS preference to verify default light theme (Req #5)
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: testInfo.project.use.viewport,
      colorScheme: 'dark',
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin')

      // 1. Default theme is light even when prefers-color-scheme: dark
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light', {
        timeout: 15_000,
      })

      // 2. Dashboard top order: Việc cần làm hôm nay -> Bắt đầu sử dụng -> Alerts -> KPI -> Waitlist -> Entity groups
      const todaySection = page.getByTestId('dashboard-today-tasks')
      const quickActions = page.getByTestId('dashboard-quick-actions')
      const gettingStarted = page.getByTestId('dashboard-getting-started')
      const alertsSection = page.getByTestId('crm-dashboard-alerts')

      await expect(todaySection).toBeVisible({ timeout: 20_000 })
      await expect(quickActions).toBeVisible()
      await expect(gettingStarted).toBeVisible()
      await expect(alertsSection).toBeVisible()

      const [todayBox, alertsBox] = await Promise.all([
        todaySection.boundingBox(),
        alertsSection.boundingBox(),
      ])
      expect(todayBox).not.toBeNull()
      expect(alertsBox).not.toBeNull()
      expect(todayBox!.y).toBeLessThan(alertsBox!.y)

      // Quick action buttons visible for Admin
      await expect(page.getByTestId('quick-action-new_registrations')).toBeVisible()
      await expect(page.getByTestId('quick-action-create_course')).toBeVisible()
      await expect(page.getByTestId('quick-action-create_class')).toBeVisible()
      await expect(page.getByTestId('quick-action-create_post')).toBeVisible()
      await expect(page.getByTestId('quick-action-edit_contact')).toBeVisible()

      // Dismiss & restore "Bắt đầu sử dụng"
      await page.getByTestId('getting-started-dismiss-btn').click()
      await expect(page.getByTestId('dashboard-getting-started')).toHaveCount(0)
      await expect(page.getByTestId('dashboard-getting-started-collapsed')).toBeVisible()
      await page.getByTestId('getting-started-show-btn').click()
      await expect(page.getByTestId('dashboard-getting-started')).toBeVisible()

      // 3. Exact group order on Dashboard, with "Nâng cao" collapsed by default (ACC-01 adds "Học viên & Đăng ký")
      const expectedGroups = [
        'Tuyển sinh',
        'Học viên & Đăng ký',
        'Khóa học & Lớp',
        'Nội dung website',
        'Cài đặt',
        'Nâng cao',
      ]
      const dashboardGroupLabels = await page
        .locator('[data-dashboard-group]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-dashboard-group')))
      expect(dashboardGroupLabels).toEqual(expectedGroups)

      const advancedDashboardToggle = page.getByTestId('dashboard-group-toggle-Nâng cao')
      await expect(advancedDashboardToggle).toHaveAttribute('aria-expanded', 'false')
      await expect(page.getByTestId('dashboard-card-slots')).toHaveCount(0)

      // Collection card shows live record count + plain-Vietnamese description
      await expect(page.getByTestId('dashboard-card-courses')).toBeVisible()
      await expect(page.getByTestId('dashboard-card-count-courses')).toContainText(/\d+\s+khóa/)
      await expect(page.getByTestId('dashboard-card-courses')).toContainText('chương trình đào tạo')

      // 4. Exact 5 group order in Sidebar nav, with "Nâng cao" collapsed by default
      await ensureAdminSidebarOpen(page, isMobile)
      const navGroupLabels = await page
        .locator('[data-nav-group]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-nav-group')))
      expect(navGroupLabels).toEqual(expectedGroups)

      // Nâng cao nav items hidden while collapsed, revealed when clicked
      await expect(page.getByTestId('nav-system-status-link')).not.toBeVisible()
      await page.getByTestId('nav-group-Nâng cao').locator('button.nav-group__toggle').click()
      await expect(page.getByTestId('nav-system-status-link')).toBeVisible()

      // Zero jargon on Dashboard
      const dashboardText = await page.locator('body').innerText()
      expect(dashboardText).not.toContain('BR-PLC')
      expect(dashboardText).not.toContain('Placement Items')

      // 5. Courses list: VND formatting with thousand dots + ₫, dd/MM/yyyy HH:mm dates, no slug column, zero jargon
      await page.goto('/admin/collections/courses')
      const courseTable = page.locator('table').first()
      await expect(courseTable).toBeVisible({ timeout: 20_000 })

      const coursesHeaderText = await courseTable.locator('thead').innerText()
      expect(coursesHeaderText).not.toContain('Slug')
      expect(coursesHeaderText).not.toContain('Đường dẫn')

      const vndCells = page.getByTestId('vnd-cell')
      expect(await vndCells.count()).toBeGreaterThan(0)
      await expect(vndCells.first()).toContainText(/\d{1,3}(\.\d{3})+\s*₫/)

      const vnDateCells = page.getByTestId('vn-date-cell')
      expect(await vnDateCells.count()).toBeGreaterThan(0)
      await expect(vnDateCells.first()).toContainText(/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}$/)

      const coursesPageText = await page.locator('body').innerText()
      expect(coursesPageText).not.toContain('BR-PLC')
      expect(coursesPageText).not.toContain('Placement Items')

      // Open first course edit view -> API tab is hidden
      const firstCourseLink = courseTable
        .locator('tbody a[href^="/admin/collections/courses/"]')
        .first()
      await firstCourseLink.click()
      await expect(page).toHaveURL(/\/admin\/collections\/courses\/\d+/, { timeout: 15_000 })
      await expect(page.locator('.doc-tabs__tabs a', { hasText: /^API$/ })).toHaveCount(0)

      // 6. Slots list: "Khối hiển thị", no Key column, Vietnamese mode labels without English, Bật/Tắt badges, zero jargon
      await page.goto('/admin/collections/slots')
      const slotsTable = page.locator('table').first()
      await expect(slotsTable).toBeVisible({ timeout: 20_000 })
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Khối hiển thị')

      const slotsHeaderText = await slotsTable.locator('thead').innerText()
      expect(slotsHeaderText).not.toContain('Key')
      expect(slotsHeaderText).not.toContain('Mã vị trí')

      const boolBadges = page.getByTestId('boolean-badge-cell')
      expect(await boolBadges.count()).toBeGreaterThan(0)
      await expect(boolBadges.first()).toHaveText(/^(Bật|Tắt)$/)

      const slotsPageText = await page.locator('body').innerText()
      expect(slotsPageText).not.toContain('BR-PLC')
      expect(slotsPageText).not.toContain('Placement Items')
      expect(slotsPageText).not.toContain('(Mixed)')
      expect(slotsPageText).not.toContain('(Manual)')
      expect(slotsPageText).not.toContain('(Auto)')
      expect(slotsPageText).not.toContain('GĐ2')

      // 7. Placement items list: "Nội dung trong khối", zero jargon
      await page.goto('/admin/collections/placement-items')
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Nội dung trong khối', {
        timeout: 20_000,
      })
      const placementPageText = await page.locator('body').innerText()
      expect(placementPageText).not.toContain('BR-PLC')
      expect(placementPageText).not.toContain('Placement Items')
    } finally {
      await context.close()
    }
  })

  test('Consultant sees Tuyển sinh and readable groups, and does NOT see Nâng cao group', async ({
    browser,
  }, testInfo) => {
    test.setTimeout(60_000)
    expect(consultant).not.toBeNull()
    const isMobile = testInfo.project.name === 'mobile'

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: testInfo.project.use.viewport,
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: consultant!.email, password: consultant!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin')

      await expect(page.getByTestId('dashboard-today-tasks')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('dashboard-getting-started')).toHaveCount(0)

      // Dashboard shows Tuyển sinh, NEVER Nâng cao
      const dashboardGroupLabels = await page
        .locator('[data-dashboard-group]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-dashboard-group')))
      expect(dashboardGroupLabels).toContain('Tuyển sinh')
      expect(dashboardGroupLabels).not.toContain('Nâng cao')

      // Sidebar nav shows Tuyển sinh, NEVER Nâng cao
      await ensureAdminSidebarOpen(page, isMobile)
      const navGroupLabels = await page
        .locator('[data-nav-group]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-nav-group')))
      expect(navGroupLabels).toContain('Tuyển sinh')
      expect(navGroupLabels).not.toContain('Nâng cao')
    } finally {
      await context.close()
    }
  })
})
