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

test.describe('OPS-01 — Admin "Nạp nội dung khởi tạo" view, RBAC, and public homepage render', () => {
  test.describe.configure({ mode: 'serial' })

  let adminUser: { id: number; email: string; password: string }
  let consultantUser: { id: number; email: string; password: string }

  test.beforeAll(() => {
    adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    consultantUser = parseUserJson(runHelper(['create-role', 'consultant']))
  })

  test.afterAll(() => {
    try {
      // Ensure DB always ends with full seed (including demo CRM) for subsequent specs in the same Playwright shard
      runHelper(['restore-full-seed'])
    } finally {
      if (adminUser?.id) {
        runHelper(['delete-system-audit-logs-by-actor', String(adminUser.id)])
        runHelper(['delete', String(adminUser.id)])
      }
      if (consultantUser?.id) {
        runHelper(['delete', String(consultantUser.id)])
      }
    }
  })

  test('blocks guest (401) and consultant (403) on both API and page, and hides buttons when DB already has content', async ({
    page,
    request,
  }) => {
    // 1. Guest API -> 401
    const guestRes = await request.post('/api/admin/starter-content', {
      data: { dryRun: true },
    })
    expect(guestRes.status()).toBe(401)

    // 2. Consultant API -> 403
    const loginRes = await request.post('/api/users/login', {
      data: { email: consultantUser.email, password: consultantUser.password },
    })
    expect(loginRes.status()).toBe(200)
    const token = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(token).toBeTruthy()

    const consultantApiRes = await request.post('/api/admin/starter-content', {
      headers: { Authorization: `JWT ${token}` },
      data: { dryRun: true },
    })
    expect(consultantApiRes.status()).toBe(403)

    // 3. Consultant UI -> nav link hidden & explicit 403 view
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(consultantUser.email)
    await page.locator('input[name="password"]').fill(consultantUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    await expect(page.getByTestId('nav-starter-content-link')).toHaveCount(0)
    await page.goto('/admin/noi-dung-khoi-tao')
    await expect(page.getByTestId('starter-content-forbidden')).toBeVisible()
    await expect(page.getByTestId('starter-content-forbidden')).toContainText('403')
    await expect(page.getByTestId('starter-content-page')).toHaveCount(0)

    // 4. Switch to Admin -> when DB already has content, buttons are hidden and notice is visible
    await page.context().clearCookies()
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(adminUser.email)
    await page.locator('input[name="password"]').fill(adminUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    const viewport = page.viewportSize()
    if (viewport && viewport.width >= 1024) {
      // UX-06: Nạp nội dung khởi tạo is inside the default-collapsed "Nâng cao" nav group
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
      // UX-14: Nạp nội dung khởi tạo is hidden from menu by default unless SHOW_STARTER_CONTENT=true
      if (process.env.SHOW_STARTER_CONTENT === 'true') {
        await expect(page.getByTestId('nav-starter-content-link')).toBeVisible()
      } else {
        await expect(page.getByTestId('nav-starter-content-link')).toHaveCount(0)
      }
    }

    await page.goto('/admin/noi-dung-khoi-tao')
    await expect(page.getByTestId('starter-content-page')).toBeVisible()
    await expect(page.getByTestId('starter-content-already-populated')).toBeVisible()
    await expect(page.getByTestId('starter-content-already-populated')).toContainText(
      'Đã có nội dung, không thể nạp lại',
    )
    await expect(page.getByTestId('starter-content-open-confirm-btn')).toHaveCount(0)
  })

  test('admin previews and loads starter content into an empty DB, then public homepage renders seeded courses', async ({
    page,
  }) => {
    try {
      // Clear CMS content tables while keeping our test admin user intact
      runHelper(['clear-starter-content'])

      await page.goto('/admin/login')
      await page.locator('input[name="email"]').fill(adminUser.email)
      await page.locator('input[name="password"]').fill(adminUser.password)
      await page.locator('button[type="submit"]').click()
      await expect(page).toHaveURL(/\/admin\/?$/)

      await page.goto('/admin/noi-dung-khoi-tao')
      await expect(page.getByTestId('starter-content-page')).toBeVisible()
      await expect(page.getByTestId('starter-content-actions')).toBeVisible()

      // Step 1: Preview (dryRun)
      const previewPromise = page.waitForResponse(
        (res) =>
          res.url().includes('/api/admin/starter-content') && res.request().method() === 'POST',
      )
      await page.getByTestId('starter-content-preview-btn').click()
      const previewRes = await previewPromise
      expect(previewRes.status()).toBe(200)
      await expect(page.getByTestId('starter-content-preview-table')).toBeVisible()

      // Step 2: Open confirmation box & confirm seed
      await page.getByTestId('starter-content-open-confirm-btn').click()
      await expect(page.getByTestId('starter-content-confirm-box')).toBeVisible()

      const seedPromise = page.waitForResponse(
        (res) =>
          res.url().includes('/api/admin/starter-content') && res.request().method() === 'POST',
      )
      await page.getByTestId('starter-content-confirm-btn').click()
      const seedRes = await seedPromise
      expect(seedRes.status()).toBe(200)

      // Step 3: Verify result summary & links to Courses, Homepage, Site Settings
      await expect(page.getByTestId('starter-content-success')).toBeVisible()
      await expect(page.getByTestId('starter-link-courses')).toHaveAttribute(
        'href',
        '/admin/collections/courses',
      )
      await expect(page.getByTestId('starter-link-home')).toHaveAttribute('href', '/')
      await expect(page.getByTestId('starter-link-settings')).toHaveAttribute(
        'href',
        '/admin/globals/site-settings',
      )

      // Reloading /admin/noi-dung-khoi-tao now blocks re-running
      await page.reload()
      await expect(page.getByTestId('starter-content-already-populated')).toBeVisible()
      await expect(page.getByTestId('starter-content-already-populated')).toContainText(
        'Đã có nội dung, không thể nạp lại',
      )

      // Step 4: Public homepage renders seeded courses cleanly (scope inside <main> so mobile doesn't match hidden desktop nav)
      await page.goto('/')
      await expect(page.locator('main')).toContainText(/Chứng chỉ|Flycam|FPV|Dù lượn/i)
      await expect(
        page.locator('main a[href^="/courses/"]:not([href="/courses/"])').first(),
      ).toBeVisible()
    } finally {
      // Immediately restore full sample seed (incl. demo CRM registrations) regardless of test outcome
      runHelper(['restore-full-seed'])
    }
  })
})
