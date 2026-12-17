import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'
import sharp from 'sharp'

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

test.describe('UX-03 — Configurable Branding & Gravatar-free Admin Avatar', () => {
  let adminUser: { id: number; email: string; password: string }
  let adminToken = ''
  let uploadedLogoId: number | null = null
  let uploadedSvgId: number | null = null

  test.beforeAll(async ({ request }) => {
    adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: adminUser.email, password: adminUser.password },
    })
    expect(loginRes.status()).toBe(200)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    // Ensure clean baseline with no custom brand logo/favicon configured
    const clearRes = await request.post('/api/globals/site-settings', {
      headers: { Authorization: `JWT ${adminToken}` },
      data: { seo: { logo: null, logoOnDark: null, favicon: null } },
    })
    expect(clearRes.status()).toBe(200)
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: { seo: { logo: null, logoOnDark: null, favicon: null } },
        })
        .catch(() => {})
      if (uploadedLogoId) {
        await request
          .delete(`/api/media/${uploadedLogoId}`, {
            headers: { Authorization: `JWT ${adminToken}` },
          })
          .catch(() => {})
      }
      if (uploadedSvgId) {
        await request
          .delete(`/api/media/${uploadedSvgId}`, {
            headers: { Authorization: `JWT ${adminToken}` },
          })
          .catch(() => {})
      }
    }
    if (adminUser?.id) {
      runHelper(['delete', String(adminUser.id)])
    }
  })

  test('renders custom BAY brand (no "Payload") on /admin/login, initials avatar without any gravatar.com network request, fallback when unconfigured, and live header logo after upload', async ({
    page,
    request,
  }) => {
    const gravatarRequests: string[] = []
    page.on('request', (req) => {
      if (req.url().toLowerCase().includes('gravatar.com')) {
        gravatarRequests.push(req.url())
      }
    })

    // 1. No logo configured -> public header and footer display fallback emblem + siteName
    await page.goto('/')
    await expect(page.getByTestId('site-header-brand-fallback')).toBeVisible()
    await expect(page.getByTestId('site-header-logo-img')).toHaveCount(0)
    await expect(page.getByTestId('site-footer-brand-fallback')).toBeVisible()

    // 2. /admin/login shows BAY brand logo, title suffix "BAY Academy", and ZERO occurrences of "Payload"
    await page.goto('/admin/login')
    await expect(page.getByTestId('admin-brand-logo')).toBeVisible()
    const loginTitle = await page.title()
    expect(loginTitle).toContain('BAY Academy')
    expect(loginTitle.toLowerCase()).not.toContain('payload')
    const loginBodyText = await page.locator('body').innerText()
    expect(loginBodyText.toLowerCase()).not.toContain('payload')

    // 3. Log in as Admin -> sees custom brand icon + circular initials avatar, ZERO gravatar.com requests
    await page.locator('input[name="email"]').fill(adminUser.email)
    await page.locator('input[name="password"]').fill(adminUser.password)
    await page.locator('button[type="submit"]').click()
    await expect(page).toHaveURL(/\/admin\/?$/)

    await expect(page.getByTestId('admin-user-avatar')).toBeVisible()
    const avatarText = (await page.getByTestId('admin-user-avatar').innerText()).trim()
    expect(avatarText.length).toBeGreaterThanOrEqual(1)
    expect(avatarText.length).toBeLessThanOrEqual(2)

    await page.goto('/admin/account')
    await expect(page.getByTestId('admin-user-avatar')).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(gravatarRequests).toEqual([])

    // 4. Upload a 320x80 PNG logo via Admin API & configure it in site-settings
    const logoBuffer = await sharp({
      create: {
        width: 320,
        height: 80,
        channels: 4,
        background: { r: 255, g: 85, b: 32, alpha: 1 },
      },
    })
      .png()
      .toBuffer()

    const uploadRes = await request.post('/api/media', {
      headers: { Authorization: `JWT ${adminToken}` },
      multipart: {
        _payload: JSON.stringify({ alt: 'Logo E2E BAY Academy' }),
        file: {
          name: 'e2e-bay-brand-logo.png',
          mimeType: 'image/png',
          buffer: logoBuffer,
        },
      },
    })
    expect(uploadRes.status()).toBe(201)
    const uploadJson = (await uploadRes.json()) as { doc?: { id?: number } }
    uploadedLogoId = uploadJson.doc?.id ?? null
    expect(uploadedLogoId).toBeTruthy()

    const saveBrandRes = await request.post('/api/globals/site-settings', {
      headers: { Authorization: `JWT ${adminToken}` },
      data: {
        seo: {
          logo: uploadedLogoId,
        },
      },
    })
    expect(saveBrandRes.status()).toBe(200)

    // 5. Public homepage header & footer now render the uploaded logo image with alt = siteName and fixed 40px height inside 64px header
    await page.goto('/')
    const headerLogoImg = page.getByTestId('site-header-logo-img')
    await expect(headerLogoImg).toBeVisible()
    await expect(headerLogoImg).toHaveAttribute('alt', 'BAY Academy')
    await expect(page.getByTestId('site-header-brand-fallback')).toHaveCount(0)

    const logoBox = await headerLogoImg.boundingBox()
    expect(logoBox).not.toBeNull()
    expect(logoBox!.height).toBeGreaterThanOrEqual(36)
    expect(logoBox!.height).toBeLessThanOrEqual(44)

    const footerLogoImg = page.getByTestId('site-footer-logo-img')
    await expect(footerLogoImg).toBeVisible()
    await expect(footerLogoImg).toHaveAttribute('alt', 'BAY Academy')

    // 6. Upload a clean SVG logo and verify direct GET returns sandboxed CSP + nosniff + inline headers & re-serialized body
    const svgBuffer = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 40" width="160" height="40" data-e2e-strip="drop"><defs><linearGradient id="e2eGrad"><stop offset="0%" stop-color="#FF5520"/><stop offset="100%" stop-color="#0F172A"/></linearGradient></defs><rect width="160" height="40" fill="url(#e2eGrad)"/></svg>',
      'utf8',
    )
    const svgUploadRes = await request.post('/api/media', {
      headers: { Authorization: `JWT ${adminToken}` },
      multipart: {
        _payload: JSON.stringify({ alt: 'Logo SVG E2E an toàn' }),
        file: {
          name: 'e2e-bay-brand-logo.svg',
          mimeType: 'image/svg+xml',
          buffer: svgBuffer,
        },
      },
    })
    expect(svgUploadRes.status()).toBe(201)
    const svgUploadJson = (await svgUploadRes.json()) as {
      doc?: { id?: number; url?: string }
    }
    uploadedSvgId = svgUploadJson.doc?.id ?? null
    const svgUrl = svgUploadJson.doc?.url ?? ''
    expect(uploadedSvgId).toBeTruthy()
    expect(svgUrl).toMatch(/\.svg$/)

    const svgGetRes = await request.get(svgUrl)
    expect(svgGetRes.status()).toBe(200)
    const svgHeaders = svgGetRes.headers()
    expect(svgHeaders['content-type']).toContain('image/svg+xml')
    expect(svgHeaders['x-content-type-options']).toBe('nosniff')
    expect(svgHeaders['content-security-policy']).toContain('sandbox')
    expect(svgHeaders['content-security-policy']).toContain("default-src 'none'")
    expect(svgHeaders['content-disposition']).toBe('inline')

    const servedSvgBody = await svgGetRes.text()
    expect(servedSvgBody).toContain('fill="url(#e2eGrad)"')
    expect(servedSvgBody).not.toContain('data-e2e-strip')

    // Still ZERO gravatar requests throughout the entire session
    expect(gravatarRequests).toEqual([])
  })
})
