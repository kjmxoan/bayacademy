import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, request as playwrightRequest, test } from '@playwright/test'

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

test.describe('UI-06 — Contact/Complaint page, REST/GraphQL security, redesigned /p/[slug] & 4 policy redirects', () => {
  test('renders /contact/ with dark hero, keyboard-accessible tabs synced with ?tab=complaint, responsive column order, and submits without reload', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(60_000)
    const isMobile = testInfo.project.name === 'mobile'
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const consultant = parseUserJson(runHelper(['create-role', 'consultant']))
    const createdContactIds: number[] = []
    let adminToken = ''
    let consultantToken = ''

    const anonApi = await playwrightRequest.newContext({ baseURL })

    try {
      const adminLogin = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminLogin.ok()).toBe(true)
      adminToken = ((await adminLogin.json()) as { token?: string }).token ?? ''

      const consultantLogin = await request.post('/api/users/login', {
        data: { email: consultant.email, password: consultant.password },
      })
      expect(consultantLogin.ok()).toBe(true)
      consultantToken = ((await consultantLogin.json()) as { token?: string }).token ?? ''

      await page.goto('/contact/', { waitUntil: 'networkidle' })

      // Dark hero + transparent header at top
      await expect(page.locator('[data-testid="detail-hero"]')).toHaveAttribute(
        'data-theme',
        'dark',
      )
      await expect(page.locator('header.legacy-navbar')).toHaveAttribute(
        'data-header-state',
        'transparent',
      )

      // Zero horizontal overflow
      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasOverflow).toBe(false)

      // Responsive layout: mobile puts form ABOVE company info; desktop places company info LEFT and form RIGHT
      const formBox = await page.locator('[data-testid="contact-form-column"]').boundingBox()
      const companyBox = await page.locator('[data-testid="contact-company-column"]').boundingBox()
      expect(formBox).not.toBeNull()
      expect(companyBox).not.toBeNull()
      if (formBox && companyBox) {
        if (isMobile) {
          expect(formBox.y).toBeLessThan(companyBox.y)
        } else {
          expect(companyBox.x).toBeLessThan(formBox.x)
        }
      }

      // Accessible tablist & keyboard switching synced to ?tab=complaint
      const contactTab = page.locator('[data-testid="contact-tab-contact"]')
      const complaintTab = page.locator('[data-testid="contact-tab-complaint"]')
      await expect(contactTab).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator('input[name="relatedRegistrationCode"]')).toHaveCount(0)

      await contactTab.focus()
      await page.keyboard.press('ArrowRight')
      await expect(complaintTab).toHaveAttribute('aria-selected', 'true')
      await expect(page).toHaveURL(/\?tab=complaint/)
      await expect(page.locator('input[name="relatedRegistrationCode"]')).toBeVisible()

      // Reload preserves ?tab=complaint
      await page.reload({ waitUntil: 'networkidle' })
      await expect(complaintTab).toHaveAttribute('aria-selected', 'true')
      await expect(page.locator('input[name="relatedRegistrationCode"]')).toBeVisible()

      // Wait > 3s for anti-spam minimum fill time, then submit valid complaint via UI without page reload
      await page.waitForTimeout(3200)
      await page.fill('input[name="fullName"]', 'Nguyễn Kiểm Thử UI06')
      await page.fill('input[name="phone"]', '0919 789 683')
      await page.fill('input[name="email"]', 'ui06.e2e@example.com')
      await page.fill('input[name="relatedRegistrationCode"]', 'BAY-2612-TEST')
      await page.fill('input[name="subject"]', '[E2E UI-06] Khiếu nại thử nghiệm')
      await page.fill(
        'textarea[name="message"]',
        'Đây là nội dung khiếu nại tự động phục vụ kiểm thử UI-06.',
      )
      await page.check('input[name="consentConfirmed"]')

      // Track full page reloads via window flag
      await page.evaluate(() => {
        ;(window as unknown as { __ui06NoReload?: boolean }).__ui06NoReload = true
      })

      await page.click('[data-testid="contact-submit-btn"]')
      await expect(page.locator('[data-testid="contact-confirmation-box"]')).toBeVisible({
        timeout: 15_000,
      })
      const code = (
        await page.locator('[data-testid="contact-confirmation-code"]').innerText()
      ).trim()
      expect(code).toMatch(/^LH-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/)

      const stayedWithoutReload = await page.evaluate(
        () => (window as unknown as { __ui06NoReload?: boolean }).__ui06NoReload === true,
      )
      expect(stayedWithoutReload).toBe(true)

      // Consultant CAN read the unassigned contact request via Payload REST
      const consultantReadRes = await request.get(
        `/api/contact-requests?where[code][equals]=${encodeURIComponent(code)}`,
        { headers: { Authorization: `JWT ${consultantToken}` } },
      )
      expect(consultantReadRes.ok()).toBe(true)
      const consultantReadJson = (await consultantReadRes.json()) as {
        docs: Array<{ id: number; code: string; type: string; status: string }>
      }
      expect(consultantReadJson.docs).toHaveLength(1)
      const savedDoc = consultantReadJson.docs[0]!
      createdContactIds.push(savedDoc.id)
      expect(savedDoc.type).toBe('complaint')
      expect(savedDoc.status).toBe('new')

      // Consultant CANNOT delete
      const consultantDelRes = await request.delete(`/api/contact-requests/${savedDoc.id}`, {
        headers: { Authorization: `JWT ${consultantToken}` },
      })
      expect(consultantDelRes.status()).toBe(403)

      // Anonymous guest CANNOT read, update, or delete via Payload REST
      const anonGetRes = await anonApi.get('/api/contact-requests')
      expect(anonGetRes.status()).toBe(403)
      const anonPatchRes = await anonApi.patch(`/api/contact-requests/${savedDoc.id}`, {
        data: { status: 'closed' },
      })
      expect(anonPatchRes.status()).toBe(403)
      const anonDelRes = await anonApi.delete(`/api/contact-requests/${savedDoc.id}`)
      expect(anonDelRes.status()).toBe(403)

      // Anonymous guest CANNOT read or create via Payload GraphQL
      const anonGqlRead = await anonApi.post('/api/graphql', {
        data: {
          query: 'query { ContactRequests { docs { id code phone } } }',
        },
      })
      const anonGqlReadJson = (await anonGqlRead.json()) as {
        errors?: Array<{ message: string }>
        data?: { ContactRequests?: { docs?: unknown[] } | null }
      }
      expect(
        Boolean(anonGqlReadJson.errors?.length) || anonGqlReadJson.data?.ContactRequests === null,
      ).toBe(true)

      const anonGqlCreate = await anonApi.post('/api/graphql', {
        data: {
          query: `mutation { createContactRequest(data: { type: contact, fullName: "Guest", phone: "0919789683", subject: "Hack", message: "Bypass", consentConfirmed: true }) { id } }`,
        },
      })
      const anonGqlCreateJson = (await anonGqlCreate.json()) as {
        errors?: Array<{ message: string }>
      }
      expect(anonGqlCreateJson.errors?.length).toBeGreaterThan(0)
    } finally {
      await anonApi.dispose()
      if (adminToken) {
        for (const id of createdContactIds) {
          await request
            .delete(`/api/contact-requests/${id}`, {
              headers: { Authorization: `JWT ${adminToken}` },
            })
            .catch(() => {})
        }
      }
      runHelper(['delete', String(consultant.id)])
      runHelper(['delete', String(admin.id)])
    }
  })

  test('renders redesigned /p/chinh-sach-bao-mat/ with dark hero, white 1000px body, ToC anchors, and verifies 4 policy redirect routes (308 when published, 404 when missing/draft)', async ({
    page,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(60_000)
    const isDesktop = testInfo.project.name === 'desktop'
    const admin = isDesktop ? parseUserJson(runHelper(['create-role', 'admin'])) : null
    let adminToken = ''
    let createdTermsPageId: number | null = null
    const anonApi = await playwrightRequest.newContext({ baseURL })

    try {
      if (admin) {
        const adminLogin = await request.post('/api/users/login', {
          data: { email: admin.email, password: admin.password },
        })
        expect(adminLogin.ok()).toBe(true)
        adminToken = ((await adminLogin.json()) as { token?: string }).token ?? ''
      }
      const authHeaders = { Authorization: `JWT ${adminToken}` }

      // 1. /privacy-policy redirects permanently (308 in 1 single hop) to /p/chinh-sach-bao-mat/
      const privacyRedirect = await anonApi.get('/privacy-policy', { maxRedirects: 0 })
      expect(privacyRedirect.status()).toBe(308)
      expect(privacyRedirect.headers()['location']).toMatch(/\/p\/chinh-sach-bao-mat\/$/)

      // 2. /p/chinh-sach-bao-mat/ uses dark hero, transparent header, 1000px white article, and auto ToC
      await page.goto('/p/chinh-sach-bao-mat/', { waitUntil: 'networkidle' })
      await expect(page.locator('[data-testid="detail-hero"]')).toHaveAttribute(
        'data-theme',
        'dark',
      )
      await expect(page.locator('header.legacy-navbar')).toHaveAttribute(
        'data-header-state',
        'transparent',
      )
      await expect(page.locator('[data-testid="static-page-body"]')).toBeVisible()

      const toc = page.locator('[data-testid="policy-toc"]')
      await expect(toc).toBeVisible()
      const firstTocLink = toc.locator('a[href^="#"]').first()
      const targetHash = await firstTocLink.getAttribute('href')
      expect(targetHash).toBeTruthy()
      const targetId = (targetHash ?? '').replace(/^#/, '')
      await expect(page.locator(`[id="${targetId}"]`)).toBeVisible()

      const hasOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasOverflow).toBe(false)

      // 3. Unseeded policy routes return 404
      const missingPaymentRes = await anonApi.get('/payment-policy', { maxRedirects: 0 })
      expect(missingPaymentRes.status()).toBe(404)
      const missingWebsiteInfoRes = await anonApi.get('/website-info', { maxRedirects: 0 })
      expect(missingWebsiteInfoRes.status()).toBe(404)

      // 4. Draft page for /terms-of-use returns 404; publishing makes it redirect 308 -> /p/dieu-khoan-su-dung/
      // Run shared-slug mutation on desktop project only so parallel desktop/mobile workers never collide on unique slug.
      if (isDesktop && adminToken) {
        const existingTerms = await request.get(
          '/api/pages?where[slug][equals]=dieu-khoan-su-dung&draft=true',
          { headers: authHeaders },
        )
        const existingTermsJson = (await existingTerms.json()) as {
          docs: Array<{ id: number }>
        }
        if (existingTermsJson.docs.length === 0) {
          const draftRes = await request.post('/api/pages?draft=true', {
            headers: authHeaders,
            data: {
              title: 'Điều khoản sử dụng (E2E)',
              slug: 'dieu-khoan-su-dung',
              summary: 'Bản nháp điều khoản sử dụng.',
              _status: 'draft',
            },
          })
          expect(draftRes.ok()).toBe(true)
          createdTermsPageId = ((await draftRes.json()) as { doc: { id: number } }).doc.id

          const draftCheck = await anonApi.get('/terms-of-use', { maxRedirects: 0 })
          expect(draftCheck.status()).toBe(404)

          const publishRes = await request.patch(`/api/pages/${createdTermsPageId}`, {
            headers: authHeaders,
            data: { _status: 'published' },
          })
          expect(publishRes.ok()).toBe(true)

          const publishedCheck = await anonApi.get('/terms-of-use', { maxRedirects: 0 })
          expect(publishedCheck.status()).toBe(308)
          expect(publishedCheck.headers()['location']).toMatch(/\/p\/dieu-khoan-su-dung\/$/)
        }
      }
    } finally {
      await anonApi.dispose()
      if (adminToken && createdTermsPageId !== null) {
        await request
          .delete(`/api/pages/${createdTermsPageId}`, {
            headers: { Authorization: `JWT ${adminToken}` },
          })
          .catch(() => {})
      }
      if (admin) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
