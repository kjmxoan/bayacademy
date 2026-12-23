import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

interface StaffAccount {
  id: number
  email: string
  password: string
}

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/nav-05')
const SHOULD_CAPTURE = process.env.CAPTURE_NAV05_SCREENSHOTS === '1'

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

const NAV_05_TEST_HEADER = [
  {
    label: 'Khóa học',
    linkType: 'url',
    url: '/courses/',
    visible: true,
    zoneCode: 'TRAINING ZONE',
    distanceM: 450,
    headingDeg: 315,
    mapLabelSide: 'left',
    children: [],
  },
  {
    label: 'Dự án thực tế',
    linkType: 'url',
    url: '/projects/',
    visible: true,
    zoneCode: 'MISSION FIELD',
    distanceM: 650,
    headingDeg: 40,
    mapLabelSide: 'right',
    children: [],
  },
  {
    label: 'Cộng đồng',
    linkType: 'url',
    url: '/community/',
    visible: true,
    zoneCode: 'PILOT NETWORK',
    distanceM: 800,
    headingDeg: 110,
    mapLabelSide: 'right',
    children: [],
  },
  {
    label: 'Giới thiệu',
    linkType: 'url',
    url: '/about/',
    visible: true,
    zoneCode: 'ORIGIN POINT',
    distanceM: 250,
    headingDeg: 170,
    mapLabelSide: 'below',
    children: [],
  },
  {
    label: 'Liên hệ',
    linkType: 'url',
    url: '/contact/',
    visible: true,
    zoneCode: 'CONTROL TOWER',
    distanceM: 1200,
    headingDeg: 220,
    mapLabelSide: 'left',
    children: [],
  },
]

