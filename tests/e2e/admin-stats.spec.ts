import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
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

interface StatsFixture {
  admin: StaffAccount
  consultant: StaffAccount
  editor: StaffAccount
  courseId: number
  courseTitle: string
  registrationId: number
  registrationCode: string
  secretCustomerName: string
  secretCustomerPhone: string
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

async function loginAs(page: Page, account: StaffAccount): Promise<void> {
  const res = await page.request.post('/api/users/login', {
    data: { email: account.email, password: account.password },
  })
  expect(res.ok()).toBe(true)
}

/**
 * Payload's `<NavWrapper>` sets `inert` on `<aside class="nav">` whenever the sidebar is collapsed
 * (`!navOpen`, default on both 375px mobile and 1280px desktop). Wait for `nav--nav-hydrated`,
 * click the viewport-specific toggler if closed, and wait for `nav--nav-open` so links are non-inert.
 */
async function ensureAdminSidebarOpen(page: Page, isMobile: boolean): Promise<void> {
  const navAside = page.locator('aside.nav')
  await expect(page.locator('aside.nav.nav--nav-hydrated')).toHaveCount(1, { timeout: 15_000 })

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

test.describe('E5-12 — Admin statistics page (/admin/thong-ke), filters, CSV export & RBAC', () => {
  test.describe.configure({ mode: 'serial' })

  let fixture: StatsFixture | null = null

  test.beforeAll(({}, workerInfo) => {
    const isMobile = workerInfo.project.name === 'mobile'
    const suffix = `${workerInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const random7 = String(Math.floor(1_000_000 + Math.random() * 9_000_000))
    const prefix = isMobile ? '094' : '093'

    fixture = parseHelperJson<StatsFixture>(
      runHelper([
        'setup-stats-fixture',
        encodeBase64Json({
          suffix,
          secretCustomerName: `Khách Ẩn Danh ${suffix}`,
          secretCustomerPhone: `${prefix}${random7}`,
        }),
      ]),
    )
  })

  test.afterAll(() => {
    if (!fixture) {
      return
    }
    runHelper([
      'teardown-stats-fixture',
      encodeBase64Json({
        registrationId: fixture.registrationId,
        userIds: [fixture.editor.id, fixture.consultant.id, fixture.admin.id],
      }),
    ])
    fixture = null
  })

  test('Admin opens /admin/thong-ke from sidebar nav, switches time filter, and sees aggregated metrics without PII', async ({
    page,
  }, testInfo) => {
    expect(fixture).not.toBeNull()
    const current = fixture!
    const isMobile = testInfo.project.name === 'mobile'

    await loginAs(page, current.admin)
    await page.goto('/admin')
    await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 15_000 })

    await ensureAdminSidebarOpen(page, isMobile)
    const navLink = page.getByTestId('nav-stats-link')
    await expect(navLink).toBeVisible({ timeout: 10_000 })
    await navLink.click()

    await expect(page).toHaveURL(/\/admin\/thong-ke/, { timeout: 15_000 })
    await expect(page.getByTestId('stats-page')).toBeVisible({ timeout: 15_000 })

    // Verify all core analytics blocks render with the reused seeded course and zero customer PII
    await expect(page.getByTestId('stats-kpi-grid')).toBeVisible()
    await expect(page.getByTestId('stats-timeseries-card')).toBeVisible()
    await expect(page.getByTestId('stats-funnel-card')).toBeVisible()
    await expect(page.getByTestId('stats-revenue-card')).toBeVisible()
    await expect(page.getByTestId('stats-courses-card')).toContainText(current.courseTitle)
    await expect(page.getByTestId('stats-sources-card')).toBeVisible()
    await expect(page.getByTestId('stats-consultants-card')).toBeVisible()

    const statsText = await page.getByTestId('stats-page').innerText()
    expect(statsText).not.toContain(current.secretCustomerName)
    expect(statsText).not.toContain(current.secretCustomerPhone)

    if (isMobile) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(2)
    }

    // Switch time filter to 7d and confirm URL + summary update
    await page.getByTestId('stats-preset-7d').click()
    await expect(page).toHaveURL(/preset=7d/, { timeout: 10_000 })
    await expect(page.getByTestId('stats-period-summary')).toContainText('(7 ngày', {
      timeout: 10_000,
    })
  })

  test('Admin exports CSV with UTF-8 BOM, Vietnamese headers, and zero PII', async ({ page }) => {
    expect(fixture).not.toBeNull()
    const current = fixture!

    await loginAs(page, current.admin)
    await page.goto('/admin/thong-ke')
    await expect(page.getByTestId('stats-page')).toBeVisible({ timeout: 15_000 })

    const downloadPromise = page.waitForEvent('download')
    await page.getByTestId('export-csv-courses').click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(/^thong-ke-khoa-hoc-.*\.csv$/)
    const downloadPath = await download.path()
    expect(downloadPath).toBeTruthy()

    const rawBytes = fs.readFileSync(downloadPath!)
    // UTF-8 BOM: EF BB BF
    expect(rawBytes[0]).toBe(0xef)
    expect(rawBytes[1]).toBe(0xbb)
    expect(rawBytes[2]).toBe(0xbf)

    const csvText = rawBytes.toString('utf8')
    expect(csvText).toContain('Khóa học,Số phiếu,Đã thanh toán')
    expect(csvText).toContain(current.courseTitle)
    expect(csvText).not.toContain(current.secretCustomerName)
    expect(csvText).not.toContain(current.secretCustomerPhone)
  })

  test('Consultant does not see stats nav link and is blocked from /admin/thong-ke', async ({
    page,
  }) => {
    expect(fixture).not.toBeNull()
    const current = fixture!

    await loginAs(page, current.consultant)
    await page.goto('/admin')
    await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('nav-stats-link')).toHaveCount(0)

    await page.goto('/admin/thong-ke')
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 })
    await expect(page.getByTestId('stats-page')).toHaveCount(0)
  })

  test('Editor is blocked from /admin/thong-ke and does not see stats nav link', async ({
    page,
  }) => {
    expect(fixture).not.toBeNull()
    const current = fixture!

    await loginAs(page, current.editor)
    await page.goto('/admin/thong-ke')
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 })
    await expect(page.getByTestId('stats-page')).toHaveCount(0)
    await expect(page.getByTestId('nav-stats-link')).toHaveCount(0)
  })
})
