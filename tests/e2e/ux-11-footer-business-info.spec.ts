import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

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

test.describe('UX-11 — Footer business registration info, Google Maps embed & CSP frame-src', () => {
  let admin: StaffAccount | null = null
  let adminToken = ''

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: {
            company: {
              companyName: '',
              tagline: '',
              businessRegNumber: '',
              firstIssuedDate: null,
              lastAmendedDate: null,
              amendmentCount: null,
              issuingAuthority: '',
            },
            map: {
              mapEmbedUrl: '',
              mapTitle: 'Vị trí',
            },
          },
        })
        .catch(() => {})
    }
    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('validates mapEmbedUrl on server, saves company + map in Admin, and renders cleanly on 1440px & 375px with CSP frame-src', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Explicit 1440px and 375px checks run once')
    test.setTimeout(120_000)

    expect(admin).not.toBeNull()
    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // 1. Server-side validation rejects invalid mapEmbedUrl (http, foreign domain, javascript:)
    for (const badUrl of [
      'http://www.google.com/maps/embed?pb=!1m18',
      'https://evil.example/maps/embed?pb=!1m18',
      'javascript:alert(1)',
    ]) {
      const badRes = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: { map: { mapEmbedUrl: badUrl } },
      })
      expect(badRes.status(), `Expected 400 validation error for ${badUrl}`).toBe(400)
      const errBody = await badRes.text()
      expect(errBody).toMatch(
        /Đường dẫn nhúng Google Maps|https:\/\/www\.google\.com\/maps\/embed\?pb=/,
      )
    }

    // 2. Verify CSP frame-src header on public page includes https://www.google.com and SVG keeps sandbox CSP
    const homeHttpRes = await request.get('/')
    expect(homeHttpRes.status()).toBe(200)
    const homeCsp = homeHttpRes.headers()['content-security-policy'] ?? ''
    expect(homeCsp).toContain('frame-src')
    expect(homeCsp).toContain('https://www.google.com')

    const svgHttpRes = await request.get('/icon.svg')
    expect(svgHttpRes.status()).toBe(200)
    expect(svgHttpRes.headers()['content-security-policy'] ?? '').toContain('sandbox')

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      // 3. Fill company + map fields in Admin (/admin/globals/site-settings) across UX-12 tabs and save
      const adminPage = await context.newPage()
      await adminPage.goto('/admin/globals/site-settings')
      const tabButtons = adminPage.locator('.tabs-field__tabs button.tabs-field__tab-button')
      await expect(tabButtons.first()).toBeVisible({ timeout: 20_000 })

      await tabButtons.filter({ hasText: 'Chân trang · Doanh nghiệp' }).first().click()
      await expect(adminPage.locator('input[name="company.companyName"]')).toBeVisible({
        timeout: 10_000,
      })

      await adminPage
        .locator('input[name="company.companyName"]')
        .fill('Công ty TNHH Đào tạo Bay UAV BAY Academy')
      await adminPage
        .locator('input[name="company.tagline"]')
        .fill('Học để bay thật — đào tạo UAV, Flycam, FPV & Dù lượn bài bản.')
      await adminPage.locator('input[name="company.businessRegNumber"]').fill('0109876543')
      await adminPage.locator('input[name="company.amendmentCount"]').fill('3')
      await adminPage
        .locator('input[name="company.issuingAuthority"]')
        .fill('Sở Kế hoạch và Đầu tư TP. Hà Nội')

      await tabButtons.filter({ hasText: 'Chân trang · Vị trí' }).first().click()
      await expect(adminPage.locator('input[name="map.mapTitle"]')).toBeVisible({
        timeout: 10_000,
      })
      await adminPage.locator('input[name="map.mapTitle"]').fill('Vị trí')
      await adminPage.locator('input[name="map.mapEmbedUrl"]').fill(VALID_MAP_EMBED_URL)

      // Save via Admin form button
      await adminPage.locator('#action-save').click()
      await expect(adminPage.locator('.payload-toast-container')).toContainText(
        /đã lưu|thành công/i,
        {
          timeout: 15_000,
        },
      )

      // Also set firstIssuedDate & lastAmendedDate via API (avoids flaky datepicker locale typing)
      const dateUpdateRes = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: {
          company: {
            firstIssuedDate: '2020-05-15T05:00:00.000Z',
            lastAmendedDate: '2025-11-20T05:00:00.000Z',
          },
        },
      })
      expect(dateUpdateRes.ok()).toBe(true)

      // 4. Verify Footer at 1440px desktop
      const publicPage = await context.newPage()
      await publicPage.setViewportSize({ width: 1440, height: 900 })
      await publicPage.goto('/', { waitUntil: 'load' })

      const footer = publicPage.locator('footer').first()
      await footer.scrollIntoViewIfNeeded()

      await expect(footer.getByTestId('footer-company-name')).toHaveText(
        'Công ty TNHH Đào tạo Bay UAV BAY Academy',
      )
      await expect(footer.getByTestId('footer-company-tagline')).toContainText('Học để bay thật')

      const regBlock = footer.getByTestId('footer-business-reg')
      await expect(regBlock).toBeVisible()
      await expect(regBlock).toContainText('Giấy chứng nhận ĐKKD số')
      await expect(regBlock).toContainText('0109876543')
      await expect(regBlock).toContainText('Cấp lần đầu ngày')
      await expect(regBlock).toContainText('15/05/2020')
      await expect(regBlock).toContainText('Đăng ký thay đổi lần thứ 3 ngày')
      await expect(regBlock).toContainText('20/11/2025')
      await expect(regBlock).toContainText('Cơ quan cấp')
      await expect(regBlock).toContainText('Sở Kế hoạch và Đầu tư TP. Hà Nội')

      // Small Điện thoại / Email contact cards
      await expect(footer.getByTestId('footer-contact-phone')).toBeVisible()
      await expect(footer.getByTestId('footer-contact-email')).toBeVisible()

      // Map heading & iframe attributes
      const mapSection = footer.getByTestId('footer-map')
      await expect(mapSection).toBeVisible()
      await expect(mapSection.getByRole('heading', { name: 'Vị trí' })).toBeVisible()
      const iframe = footer.getByTestId('footer-map-iframe')
      await expect(iframe).toBeVisible()
      await expect(iframe).toHaveAttribute('src', VALID_MAP_EMBED_URL)
      await expect(iframe).toHaveAttribute('loading', 'lazy')
      await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer-when-downgrade')
      await expect(iframe).toHaveAttribute('title', /Bản đồ/i)

      const iframeBox1440 = await iframe.boundingBox()
      expect(iframeBox1440).not.toBeNull()
      expect(Math.round(iframeBox1440!.height)).toBe(200)
      expect(iframeBox1440!.width).toBeGreaterThan(220)

      const overflow1440 = await publicPage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow1440).toBeLessThanOrEqual(1)

      // 5. Verify Footer at 375px mobile: stacked vertically, zero horizontal overflow
      await publicPage.setViewportSize({ width: 375, height: 812 })
      await publicPage.goto('/', { waitUntil: 'load' })
      await footer.scrollIntoViewIfNeeded()

      await expect(footer.getByTestId('footer-company-name')).toBeVisible()
      await expect(footer.getByTestId('footer-business-reg')).toBeVisible()
      await expect(footer.getByTestId('footer-map-iframe')).toBeVisible()

      const [regBox375, mapBox375] = await Promise.all([
        footer.getByTestId('footer-business-reg').boundingBox(),
        footer.getByTestId('footer-map').boundingBox(),
      ])
      expect(regBox375).not.toBeNull()
      expect(mapBox375).not.toBeNull()
      expect(mapBox375!.y).toBeGreaterThan(regBox375!.y + regBox375!.height - 2)

      const overflow375 = await publicPage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow375).toBeLessThanOrEqual(1)

      // 6. Clear company + map -> both blocks disappear cleanly
      const clearRes = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: {
          company: {
            companyName: '',
            tagline: '',
            businessRegNumber: '',
            firstIssuedDate: null,
            lastAmendedDate: null,
            amendmentCount: null,
            issuingAuthority: '',
          },
          map: {
            mapEmbedUrl: '',
            mapTitle: 'Vị trí',
          },
        },
      })
      expect(clearRes.ok()).toBe(true)

      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(footer.getByTestId('footer-company-name')).toHaveCount(0)
      await expect(footer.getByTestId('footer-business-reg')).toHaveCount(0)
      await expect(footer.getByTestId('footer-map')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
})
