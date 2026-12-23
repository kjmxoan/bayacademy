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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/nav-02')
const SHOULD_CAPTURE = process.env.CAPTURE_NAV02_SCREENSHOTS === '1'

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

const NAV_02_TEST_HEADER = [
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
    url: '/blog/',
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

function boxesOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return !(
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  )
}

test.describe('NAV-02 — BAY World full-screen map dialog, minimap, keyboard shortcut & disabled state', () => {
  test('opens map via header button, M shortcut, and minimap; closes with Esc restoring focus; navigates to /contact/; shows mobile list at 390px; hides cleanly when disabled', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are tested in a single deterministic run',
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

      // Enable BAY World with 6 configured zones
      const enableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: true,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_02_TEST_HEADER,
        },
      })
      expect(enableRes.ok()).toBe(true)

      const page = await ctx.newPage()

      // ------------------------------------------------------------------
      // 1. Desktop 1440px on `/courses/`: chip role fix + minimap + no overlap with FloatingContacts
      // ------------------------------------------------------------------
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      // NAV-01 fix: chip has no role="status" / live region, keeps Vietnamese aria-label
      const chip = page.getByTestId('bay-world-chip')
      await expect(chip).toBeVisible()
      expect(await chip.getAttribute('role')).toBeNull()
      expect(await chip.getAttribute('aria-live')).toBeNull()
      await expect(chip).toHaveAttribute(
        'aria-label',
        'Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone',
      )

      const minimap = page.getByTestId('bay-world-minimap')
      await expect(minimap).toBeVisible()
      await expect(minimap).toContainText('BAY WORLD · Mở bản đồ')
      await expect(minimap.locator('.bay-world-minimap-svg')).toBeVisible()
      await expect(minimap.locator('.bay-world-minimap-mobile-icon')).toBeHidden()

      const minimapBox = await minimap.boundingBox()
      expect(minimapBox).not.toBeNull()
      expect(Math.round(minimapBox!.width)).toBe(168)

      const floatingContacts = page.getByTestId('floating-contacts')
      if ((await floatingContacts.count()) > 0 && (await floatingContacts.isVisible())) {
        const floatingBox = await floatingContacts.boundingBox()
        expect(floatingBox).not.toBeNull()
        expect(boxesOverlap(minimapBox!, floatingBox!)).toBe(false)
      }

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'minimap-1440.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 2. Open map via Header button -> verify SVG, zones, active marker, Esc focus restore
      // ------------------------------------------------------------------
      const headerMapBtn = page.getByTestId('header-map-trigger')
      await expect(headerMapBtn).toBeVisible()
      await expect(headerMapBtn).toHaveAttribute('aria-label', 'Mở bản đồ BAY World')
      await headerMapBtn.click()

      const dialog = page.getByTestId('bay-world-map-dialog')
      await expect(dialog).toBeVisible({ timeout: 15_000 })
      await expect(dialog).toHaveAttribute('role', 'dialog')
      await expect(dialog).toHaveAttribute('aria-modal', 'true')
      await expect(dialog.getByRole('heading', { name: 'BAY World' })).toBeVisible()
      await expect(dialog).toContainText('Bấm một khu vực để bay tới. Phím M để mở hoặc đóng.')

      const closeBtn = dialog.getByTestId('bay-world-map-close')
      await expect(closeBtn).toBeFocused()
      expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')

      // Tactical SVG stage visible with 3 rings, contours, active TRAINING ZONE & arrow marker
      const stage = dialog.getByTestId('bay-world-map-stage')
      await expect(stage).toBeVisible()
      await expect(stage.locator('[data-testid="bay-world-map-ring"]')).toHaveCount(3)
      expect(
        await stage.locator('[data-testid="bay-world-map-contour"]').count(),
      ).toBeGreaterThanOrEqual(5)

      const trainingNode = dialog.locator(
        '[data-testid="bay-world-map-zone"][data-zone-code="TRAINING ZONE"]',
      )
      await expect(trainingNode).toBeVisible()
      await expect(trainingNode).toHaveAttribute('data-active', 'true')

      const currentMarker = dialog.getByTestId('bay-world-map-current-marker')
      await expect(currentMarker).toBeVisible()
      await expect(currentMarker).toHaveAttribute('data-zone-code', 'TRAINING ZONE')

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'map-1440.png'),
          fullPage: false,
        })
      }

      // Escape closes map, unlocks body scroll, and restores focus to header map button
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
      await expect(headerMapBtn).toBeFocused()

      // ------------------------------------------------------------------
      // 3. Keyboard shortcut `M`: ignored inside input & with Ctrl, toggles map otherwise
      // ------------------------------------------------------------------
      await page.keyboard.press('Control+m')
      await expect(dialog).toHaveCount(0)

      const courseSearchInput = page
        .locator('main input[type="search"], main input[name="q"]')
        .first()
      if ((await courseSearchInput.count()) > 0) {
        await courseSearchInput.click()
        await page.keyboard.type('m')
        await expect(dialog).toHaveCount(0)
        await courseSearchInput.evaluate((el) => (el as HTMLElement).blur())
      }

      await page.keyboard.press('m')
      await expect(dialog).toBeVisible()
      await page.keyboard.press('m')
      await expect(dialog).toBeHidden()

      // ------------------------------------------------------------------
      // 4. Open via Minimap -> Esc restores focus -> Open again & click "Liên hệ" -> /contact/
      // ------------------------------------------------------------------
      await minimap.click()
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(minimap).toBeFocused()

      await minimap.click()
      await expect(dialog).toBeVisible()
      const contactZoneBtn = dialog.locator(
        '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
      )
      await expect(contactZoneBtn).toContainText('Liên hệ')
      await contactZoneBtn.click()
      await expect(page).toHaveURL(/\/contact\/?$/, { timeout: 15_000 })
      await expect(dialog).toBeHidden()

      // ------------------------------------------------------------------
      // 5. Minimap hidden on course registration/detail page `/courses/${slug}/`
      // ------------------------------------------------------------------
      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)

      // ------------------------------------------------------------------
      // 6. Mobile 390px (updated in FIX-06): minimap renders as 48x48 circular map icon inside
      //    the unified mobile cluster (mini SVG & text bar hidden, no overlap) & map renders list >= 48px
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(mobileOverflow).toBeLessThanOrEqual(1)

      await expect(minimap).toBeVisible()
      await expect(minimap.locator('.bay-world-minimap-svg')).toBeHidden()
      await expect(minimap.locator('.bay-world-minimap-label')).toBeHidden()
      await expect(minimap.locator('.bay-world-minimap-mobile-icon')).toBeVisible()
      await expect(minimap).toHaveAttribute('aria-label', 'Mở bản đồ BAY World')

      const mobileMinimapBox = await minimap.boundingBox()
      expect(mobileMinimapBox).not.toBeNull()
      if ((await floatingContacts.count()) > 0 && (await floatingContacts.isVisible())) {
        const mobileFloatingBox = await floatingContacts.boundingBox()
        expect(mobileFloatingBox).not.toBeNull()
        expect(boxesOverlap(mobileMinimapBox!, mobileFloatingBox!)).toBe(false)
      }

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'minimap-390.png'),
          fullPage: false,
        })
      }

      const mobileMapBtn = page.getByTestId('mobile-map-btn')
      await expect(mobileMapBtn).toBeVisible()
      await mobileMapBtn.click()
      await expect(dialog).toBeVisible()
      await expect(stage).toBeHidden()

      const mobileZoneBtns = dialog.getByTestId('bay-world-map-mobile-zone')
      const mobileZoneCount = await mobileZoneBtns.count()
      expect(mobileZoneCount).toBe(6)
      for (let i = 0; i < mobileZoneCount; i += 1) {
        const box = await mobileZoneBtns.nth(i).boundingBox()
        expect(box).not.toBeNull()
        expect(box!.height).toBeGreaterThanOrEqual(48)
      }

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'map-390.png'),
          fullPage: false,
        })
      }

      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(mobileMapBtn).toBeFocused()

      // ------------------------------------------------------------------
      // 7. Disable bayWorld -> zero map button, zero minimap, M does nothing
      // ------------------------------------------------------------------
      const disableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: false,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_02_TEST_HEADER,
        },
      })
      expect(disableRes.ok()).toBe(true)

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('header-map-trigger')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
      await page.keyboard.press('m')
      await expect(page.getByTestId('bay-world-map-dialog')).toHaveCount(0)

      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('mobile-map-btn')).toHaveCount(0)
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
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
