import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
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

test.describe('E5-12 — Admin statistics page (/admin/thong-ke), filters, CSV export & RBAC', () => {
  test('Admin opens /admin/thong-ke, switches time filters, exports UTF-8 BOM CSV without PII; Consultant & Editor have no nav link and are blocked from URL', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(90_000)

    const isMobile = testInfo.project.name === 'mobile'
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const digits = String(Date.now()).slice(-6)
    const prefix = isMobile ? '094' : '093'

    const admin = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'admin']),
    )
    const consultant = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'consultant']),
    )
    const editor = parseHelperJson<{ id: number; email: string; password: string }>(
      runHelper(['create-role', 'editor']),
    )

    let courseId: number | null = null
    const regIds: number[] = []
    const secretCustomerName = `Khách Ẩn Danh ${suffix}`
    const secretCustomerPhone = `${prefix}8${digits}`

    try {
      const adminLoginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLoginRes.ok()).toBe(true)
      const adminToken = ((await adminLoginRes.json()) as { token?: string }).token ?? ''
      const adminHeaders = { Authorization: `JWT ${adminToken}` }

      const courseRes = await request.post('/api/courses', {
        headers: adminHeaders,
        data: {
          title: `[E2E] Khóa Thống Kê ${suffix}`,
          slug: `e2e-stats-${suffix}`,
          summary: 'Khóa học kiểm thử trang thống kê E5-12.',
          acceptsWaitlist: true,
          _status: 'published',
        },
      })
      expect(courseRes.ok()).toBe(true)
      courseId = ((await courseRes.json()) as { doc: { id: number } }).doc.id

      // Seed 1 recent registration created today so KPIs & courses table have data in both 30d and 7d filters
      const reg = parseHelperJson<{ id: number; code: string }>(
        runHelper([
          'create-registration-with-status',
          encodeBase64Json({
            fullName: secretCustomerName,
            phone: secretCustomerPhone,
            courseId,
            status: 'CONTACTED',
            assignedToId: consultant.id,
          }),
        ]),
      )
      regIds.push(reg.id)

      // 1. Admin logs in -> sees sidebar link -> opens /admin/thong-ke
      const browserAdminLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserAdminLogin.ok()).toBe(true)

      await page.goto('/admin')
      await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 20_000 })

      const navLink = page.getByTestId('nav-stats-link')
      const visibleMenuBtn = page
        .getByRole('button', { name: /Mở Menu|Open Menu/i })
        .locator('visible=true')
        .first()
      if ((await visibleMenuBtn.count()) > 0) {
        await visibleMenuBtn.click()
      }
      await expect(navLink).toBeVisible({ timeout: 15_000 })
      await navLink.click()

      await expect(page).toHaveURL(/\/admin\/thong-ke/, { timeout: 20_000 })
      await expect(page.getByTestId('stats-page')).toBeVisible({ timeout: 20_000 })

      // Verify core blocks render with seeded course and ZERO customer PII
      await expect(page.getByTestId('stats-kpi-grid')).toBeVisible()
      await expect(page.getByTestId('stats-timeseries-card')).toBeVisible()
      await expect(page.getByTestId('stats-funnel-card')).toBeVisible()
      await expect(page.getByTestId('stats-revenue-card')).toBeVisible()
      await expect(page.getByTestId('stats-courses-card')).toContainText(
        `[E2E] Khóa Thống Kê ${suffix}`,
      )
      await expect(page.getByTestId('stats-sources-card')).toBeVisible()
      await expect(page.getByTestId('stats-consultants-card')).toBeVisible()

      const statsText = await page.getByTestId('stats-page').innerText()
      expect(statsText).not.toContain(secretCustomerName)
      expect(statsText).not.toContain(secretCustomerPhone)

      // Verify mobile layout has no horizontal overflow
      if (isMobile) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        )
        expect(overflow).toBeLessThanOrEqual(2)
      }

      // 2. Switch period filter to 7d and verify URL + summary update
      await page.getByTestId('stats-preset-7d').click()
      await expect(page).toHaveURL(/preset=7d/, { timeout: 15_000 })
      await expect(page.getByTestId('stats-period-summary')).toContainText('(7 ngày', {
        timeout: 15_000,
      })

      // 3. Export CSV for courses table and verify UTF-8 BOM + Vietnamese header + zero PII
      const downloadPromise = page.waitForEvent('download')
      await page.getByTestId('export-csv-courses').click()
      const download = await downloadPromise
      expect(download.suggestedFilename()).toMatch(/^thong-ke-khoa-hoc-.*\.csv$/)
      const downloadPath = await download.path()
      expect(downloadPath).toBeTruthy()
      const rawBytes = fs.readFileSync(downloadPath!)
      // UTF-8 BOM bytes: EF BB BF
      expect(rawBytes[0]).toBe(0xef)
      expect(rawBytes[1]).toBe(0xbb)
      expect(rawBytes[2]).toBe(0xbf)
      const csvText = rawBytes.toString('utf8')
      expect(csvText).toContain('Khóa học,Số phiếu,Đã thanh toán')
      expect(csvText).toContain(`[E2E] Khóa Thống Kê ${suffix}`)
      expect(csvText).not.toContain(secretCustomerName)
      expect(csvText).not.toContain(secretCustomerPhone)

      // 4. Consultant logs in -> no nav link, and direct /admin/thong-ke is blocked (server redirect)
      const consultantLogin = await page.request.post('/api/users/login', {
        data: { email: consultant.email, password: consultant.password },
      })
      expect(consultantLogin.ok()).toBe(true)

      await page.goto('/admin')
      await expect(page.getByTestId('crm-dashboard-alerts')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('nav-stats-link')).toHaveCount(0)

      await page.goto('/admin/thong-ke')
      await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('stats-page')).toHaveCount(0)

      // 5. Editor logs in -> no nav link, and direct /admin/thong-ke is blocked (server redirect)
      const editorLogin = await page.request.post('/api/users/login', {
        data: { email: editor.email, password: editor.password },
      })
      expect(editorLogin.ok()).toBe(true)

      await page.goto('/admin/thong-ke')
      await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('stats-page')).toHaveCount(0)
      await expect(page.getByTestId('nav-stats-link')).toHaveCount(0)
    } finally {
      for (const id of regIds) {
        runHelper(['delete-registration', String(id)])
      }
      if (courseId !== null) {
        runHelper(['delete-course', String(courseId)])
      }
      runHelper(['delete', String(editor.id)])
      runHelper(['delete', String(consultant.id)])
      runHelper(['delete', String(admin.id)])
    }
  })
})