test.describe('NAV-05 — Clean mode for transactional pages, Return Home, Homepoint toast & NAV-04 fixes', () => {
  test('applies light clean mode on /login/ & /courses/<slug>/, shows Return Home in footer & 404, flies home with toast, shows first-visit toast once per session, updates minimap at ARRIVAL, and restores original UI when disabled', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are verified in one deterministic run',
    )
    test.setTimeout(150_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let originalSiteSettings: Record<string, unknown> | null = null
    let publishedCourseSlug = 'chung-chi-uav-hang-a'
    const baseURL = testInfo.project.use.baseURL

    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(adminToken).toBeTruthy()

      const authHeaders = { Authorization: `JWT ${adminToken}` }
      const [navRes, settingsRes, courseRes] = await Promise.all([
        request.get('/api/globals/navigation?depth=0', { headers: authHeaders }),
        request.get('/api/globals/site-settings?depth=0', { headers: authHeaders }),
        request.get('/api/courses?where[_status][equals]=published&limit=1&depth=0', {
          headers: authHeaders,
        }),
      ])
      expect(navRes.ok()).toBe(true)
      expect(settingsRes.ok()).toBe(true)
      originalNavigation = (await navRes.json()) as Record<string, unknown>
      originalSiteSettings = (await settingsRes.json()) as Record<string, unknown>

      if (courseRes.ok()) {
        const courseJson = (await courseRes.json()) as { docs?: Array<{ slug?: string }> }
        if (courseJson.docs?.[0]?.slug) {
          publishedCourseSlug = courseJson.docs[0].slug
        }
      }

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // Enable BAY World + student accounts so /login/ is accessible during this test
      const origFeatures =
        (originalSiteSettings.features as Record<string, unknown> | undefined) ?? {}
      const [enableNavRes, enableAccRes] = await Promise.all([
        request.post('/api/globals/navigation', {
          headers: authHeaders,
          data: {
            bayWorld: {
              enabled: true,
              homeLabel: 'HOMEPOINT',
            },
            header: NAV_05_TEST_HEADER,
          },
        }),
        request.post('/api/globals/site-settings', {
          headers: authHeaders,
          data: {
            features: {
              ...origFeatures,
              accounts: true,
            },
          },
        }),
      ])
      expect(enableNavRes.ok()).toBe(true)
      expect(enableAccRes.ok()).toBe(true)

      const page = await ctx.newPage()

      // ------------------------------------------------------------------
      // 1. First visit to Homepage (/) in fresh session -> HOMEPOINT IS UPDATED toast after 700ms;
      //    F5 reload in same session -> NO toast
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'domcontentloaded' })
      const toast = page.getByTestId('bay-world-homepoint-toast')
      await expect(toast).toBeVisible({ timeout: 5_000 })
      await expect(toast).toHaveAttribute('data-toast-kind', 'updated')
      await expect(toast).toContainText('HOMEPOINT IS UPDATED')
      await expect(toast).toContainText('D 0m · GPS 18')

      if (SHOULD_CAPTURE) {
        await page.evaluate(() => document.fonts.ready)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'toast-homepoint-1440.png'),
          fullPage: false,
        })
      }

      // Auto-hides cleanly after 1.5s
      await expect(toast).toHaveCount(0, { timeout: 5_000 })

      // Reload (F5) in same session -> toast does NOT appear again
      await page.reload({ waitUntil: 'networkidle' })
      await page.waitForTimeout(1000)
      await expect(toast).toHaveCount(0)

      // ------------------------------------------------------------------
      // 2. Clean mode on /login/ (1440px): white header, black text, no chip D, no minimap,
      //    map button retained, light auth hero, dark footer
      // ------------------------------------------------------------------
      await page.goto('/login/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const header = page.locator('header.legacy-navbar')
      await expect(header).toHaveAttribute('data-theme', 'light')
      await expect(header).toHaveAttribute('data-header-surface', 'clean')
      expect(await header.evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe(
        'rgb(255, 255, 255)',
      )

      await expect(page.getByTestId('bay-world-chip')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
      await expect(page.getByTestId('header-map-trigger')).toBeVisible()

      const authHero = page.getByTestId('auth-hero')
      await expect(authHero).toHaveAttribute('data-bay-clean', 'true')
      await expect(authHero).toHaveAttribute('data-theme', 'light')
      expect(await authHero.evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe(
        'rgb(255, 255, 255)',
      )

      // Footer remains dark
      await expect(page.locator('footer#footer')).toHaveAttribute('data-theme', 'dark')

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'login-clean-1440.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 3. Clean mode on course detail /courses/<slug>/ (1440px & 390px)
      // ------------------------------------------------------------------
      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      await expect(header).toHaveAttribute('data-theme', 'light')
      await expect(page.getByTestId('bay-world-chip')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
      await expect(page.getByTestId('header-map-trigger')).toBeVisible()

      const detailHero = page.getByTestId('detail-hero')
      await expect(detailHero).toHaveAttribute('data-bay-clean', 'true')
      await expect(detailHero).toHaveAttribute('data-theme', 'light')
      expect(await detailHero.evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe(
        'rgb(255, 255, 255)',
      )
      await expect(page.getByTestId('course-display-price')).toBeVisible()

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'course-detail-clean-1440.png'),
          fullPage: false,
        })
      }

      // Mobile 390px clean course detail
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(150)
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
      await expect(page.getByTestId('mobile-map-btn')).toBeVisible()
      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(mobileOverflow).toBeLessThanOrEqual(1)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'course-detail-clean-390.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 4. Footer RETURN HOME on /contact/ -> flies back to / + shows RETURNED TO HOMEPOINT toast
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/contact/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const footerReturnHome = page.getByTestId('footer-return-home-btn')
      await footerReturnHome.scrollIntoViewIfNeeded()
      await expect(footerReturnHome).toBeVisible()
      await expect(footerReturnHome).toContainText('RETURN HOME')

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'footer-return-home-1440.png'),
          fullPage: false,
        })
      }

      await footerReturnHome.click()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 5_000 })
      await expect(page).toHaveURL(/\/$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })

      await expect(toast).toBeVisible({ timeout: 5_000 })
      await expect(toast).toHaveAttribute('data-toast-kind', 'returned')
      await expect(toast).toContainText('RETURNED TO HOMEPOINT')
      await expect(toast).toContainText('D 0m · Chào mừng bạn trở về')
      await expect(toast).toHaveCount(0, { timeout: 5_000 })

      // ------------------------------------------------------------------
      // 5. Header logo click from /courses/ -> flies back to / + RETURNED TO HOMEPOINT toast
      // ------------------------------------------------------------------
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.locator('header a.legacy-navbar-logo-link').click()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 5_000 })
      await expect(page).toHaveURL(/\/$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })
      await expect(toast).toBeVisible({ timeout: 5_000 })
      await expect(toast).toHaveAttribute('data-toast-kind', 'returned')
      await expect(toast).toHaveCount(0, { timeout: 5_000 })

      // ------------------------------------------------------------------
      // 6. 404 Signal Lost page shows RETURN HOME button
      // ------------------------------------------------------------------
      const notFoundRes = await page.goto('/duong-dan-khong-ton-tai-nav-05/', {
        waitUntil: 'domcontentloaded',
      })
      expect(notFoundRes?.status()).toBe(404)
      const notFoundReturnBtn = page.getByTestId('not-found-return-home-btn')
      await expect(notFoundReturnBtn).toBeVisible()
      await expect(notFoundReturnBtn).toContainText('RETURN HOME')

      // ------------------------------------------------------------------
      // 7. Fix 4a & 4b: Minimap switches to destination zone name at ARRIVAL (t >= 0.7)
      //    + Capture side-by-side comparison (flight arrival frame vs brighter Zone Hero)
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        document.documentElement.dataset.bayFlightFreezeT = '0.72'
        delete document.documentElement.dataset.bayFlightFreezePush
      })
      await page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
        .click()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
      await page.waitForTimeout(120)

      const minimap = page.getByTestId('bay-world-minimap')
      await expect(minimap).toHaveAttribute('data-minimap-status', 'arrived')
      await expect(minimap).toContainText('TRAINING ZONE')
      await expect(minimap).not.toContainText('EN ROUTE')

      if (SHOULD_CAPTURE) {
        const flightBuf = await page.screenshot({ fullPage: false })

        await page.evaluate(() => {
          delete document.documentElement.dataset.bayFlightFreezeT
        })
        await page.goto('/courses/', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        await page.waitForTimeout(150)
        const heroBuf = await page.screenshot({ fullPage: false })

        // Compose crisp side-by-side comparison PNG inside browser canvas (zero extra npm deps)
        const stitchedBase64 = await page.evaluate(
          async ({ leftB64, rightB64 }) => {
            const loadImg = (src: string) =>
              new Promise<HTMLImageElement>((resolve, reject) => {
                const img = new Image()
                img.onload = () => resolve(img)
                img.onerror = reject
                img.src = src
              })

            const [leftImg, rightImg] = await Promise.all([
              loadImg(`data:image/png;base64,${leftB64}`),
              loadImg(`data:image/png;base64,${rightB64}`),
            ])
            const halfW = 720
            const halfH = 450
            const headerH = 36
            const gap = 8
            const canvas = document.createElement('canvas')
            canvas.width = halfW * 2 + gap
            canvas.height = halfH + headerH
            const ctx2d = canvas.getContext('2d')!
            ctx2d.fillStyle = '#000000'
            ctx2d.fillRect(0, 0, canvas.width, canvas.height)

            ctx2d.fillStyle = '#FF7A45'
            ctx2d.font = '600 13px monospace'
            ctx2d.fillText('FLIGHT ARRIVAL (t = 0.72 · MINIMAP: TRAINING ZONE)', 12, 23)
            ctx2d.fillText(
              'ZONE HERO LANDED (/courses/ · BRIGHT RIGHT HORIZON)',
              halfW + gap + 12,
              23,
            )

            ctx2d.drawImage(leftImg, 0, headerH, halfW, halfH)
            ctx2d.drawImage(rightImg, halfW + gap, headerH, halfW, halfH)
            return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '')
          },
          {
            leftB64: flightBuf.toString('base64'),
            rightB64: heroBuf.toString('base64'),
          },
        )
        fs.writeFileSync(
          path.join(SCREENSHOT_DIR, 'zone-hero-vs-flight-arrival-1440.png'),
          Buffer.from(stitchedBase64, 'base64'),
        )
      }

      await page.evaluate(() => {
        delete document.documentElement.dataset.bayFlightFreezeT
        delete document.documentElement.dataset.bayFlightFreezePush
      })

      // ------------------------------------------------------------------
      // 8. Disable bayWorld -> course detail hero returns to dark UI, no RETURN HOME in footer
      // ------------------------------------------------------------------
      const disableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: false,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_05_TEST_HEADER,
        },
      })
      expect(disableRes.ok()).toBe(true)

      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      await expect(header).toHaveAttribute('data-theme', 'dark')
      await expect(page.getByTestId('detail-hero')).toHaveAttribute('data-theme', 'dark')
      expect(await page.getByTestId('detail-hero').getAttribute('data-bay-clean')).toBeNull()
      await expect(page.getByTestId('footer-return-home-btn')).toHaveCount(0)
    } finally {
      await ctx.close().catch(() => {})
      if (adminToken && originalNavigation) {
        await request
          .post('/api/globals/navigation', {
            headers: { Authorization: `JWT ${adminToken}` },
            data: {
              bayWorld: originalNavigation.bayWorld ?? { enabled: false, homeLabel: 'HOMEPOINT' },
              header: originalNavigation.header ?? [],
              footer: originalNavigation.footer ?? [],
            },
          })
          .catch(() => {})
      }
      if (adminToken && originalSiteSettings) {
        await request
          .post('/api/globals/site-settings', {
            headers: { Authorization: `JWT ${adminToken}` },
            data: {
              features: originalSiteSettings.features ?? { accounts: false },
            },
          })
          .catch(() => {})
      }
      if (admin?.id) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
