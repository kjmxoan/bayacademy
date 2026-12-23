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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/nav-04')
const SHOULD_CAPTURE = process.env.CAPTURE_NAV04_SCREENSHOTS === '1'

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

const NAV_04_TEST_HEADER = [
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
  {
    label: 'BAY Store',
    linkType: 'url',
    url: '/store/',
    visible: true,
    featureFlag: 'store',
    zoneCode: 'EQUIPMENT HANGAR',
    distanceM: 1000,
    headingDeg: 270,
    mapLabelSide: 'left',
    children: [],
  },
]

test.describe('NAV-04 — BAY World Zone Hero, landing reveal, ARRIVAL chip switch & mobile grid bottom reach', () => {
  test('renders Zone Hero on /courses/ and /contact/, skips /courses/<slug>/, animates landing only after flight to /projects/, switches chip at ARRIVAL, covers mobile bottom grid (390×844 & 360×740), and disables cleanly', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px, 390px and 360px viewports are verified in one deterministic run',
    )
    test.setTimeout(120_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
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
      const navRes = await request.get('/api/globals/navigation?depth=0', { headers: authHeaders })
      expect(navRes.ok()).toBe(true)
      originalNavigation = (await navRes.json()) as Record<string, unknown>

      const courseRes = await request.get(
        '/api/courses?where[_status][equals]=published&limit=1&depth=0',
        { headers: authHeaders },
      )
      if (courseRes.ok()) {
        const courseJson = (await courseRes.json()) as { docs?: Array<{ slug?: string }> }
        if (courseJson.docs?.[0]?.slug) {
          publishedCourseSlug = courseJson.docs[0].slug
        }
      }

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      const enableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: true,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_04_TEST_HEADER,
        },
      })
      expect(enableRes.ok()).toBe(true)

      const page = await ctx.newPage()

      // Helper verifying non-black orange grid pixels reach into the bottom 15% of a canvas
      const countBottomOrangePixels = async (selector: string): Promise<number> =>
        page.evaluate((sel) => {
          const canvas = document.querySelector<HTMLCanvasElement>(sel)
          if (!canvas || canvas.width === 0 || canvas.height === 0) {
            return 0
          }
          const ctx2d = canvas.getContext('2d')
          if (!ctx2d) {
            return 0
          }
          const startY = Math.floor(canvas.height * 0.86)
          const h = Math.max(1, canvas.height - startY)
          const data = ctx2d.getImageData(0, startY, canvas.width, h).data
          let lit = 0
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i]!
            const g = data[i + 1]!
            const b = data[i + 2]!
            if (r >= 24 && r > b + 12 && r >= g) {
              lit += 1
            }
          }
          return lit
        }, selector)

      // ------------------------------------------------------------------
      // 1. Direct open /courses/ (1440px): Zone Hero active, exact label, min-height >= 440,
      //    transparent header at top -> solid on scroll, NO landing class on direct load
      // ------------------------------------------------------------------
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)

      const coursesHero = page.getByTestId('listing-hero')
      await expect(coursesHero).toBeVisible()
      await expect(coursesHero).toHaveAttribute('data-bay-zone-hero', 'true')
      await expect(coursesHero).toHaveAttribute('data-zone-code', 'TRAINING ZONE')
      expect(await coursesHero.getAttribute('data-landing')).toBeNull()
      expect(
        await coursesHero.evaluate((el) => el.classList.contains('bay-zone-hero--landing')),
      ).toBe(false)

      const coursesHeroBox = await coursesHero.boundingBox()
      expect(coursesHeroBox).not.toBeNull()
      expect(coursesHeroBox!.height).toBeGreaterThanOrEqual(440)

      const coursesZoneLabel = page.getByTestId('bay-world-zone-label')
      await expect(coursesZoneLabel).toBeVisible()
      await expect(coursesZoneLabel).toHaveText('TRAINING ZONE · D 450m · 315° NW')

      const coursesCanvas = page.getByTestId('bay-world-zone-hero-canvas')
      await expect(coursesCanvas).toBeVisible()
      await expect(coursesCanvas).toHaveAttribute('aria-hidden', 'true')
      expect(
        await countBottomOrangePixels('[data-testid="bay-world-zone-hero-canvas"]'),
      ).toBeGreaterThan(50)

      // Transparent header at top of dark Zone Hero -> solid after scroll
      const header = page.locator('header.legacy-navbar')
      await expect(header).toHaveAttribute('data-header-state', 'transparent')

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'zone-hero-courses-1440.png'),
          fullPage: false,
        })
      }

      await page.evaluate(() => window.scrollTo(0, 120))
      await expect(header).toHaveAttribute('data-header-state', 'solid')
      await page.evaluate(() => window.scrollTo(0, 0))

      // ------------------------------------------------------------------
      // 2. Direct open /contact/ (1440px): Zone Hero active with CONTROL TOWER label
      // ------------------------------------------------------------------
      await page.goto('/contact/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)

      const contactHero = page.getByTestId('detail-hero')
      await expect(contactHero).toBeVisible()
      await expect(contactHero).toHaveAttribute('data-bay-zone-hero', 'true')
      await expect(contactHero).toHaveAttribute('data-zone-code', 'CONTROL TOWER')
      await expect(page.getByTestId('bay-world-zone-label')).toHaveText(
        'CONTROL TOWER · D 1.2km · 220° SW',
      )
      const contactHeroBox = await contactHero.boundingBox()
      expect(contactHeroBox!.height).toBeGreaterThanOrEqual(440)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'zone-hero-contact-1440.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 3. Course detail page /courses/<slug>/ MUST NOT have Zone Hero
      // ------------------------------------------------------------------
      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      const detailHero = page.getByTestId('detail-hero')
      await expect(detailHero).toBeVisible()
      expect(await detailHero.getAttribute('data-bay-zone-hero')).toBeNull()
      await expect(page.getByTestId('bay-world-zone-hero-canvas')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-zone-label')).toHaveCount(0)

      // ------------------------------------------------------------------
      // 4. Direct open /projects/ -> text visible immediately, NO landing class;
      //    Flight from Homepage (/) to /projects/ -> HAS landing class!
      // ------------------------------------------------------------------
      await page.goto('/projects/', { waitUntil: 'networkidle' })
      const projectsHero = page.getByTestId('projects-hero')
      await expect(projectsHero).toHaveAttribute('data-bay-zone-hero', 'true')
      await expect(projectsHero).toHaveAttribute('data-zone-code', 'MISSION FIELD')
      expect(await projectsHero.getAttribute('data-landing')).toBeNull()
      expect(
        await projectsHero.evaluate((el) => el.classList.contains('bay-zone-hero--landing')),
      ).toBe(false)
      expect(
        await projectsHero
          .locator('.bay-zone-hero-content')
          .evaluate((el) => window.getComputedStyle(el).opacity),
      ).toBe('1')

      // Now navigate from Homepage (/) -> /projects/ via NAV-03 flight
      await page.goto('/', { waitUntil: 'networkidle' })
      const projectsNavLink = page
        .locator('header nav a[href="/projects/"], header nav a[href="/projects"]')
        .first()
      await projectsNavLink.hover()
      await page.waitForTimeout(150)
      await projectsNavLink.click()

      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 5_000 })
      await expect(page).toHaveURL(/\/projects\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })

      const landedProjectsHero = page.getByTestId('projects-hero')
      await expect(landedProjectsHero).toHaveAttribute('data-bay-zone-hero', 'true')
      await expect(landedProjectsHero).toHaveAttribute('data-landing', 'true')
      expect(
        await landedProjectsHero.evaluate((el) => el.classList.contains('bay-zone-hero--landing')),
      ).toBe(true)
      await expect(page.getByTestId('bay-world-zone-label')).toHaveText(
        'MISSION FIELD · D 650m · 40° NE',
      )

      // ------------------------------------------------------------------
      // 5. Fix 2a: Header chip switches from "EN ROUTE" to destination zone name immediately
      //    when flight enters ARRIVAL phase (t >= 0.7), while overlay is still visible
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        document.documentElement.dataset.bayFlightFreezeT = '0.84'
        document.documentElement.dataset.bayFlightFreezePush = '1'
      })
      await page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
        .click()
      await expect(page).toHaveURL(/\/courses\/?$/, { timeout: 15_000 })
      const arrivalOverlay = page.getByTestId('bay-world-flight-overlay')
      await expect(arrivalOverlay).toBeVisible({ timeout: 10_000 })
      await expect(arrivalOverlay).toHaveAttribute('data-flight-phase', 'arrival')

      const chip = page.getByTestId('bay-world-chip')
      await expect(chip).toContainText('TRAINING ZONE')
      await expect(chip).not.toContainText('EN ROUTE')
      expect(await chip.getAttribute('data-en-route')).toBeNull()
      await expect(chip).toHaveAttribute('data-arrived', 'true')

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-1440-arrival-chip.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 6. Fix 2b + Mobile Zone Hero (390×844 & 360×740):
      //    Ground grid reaches bottom edge with zero empty black band
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        delete document.documentElement.dataset.bayFlightFreezeT
        delete document.documentElement.dataset.bayFlightFreezePush
      })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)

      const mobileHeroBox = await page.getByTestId('listing-hero').boundingBox()
      expect(mobileHeroBox).not.toBeNull()
      expect(mobileHeroBox!.height).toBeGreaterThanOrEqual(340)
      expect(
        await countBottomOrangePixels('[data-testid="bay-world-zone-hero-canvas"]'),
      ).toBeGreaterThan(30)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'zone-hero-courses-390.png'),
          fullPage: false,
        })
      }

      // Mid-flight at 390×844 -> verify bottom orange grid coverage & capture flight-390-mid.png
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        document.documentElement.dataset.bayFlightFreezeT = '0.5'
        delete document.documentElement.dataset.bayFlightFreezePush
      })
      await page.getByTestId('mobile-map-btn').click()
      const mobileDialog = page.getByTestId('bay-world-map-dialog')
      await expect(mobileDialog).toBeVisible({ timeout: 10_000 })
      await mobileDialog
        .locator('[data-testid="bay-world-map-mobile-zone"][data-zone-code="TRAINING ZONE"]')
        .click()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
      await page.waitForTimeout(120)
      expect(
        await countBottomOrangePixels('[data-testid="bay-world-flight-canvas"]'),
      ).toBeGreaterThan(50)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-390-mid.png'),
          fullPage: false,
        })
      }

      // Also verify 360×740 tall narrow mobile viewport has full bottom grid coverage
      await page.setViewportSize({ width: 360, height: 740 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => {
        document.documentElement.dataset.bayFlightFreezeT = '0.5'
        delete document.documentElement.dataset.bayFlightFreezePush
      })
      await page.getByTestId('mobile-map-btn').click()
      await expect(mobileDialog).toBeVisible({ timeout: 10_000 })
      await mobileDialog
        .locator('[data-testid="bay-world-map-mobile-zone"][data-zone-code="TRAINING ZONE"]')
        .click()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
      await page.waitForTimeout(120)
      expect(
        await countBottomOrangePixels('[data-testid="bay-world-flight-canvas"]'),
      ).toBeGreaterThan(40)

      await page.evaluate(() => {
        delete document.documentElement.dataset.bayFlightFreezeT
        delete document.documentElement.dataset.bayFlightFreezePush
      })

      // ------------------------------------------------------------------
      // 7. Disable bayWorld -> ZERO Zone Hero, ZERO canvas, ZERO zone label
      // ------------------------------------------------------------------
      const disableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: false,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_04_TEST_HEADER,
        },
      })
      expect(disableRes.ok()).toBe(true)

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      expect(await page.getByTestId('listing-hero').getAttribute('data-bay-zone-hero')).toBeNull()
      await expect(page.getByTestId('bay-world-zone-hero-canvas')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-zone-label')).toHaveCount(0)

      await page.goto('/contact/', { waitUntil: 'networkidle' })
      expect(await page.getByTestId('detail-hero').getAttribute('data-bay-zone-hero')).toBeNull()
      await expect(page.getByTestId('bay-world-zone-hero-canvas')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-zone-label')).toHaveCount(0)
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
      if (admin?.id) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
