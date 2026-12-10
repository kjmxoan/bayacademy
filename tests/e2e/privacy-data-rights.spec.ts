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

test.describe('E7-03 — Privacy Policy page & Admin Personal Data Rights tool (BR-PRV-01, BR-PRV-02)', () => {
  let adminUser: { id: number; email: string; password: string }
  let consultantUser: { id: number; email: string; password: string }

  test.beforeAll(() => {
    adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    consultantUser = parseUserJson(runHelper(['create-role', 'consultant']))
  })

  test.afterAll(() => {
    if (adminUser?.id) {
      runHelper(['delete-privacy-audit-logs-by-actor', String(adminUser.id)])
      runHelper(['delete', String(adminUser.id)])
    }
    if (consultantUser?.id) {
      runHelper(['delete', String(consultantUser.id)])
    }
  })

  test('footer links to Privacy Policy (/p/chinh-sach-bao-mat/) in sitemap, admin looks up seeded phone & exports JSON/CSV via POST, and consultant gets 403', async ({
    page,
    request,
  }) => {
    // 1. Homepage footer contains link to Privacy Policy -> opens /p/chinh-sach-bao-mat/
    await page.goto('/')
    const footerPrivacyLink = page.locator('footer a[href="/p/chinh-sach-bao-mat/"]').first()
    await expect(footerPrivacyLink).toBeVisible()
    await footerPrivacyLink.click()

    await expect(page).toHaveURL(/\/p\/chinh-sach-bao-mat\/$/)
    const bodyText = await page.getByTestId('static-page-body').innerText()
    expect(bodyText).toContain('[Bản mẫu – cần luật sư rà soát trước khi ra mắt]')
    expect(bodyText).toContain('Nghị định 13/2023/NĐ-CP')
    expect(bodyText).toContain('Telegram')
    await expect(page.getByTestId('static-page-updated-at')).toBeVisible()
    await expect(page.getByTestId('static-page-contact')).toBeVisible()

    // Sitemap includes /p/chinh-sach-bao-mat/
    const sitemapRes = await request.get('/sitemap.xml')
    expect(sitemapRes.status()).toBe(200)
    expect(await sitemapRes.text()).toContain('/p/chinh-sach-bao-mat/')

    // 2. Consultant is strictly blocked with HTTP 403 on export API & audit logs API
    const consultantLogin = await request.post('/api/users/login', {
      data: { email: consultantUser.email, password: consultantUser.password },
    })
    expect(consultantLogin.status()).toBe(200)
    const consultantToken = ((await consultantLogin.json()) as { token?: string }).token ?? ''

    const forbiddenExportRes = await request.post('/api/admin/privacy-requests/export', {
      headers: { Authorization: `JWT ${consultantToken}` },
      data: { phone: '0901000001', format: 'json' },
    })
    expect(forbiddenExportRes.status()).toBe(403)

    const forbiddenAuditRes = await request.get('/api/privacy-audit-logs', {
      headers: { Authorization: `JWT ${consultantToken}` },
    })
    expect(forbiddenAuditRes.status()).toBe(403)

    // 3. Admin logs in via API cookie session -> visits /admin/du-lieu-ca-nhan -> looks up seeded phone -> exports JSON & CSV
    await page.goto('/admin/login')
    await page.locator('input[name="email"]').fill(adminUser.email)
    await page.locator('input[name="password"]').fill(adminUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    await page.goto('/admin/du-lieu-ca-nhan')
    await expect(page.getByTestId('privacy-requests-page')).toBeVisible()

    // Lookup seeded phone 0901000001 (read-only: do NOT mutate seed data!)
    await page.getByTestId('privacy-phone-input').fill('+84 901 000 001')
    await page.getByTestId('privacy-lookup-submit').click()

    await expect(page.getByTestId('privacy-lookup-summary')).toBeVisible()
    await expect(page.getByTestId('privacy-summary-masked-phone')).toHaveText('09xx xxx 001')
    // Phone must NEVER appear in the browser URL
    expect(page.url()).not.toContain('0901000001')
    expect(page.url()).not.toContain('901000001')

    const regCountText = await page.getByTestId('privacy-count-registrations').innerText()
    expect(regCountText).toMatch(/[1-9]/)

    // Trigger JSON download via POST & verify valid downloaded JSON file
    const jsonDownloadPromise = page.waitForEvent('download')
    await page.getByTestId('privacy-export-json').click()
    const jsonDownload = await jsonDownloadPromise
    expect(jsonDownload.suggestedFilename()).toMatch(/du-lieu-ca-nhan-09xx-xxx-001-\d{8}\.json/)
    const jsonPath = await jsonDownload.path()
    expect(jsonPath).toBeTruthy()
    const exportedJson = JSON.parse(fs.readFileSync(jsonPath!, 'utf8')) as {
      phone: string
      registrations: Array<{ code: string }>
    }
    expect(exportedJson.phone).toBe('0901000001')
    expect(exportedJson.registrations.length).toBeGreaterThanOrEqual(1)

    // Trigger CSV download via POST & verify UTF-8 BOM
    const csvDownloadPromise = page.waitForEvent('download')
    await page.getByTestId('privacy-export-csv').click()
    const csvDownload = await csvDownloadPromise
    expect(csvDownload.suggestedFilename()).toMatch(/du-lieu-ca-nhan-09xx-xxx-001-\d{8}\.csv/)
    const csvPath = await csvDownload.path()
    expect(csvPath).toBeTruthy()
    const exportedCsv = fs.readFileSync(csvPath!, 'utf8')
    expect(exportedCsv.startsWith('\uFEFF')).toBe(true)
    expect(exportedCsv).toContain('0901000001')

    // Audit log table displays masked phone only (never raw 0901000001)
    await expect(page.getByTestId('privacy-audit-table')).toBeVisible()
    const auditText = await page.getByTestId('privacy-audit-table').innerText()
    expect(auditText).toContain('09xx xxx 001')
    expect(auditText).not.toContain('0901000001')
  })
})
