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

    // UX-10 layout order: 30-day KPI overview -> Alerts -> Waitlist
    const [alertsBox, kpiBox, waitlistBox] = await Promise.all([
      alertsSection.boundingBox(),
      kpiSection.boundingBox(),
      waitlistSection.boundingBox(),
    ])
    expect(alertsBox).not.toBeNull()
    expect(kpiBox).not.toBeNull()
    expect(waitlistBox).not.toBeNull()
    expect(kpiBox!.y).toBeLessThan(alertsBox!.y)
    expect(alertsBox!.y).toBeLessThan(waitlistBox!.y)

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

  test('Classes list paginates at 25/page (navigates to page 2), searches/filters at DB level, and toggles Payload native full table view without creating published courses', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)
    expect(admin).not.toBeNull()

    const suffix = `pg-${testInfo.project.name}-${Date.now()}`
    const createdDraftClassIds: number[] = []

    const loginRes = await request.post('/api/users/login', {
      data: { email: admin!.email, password: admin!.password },
    })
    expect(loginRes.ok()).toBe(true)
    const token = ((await loginRes.json()) as { token?: string }).token ?? ''
    const authHeaders = { Authorization: `JWT ${token}` }

    try {
      // Reuse seeded course & location — NEVER create a new published course
      const [coursesRes, locationsRes] = await Promise.all([
        request.get('/api/courses?limit=1', { headers: authHeaders }),
        request.get('/api/locations?limit=1', { headers: authHeaders }),
      ])
      expect(coursesRes.ok()).toBe(true)
      expect(locationsRes.ok()).toBe(true)
      const courseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      const locationId = ((await locationsRes.json()) as { docs: Array<{ id: number }> }).docs[0]
        ?.id
      expect(courseId).toBeTruthy()
      expect(locationId).toBeTruthy()

      // Create 26 temporary DRAFT classes so search by suffix spans 2 pages (25 + 1)
      for (let i = 1; i <= 26; i += 1) {
        const month = i <= 15 ? '03' : '04'
        const day = String(((i - 1) % 15) + 10).padStart(2, '0')
        const createRes = await request.post('/api/classes?draft=true', {
          headers: authHeaders,
          data: {
            name: `[Draft] Lop ${suffix} #${String(i).padStart(2, '0')}`,
            course: courseId,
            location: locationId,
            startDate: `2029-${month}-${day}T01:00:00.000Z`,
            capacity: 10,
            priceVnd: 5_000_000,
            publishStatus: 'draft',
            _status: 'draft',
          },
        })
        expect(createRes.ok()).toBe(true)
        const docId = ((await createRes.json()) as { doc: { id: number } }).doc.id
        createdDraftClassIds.push(docId)
      }

      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(browserLogin.ok()).toBe(true)

      // 1. Open /admin/collections/classes -> 25 rows on Page 1, navigate to Page 2
      await page.goto('/admin/collections/classes')
      await expect(page.getByTestId('admin-classes-list')).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('[data-testid^="admin-class-row-"]')).toHaveCount(25)
      await expect(page.getByTestId('classes-pagination-summary')).toContainText('Trang 1 / ')

      await page.getByTestId('classes-page-next').click()
      await expect(page).toHaveURL(/page=2/, { timeout: 15_000 })
      await expect(page.getByTestId('classes-pagination-summary')).toContainText('Trang 2 / ')
      expect(await page.locator('[data-testid^="admin-class-row-"]').count()).toBeGreaterThan(0)

      // 2. Search by unique suffix + course filter -> exactly 26 docs (25 on page 1, 1 on page 2)
      await page.getByTestId('classes-search-input').fill(suffix)
      await page.getByTestId('classes-filter-course').selectOption(String(courseId))
      await page.getByTestId('classes-filter-submit').click()
      await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(suffix)}`), {
        timeout: 15_000,
      })
      await expect(page.getByTestId('admin-classes-total')).toHaveText('26 lớp')
      await expect(page.locator('[data-testid^="admin-class-row-"]')).toHaveCount(25)

      await page.getByTestId('classes-page-next').click()
      await expect(page).toHaveURL(/page=2/, { timeout: 15_000 })
      await expect(page.locator('[data-testid^="admin-class-row-"]')).toHaveCount(1)

      // 3. Toggle "Xem dạng bảng đầy đủ" -> native Payload list view with return link
      await page.getByTestId('classes-full-table-link').click()
      await expect(page).toHaveURL(/view=full/, { timeout: 15_000 })
      await expect(page.getByTestId('classes-full-table-banner')).toBeVisible({ timeout: 15_000 })
      await expect(page.locator('.collection-list')).toBeVisible({ timeout: 15_000 })

      await page.getByTestId('classes-progress-view-link').click()
      await expect(page.getByTestId('admin-classes-list')).toBeVisible({ timeout: 15_000 })
    } finally {
      for (const id of createdDraftClassIds) {
        await request.delete(`/api/classes/${id}`, { headers: authHeaders }).catch(() => {})
      }
    }
  })
})
