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

test.describe('E8-03 — Admin "Tích hợp & Tình trạng hệ thống" view & RBAC', () => {
  let adminUser: { id: number; email: string; password: string }
  let consultantUser: { id: number; email: string; password: string }
  let editorUser: { id: number; email: string; password: string }

  test.beforeAll(() => {
    adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    consultantUser = parseUserJson(runHelper(['create-role', 'consultant']))
    editorUser = parseUserJson(runHelper(['create-role', 'editor']))
  })

  test.afterAll(() => {
    for (const user of [adminUser, consultantUser, editorUser]) {
      if (user?.id) {
        runHelper(['delete', String(user.id)])
      }
    }
  })

  test('blocks guests (401) and non-admin roles (editor & consultant -> 403) on both APIs and page', async ({
    page,
    request,
  }) => {
    // 1. Unauthenticated requests -> 401
    const unauthStatus = await request.get('/api/admin/system-status')
    expect(unauthStatus.status()).toBe(401)
    const unauthTg = await request.post('/api/admin/system-status/telegram-test')
    expect(unauthTg.status()).toBe(401)

    // 2. Editor & Consultant tokens -> 403 on both APIs
    for (const staff of [editorUser, consultantUser]) {
      const loginRes = await request.post('/api/users/login', {
        data: { email: staff.email, password: staff.password },
      })
      expect(loginRes.status()).toBe(200)
      const token = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(token).toBeTruthy()

      const statusRes = await request.get('/api/admin/system-status', {
        headers: { Authorization: `JWT ${token}` },
      })
      expect(statusRes.status()).toBe(403)

      const tgRes = await request.post('/api/admin/system-status/telegram-test', {
        headers: { Authorization: `JWT ${token}` },
      })
      expect(tgRes.status()).toBe(403)
    }

    // 3. Consultant logs into Admin UI -> sees no system status nav/dashboard links & gets explicit 403 page
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(consultantUser.email)
    await page.locator('input[name="password"]').fill(consultantUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    await expect(page.getByTestId('nav-system-status-link')).toHaveCount(0)
    await expect(page.getByTestId('dashboard-system-status-link')).toHaveCount(0)

    await page.goto('/admin/tinh-trang-he-thong')
    await expect(page.getByTestId('system-status-forbidden')).toBeVisible()
    await expect(page.getByTestId('system-status-forbidden')).toContainText('403')
    await expect(page.getByTestId('system-status-forbidden')).toContainText(
      'Không có quyền truy cập',
    )
    await expect(page.getByTestId('system-status-page')).toHaveCount(0)
  })

  test('admin views 4 overview cards, 4 integration groups, graceful "Chưa có dữ liệu" when state files absent, and refreshes cleanly', async ({
    page,
  }) => {
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(adminUser.email)
    await page.locator('input[name="password"]').fill(adminUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    // Dashboard shortcut is visible for Admin on both desktop and mobile
    const dashboardLink = page.getByTestId('dashboard-system-status-link')
    await expect(dashboardLink).toBeVisible()

    // On desktop, sidebar link is inside the default-collapsed "Nâng cao" nav group (UX-06)
    const viewport = page.viewportSize()
    if (viewport && viewport.width >= 1024) {
      const navAside = page.locator('aside.nav.nav--nav-hydrated')
      await expect(navAside).toHaveCount(1, { timeout: 15_000 })
      const isNavOpen = await navAside.evaluate((el) => el.classList.contains('nav--nav-open'))
      if (!isNavOpen) {
        await page
          .locator('button.nav-toggler:not(.app-header__mobile-nav-toggler)')
          .first()
          .click()
        await expect(page.locator('aside.nav.nav--nav-open')).toHaveCount(1, { timeout: 10_000 })
      }
      const advancedGroup = page.getByTestId('nav-group-Nâng cao')
      await expect(advancedGroup).toBeVisible()
      await advancedGroup.locator('button.nav-group__toggle').click()
      await expect(page.getByTestId('nav-system-status-link')).toBeVisible()
    }

    await dashboardLink.click()
    await expect(page).toHaveURL(/\/admin\/tinh-trang-he-thong\/?$/)
    await expect(page.getByTestId('system-status-page')).toBeVisible()

    // 4 overview cards
    await expect(page.getByTestId('overview-card-website')).toBeVisible()
    await expect(page.getByTestId('overview-card-database')).toBeVisible()
    await expect(page.getByTestId('overview-card-backup')).toBeVisible()
    await expect(page.getByTestId('overview-card-server')).toBeVisible()

    // In dev/CI without /srv/bay/state/*.json, backup & server cards degrade gracefully
    await expect(page.getByTestId('overview-card-backup')).toContainText('Chưa có dữ liệu')
    await expect(page.getByTestId('overview-card-server')).toContainText('Chưa có dữ liệu')

    // E8-04: Launch Readiness section visible to Admin with all 6 checks and zero PII
    const launchSection = page.getByTestId('launch-readiness-section')
    await expect(launchSection).toBeVisible()
    await expect(launchSection).toContainText('Sẵn sàng ra mắt')
    await expect(page.getByTestId('launch-check-site_env')).toBeVisible()
    await expect(page.getByTestId('launch-check-sample_data')).toBeVisible()
    await expect(page.getByTestId('launch-check-admin_accounts')).toBeVisible()
    await expect(page.getByTestId('launch-check-site_settings_ready')).toBeVisible()
    await expect(page.getByTestId('launch-check-legal_pages')).toBeVisible()
    await expect(page.getByTestId('launch-check-og_and_favicon')).toBeVisible()
    const launchText = await launchSection.innerText()
    expect(launchText).not.toContain('0901000001')
    expect(launchText).not.toContain('mau.an@bayacademy.test')

    // 4 integration groups & key cards
    await expect(page.getByTestId('integration-group-internal_notifications')).toBeVisible()
    await expect(page.getByTestId('integration-group-payment_and_contact')).toBeVisible()
    await expect(page.getByTestId('integration-group-server_and_backup')).toBeVisible()
    await expect(page.getByTestId('integration-group-recommended_connections')).toBeVisible()

    await expect(page.getByTestId('integration-card-telegram')).toBeVisible()
    await expect(page.getByTestId('integration-card-vietqr_bank')).toBeVisible()
    await expect(page.getByTestId('integration-card-site_contact')).toBeVisible()
    await expect(page.getByTestId('integration-card-backup_r2')).toBeVisible()
    await expect(page.getByTestId('integration-card-healthwatch')).toBeVisible()
    await expect(page.getByTestId('integration-card-gsc')).toContainText('Chưa kết nối')
    await expect(page.getByTestId('integration-card-ga4')).toContainText('Chưa kết nối')
    await expect(page.getByTestId('integration-card-zalo_oa')).toContainText('Chưa kết nối')

    // Refresh button calls GET /api/admin/system-status and succeeds with 200
    const refreshPromise = page.waitForResponse(
      (res) => res.url().includes('/api/admin/system-status') && res.request().method() === 'GET',
    )
    await page.getByTestId('system-status-refresh-btn').click()
    const refreshRes = await refreshPromise
    expect(refreshRes.status()).toBe(200)

    // Responsive check: zero horizontal overflow even at 375px
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1)
  })
})
