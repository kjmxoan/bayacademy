import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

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

test.describe('UX-02 — Admin Dashboard KPI cards, block ordering, stats deltas, classes occupancy & RBAC', () => {
  let admin: StaffAccount | null = null
  let editor: StaffAccount | null = null

  test.beforeAll(() => {
    admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    editor = parseHelperJson<StaffAccount>(runHelper(['create-role', 'editor']))
  })

  test.afterAll(() => {
    if (editor) {
      runHelper(['delete', String(editor.id)])
      editor = null
    }
    if (admin) {
      runHelper(['delete', String(admin.id)])
      admin = null
    }
  })

  test('Admin sees Alerts -> 4 KPI cards -> Waitlist groups in order, clicks Revenue KPI into /admin/thong-ke with deltas, and sees occupancy bars in Classes list; Editor sees none', async ({
    page,
  }, testInfo) => {
    test.setTimeout(60_000)
    expect(admin).not.toBeNull()
    expect(editor).not.toBeNull()
    const isMobile = testInfo.project.name === 'mobile'

    // 1. Login as Admin & open Dashboard
    const adminLogin = await page.request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    expect(adminLogin.ok()).toBe(true)

    await page.goto('/admin')

    const alertsSection = page.getByTestId('crm-dashboard-alerts')
    const kpiSection = page.getByTestId('dashboard-kpi-cards')
    const waitlistSection = page.getByTestId('dashboard-waitlist-groups')

    await expect(alertsSection).toBeVisible({ timeout: 20_000 })
    await expect(kpiSection).toBeVisible()
    await expect(waitlistSection).toBeVisible()

    // Priority order: Alerts -> KPI -> Waitlist
    const [alertsBox, kpiBox, waitlistBox] = await Promise.all([
      alertsSection.boundingBox(),
      kpiSection.boundingBox(),
      waitlistSection.boundingBox(),
    ])
    expect(alertsBox).not.toBeNull()
    expect(kpiBox).not.toBeNull()
    expect(waitlistBox).not.toBeNull()
    expect(alertsBox!.y).toBeLessThan(kpiBox!.y)
    expect(kpiBox!.y).toBeLessThan(waitlistBox!.y)

    // All 4 KPI cards visible with % delta indicators
    await expect(page.getByTestId('dashboard-kpi-new')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-paid')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-revenue')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-waitlist')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-delta-new')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-delta-paid')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-delta-revenue')).toBeVisible()
    await expect(page.getByTestId('dashboard-kpi-delta-waitlist')).toBeVisible()

    if (isMobile) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow).toBeLessThanOrEqual(2)
    }

    // Click Revenue KPI card -> navigates directly to /admin/thong-ke with 4 summary deltas
    await page.getByTestId('dashboard-kpi-revenue').click()
    await expect(page).toHaveURL(/\/admin\/thong-ke/, { timeout: 15_000 })
    await expect(page.getByTestId('stats-page')).toBeVisible({ timeout: 15_000 })
    await expect(page.getByTestId('stats-kpi-delta-new')).toBeVisible()
    await expect(page.getByTestId('stats-kpi-delta-paid')).toBeVisible()
    await expect(page.getByTestId('stats-kpi-delta-rate')).toBeVisible()
    await expect(page.getByTestId('stats-kpi-delta-revenue')).toBeVisible()

    // 2. Classes admin list shows upcoming first and occupancy progress bar column
    await page.goto('/admin/collections/classes')
    await expect(page.getByTestId('admin-classes-list')).toBeVisible({ timeout: 20_000 })
    const occupancyBars = page.getByTestId('class-occupancy-bar')
    expect(await occupancyBars.count()).toBeGreaterThan(0)
    await expect(occupancyBars.first()).toContainText(/\d+\s*\/\s*\d+/)

    // 3. Editor sees NONE of the CRM Dashboard blocks
    const editorLogin = await page.request.post('/api/users/login', {
      data: { email: editor!.email, password: editor!.password },
    })
    expect(editorLogin.ok()).toBe(true)

    await page.goto('/admin')
    await expect(page.getByRole('heading', { name: 'Nội dung', level: 2 })).toBeVisible({
      timeout: 15_000,
    })
    await expect(page.getByTestId('crm-dashboard-alerts')).toHaveCount(0)
    await expect(page.getByTestId('dashboard-kpi-cards')).toHaveCount(0)
    await expect(page.getByTestId('dashboard-waitlist-groups')).toHaveCount(0)
  })
})
