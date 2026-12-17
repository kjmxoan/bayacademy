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

test.describe('UI-01 — Legacy public shell (Header, Mobile Overlay, Footer MOIT, Floating Messenger/Zalo)', () => {
  let admin: StaffAccount | null = null
  let adminToken = ''
  let originalNavigation: Record<string, unknown> | null = null
  let originalContact: Record<string, unknown> | null = null

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    const authHeaders = { Authorization: `JWT ${adminToken}` }

    const navRes = await request.get('/api/globals/navigation?depth=0', { headers: authHeaders })
    if (navRes.ok()) {
      originalNavigation = (await navRes.json()) as Record<string, unknown>
    }

    const settingsRes = await request.get('/api/globals/site-settings?depth=0', {
      headers: authHeaders,
    })
    if (settingsRes.ok()) {
      const settingsJson = (await settingsRes.json()) as { contact?: Record<string, unknown> }
      originalContact = settingsJson.contact ?? null
    }
  })

  test.afterAll(async ({ request }) => {
    const authHeaders = { Authorization: `JWT ${adminToken}` }
    if (adminToken) {
      if (originalNavigation) {
        await request
          .post('/api/globals/navigation', {
            headers: authHeaders,
            data: {
              header: originalNavigation.header ?? [],
              footer: originalNavigation.footer ?? [],
            },
          })
          .catch(() => {})
      }

      await request
        .post('/api/globals/site-settings', {
          headers: authHeaders,
          data: {
            contact: {
              zaloUrl: originalContact?.zaloUrl ?? 'https://zalo.me/0900000000',
              messengerUrl: originalContact?.messengerUrl ?? '',
              moitNoticeUrl: originalContact?.moitNoticeUrl ?? '',
            },
          },
        })
        .catch(() => {})
    }

    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('renders 3 menu items from Admin Navigation in fixed black header, hides Login/VN-EN/search, opens & closes 390px mobile menu via button & Escape', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are tested in a single deterministic run',
    )
    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // Configure exact 3 top-level CMS menu items via Admin Navigation global
    const updateNavRes = await request.post('/api/globals/navigation', {
      headers: authHeaders,
      data: {
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            children: [
              {
                label: 'Chứng chỉ UAV',
                linkType: 'url',
                url: '/courses/?linh-vuc=chung-chi-uav',
                visible: true,
              },
            ],
          },
          {
            label: 'Cộng đồng',
            linkType: 'url',
            url: '/blog/',
            visible: true,
            children: [],
          },
          {
            label: 'Về BAY',
            linkType: 'url',
            url: '/p/gioi-thieu/',
            visible: true,
            children: [],
          },
        ],
      },
    })
    expect(updateNavRes.ok()).toBe(true)

    // 1. Desktop 1440px: fixed black header, 46px logo, all 3 CMS menu items in Oswald uppercase
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })

    const header = page.locator('header').first()
    await expect(header).toBeVisible()
    const headerStyles = await header.evaluate((el) => {
      const cs = window.getComputedStyle(el)
      return {
        position: cs.position,
        backgroundColor: cs.backgroundColor,
      }
    })
    expect(headerStyles.position).toBe('fixed')
    expect(headerStyles.backgroundColor).toBe('rgb(0, 0, 0)')

    const primaryNav = header.getByRole('navigation', { name: 'Điều hướng chính' })
    await expect(primaryNav).toBeVisible()
    for (const label of ['Khóa học', 'Cộng đồng', 'Về BAY']) {
      const navLink = primaryNav.getByRole('link', { name: label, exact: true })
      await expect(navLink).toBeVisible()
      const textTransform = await navLink.evaluate(
        (el) => window.getComputedStyle(el).textTransform,
      )
      expect(textTransform).toBe('uppercase')
    }

    // Hovering "Khóa học" reveals multi-level dark dropdown
    await primaryNav.getByRole('link', { name: 'Khóa học', exact: true }).hover()
    await expect(primaryNav.getByRole('link', { name: 'Chứng chỉ UAV' })).toBeVisible()

    // Intentionally deferred controls (UI-05 search, ACC-01 login, I18N-01 VN/EN) must NOT render
    await expect(header.getByTestId('header-search-form')).toHaveCount(0)
    await expect(header.getByRole('link', { name: /Đăng nhập/i })).toHaveCount(0)
    await expect(header.getByRole('button', { name: /Đăng nhập|VN|EN/i })).toHaveCount(0)

    // 2. Mobile 390px: open full-screen dark menu overlay, lock body scroll, close via button and Escape
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/', { waitUntil: 'load' })

    const menuTrigger = page.getByRole('button', { name: 'Mở menu điều hướng' })
    await expect(menuTrigger).toBeVisible()
    await menuTrigger.click()

    const drawer = page.locator('#mobile-nav-drawer')
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Khóa học', exact: true })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Cộng đồng', exact: true })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Về BAY', exact: true })).toBeVisible()

    const lockedOverflow = await page.evaluate(() => document.body.style.overflow)
    expect(lockedOverflow).toBe('hidden')

    // Close via Close button
    await drawer.getByRole('button', { name: 'Đóng menu điều hướng' }).click()
    await expect(drawer).toBeHidden()
    const restoredOverflow = await page.evaluate(() => document.body.style.overflow)
    expect(restoredOverflow).toBe('')

    // Re-open and close via Escape key
    await menuTrigger.click()
    await expect(drawer).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(menuTrigger).toBeFocused()
  })

  test('validates moitNoticeUrl & messengerUrl strictly on server, toggles MOIT badge & floating Messenger button cleanly', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Server validation + SiteSettings persistence toggles run once under desktop project',
    )
    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // 1. Server-side validation rejects non-HTTPS moitNoticeUrl and non-HTTPS / wrong-domain messengerUrl
    for (const badMoit of [
      'http://online.gov.vn/Home/WebDetails/12345',
      'javascript:alert(1)',
      'ftp://online.gov.vn/notice',
    ]) {
      const res = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: { contact: { moitNoticeUrl: badMoit } },
      })
      expect(res.status(), `Expected 400 for invalid moitNoticeUrl: ${badMoit}`).toBe(400)
    }

    for (const badMessenger of [
      'http://m.me/bayacademy',
      'https://facebook.com/bayacademy',
      'https://evil.example/bayacademy',
      'javascript:alert(1)',
    ]) {
      const res = await request.post('/api/globals/site-settings', {
        headers: authHeaders,
        data: { contact: { messengerUrl: badMessenger } },
      })
      expect(res.status(), `Expected 400 for invalid messengerUrl: ${badMessenger}`).toBe(400)
    }

    // 2. Empty moitNoticeUrl & messengerUrl -> MOIT badge hidden, Messenger button hidden, Zalo visible, Call/Facebook absent
    const clearRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        contact: {
          zaloUrl: 'https://zalo.me/0919789683',
          messengerUrl: '',
          moitNoticeUrl: '',
        },
      },
    })
    expect(clearRes.ok()).toBe(true)

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })

    const footer = page.locator('footer#footer')
    await expect(footer.getByTestId('footer-moit-badge')).toHaveCount(0)
    await expect(footer.getByTestId('footer-brand-motto')).toContainText('Get Ready To Fly')

    const floating = page.getByTestId('floating-contacts')
    await expect(floating).toBeVisible()
    await expect(floating.getByTestId('floating-messenger')).toHaveCount(0)
    await expect(floating.getByTestId('floating-zalo')).toBeVisible()
    await expect(floating.locator('a[href^="tel:"]')).toHaveCount(0)
    await expect(floating.locator('a[href*="facebook.com"]')).toHaveCount(0)

    // 3. Valid HTTPS moitNoticeUrl & messengerUrl -> both render with target=_blank + rel=noopener noreferrer
    const setRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        contact: {
          zaloUrl: 'https://zalo.me/0919789683',
          messengerUrl: 'https://m.me/bayacademy.vn',
          moitNoticeUrl: 'https://online.gov.vn/Home/WebDetails/99999',
        },
      },
    })
    expect(setRes.ok()).toBe(true)

    await page.goto('/', { waitUntil: 'load' })

    const moitBadge = footer.getByTestId('footer-moit-badge')
    await expect(moitBadge).toBeVisible()
    const moitLink = moitBadge.locator('a')
    await expect(moitLink).toHaveAttribute('href', 'https://online.gov.vn/Home/WebDetails/99999')
    await expect(moitLink).toHaveAttribute('target', '_blank')
    await expect(moitLink).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(moitBadge.locator('img')).toHaveAttribute(
      'src',
      '/legacy/dathongbao_bocongthuong.png',
    )

    const messengerBtn = floating.getByTestId('floating-messenger')
    await expect(messengerBtn).toBeVisible()
    await expect(messengerBtn).toHaveAttribute('href', 'https://m.me/bayacademy.vn')
    await expect(messengerBtn).toHaveAttribute('target', '_blank')
    await expect(messengerBtn).toHaveAttribute('rel', 'noopener noreferrer')
  })
})
