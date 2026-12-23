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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/home-02')
const SHOULD_CAPTURE = process.env.CAPTURE_HOME02_SCREENSHOTS === '1'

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

const TEST_NAV_HEADER = [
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

test.describe('HOME-02 — Hero secondary CTA ("Mở bản đồ BAY World" vs "Xem showreel") & mobile toast HUD clearance', () => {
  test('switches hero secondary CTA across auto/showreel/none and BAY World ON/OFF, restores focus on map Esc, and keeps mobile toast clear of top-left HUD', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are tested in a single deterministic run',
    )
    test.setTimeout(150_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let originalHeroSlot: { id: number; heroSecondaryCta: string } | null = null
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

      // Locate home.hero slot and save original heroSecondaryCta
      const heroSlotRes = await request.get(
        '/api/slots?where[key][equals]=home.hero&limit=1&depth=0',
        { headers: authHeaders },
      )
      expect(heroSlotRes.ok()).toBe(true)
      const heroSlotJson = (await heroSlotRes.json()) as {
        docs?: Array<{ id: number; heroSecondaryCta?: string | null }>
      }
      const heroSlot = heroSlotJson.docs?.[0]
      expect(heroSlot).toBeTruthy()
      originalHeroSlot = {
        id: heroSlot!.id,
        heroSecondaryCta: heroSlot!.heroSecondaryCta ?? 'auto',
      }

      // Ensure home.hero starts at 'auto' and BAY World is ON
      await request.patch(`/api/slots/${heroSlot!.id}`, {
        headers: authHeaders,
        data: { heroSecondaryCta: 'auto' },
      })
      const enableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
          header: TEST_NAV_HEADER,
        },
      })
      expect(enableNavRes.ok()).toBe(true)

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // ------------------------------------------------------------------
      // 1. Desktop 1440px (BAY World ON + auto): "Mở bản đồ BAY World", HUD "BAY WORLD · PHÍM M",
      //    opens map dialog, Esc closes and restores focus to hero button
      // ------------------------------------------------------------------
      const page = await ctx.newPage()
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const heroSection = page.locator('section#hero')
      const heroMapBtn = heroSection.getByTestId('hero-map-cta')
      await expect(heroMapBtn).toBeVisible()
      await expect(heroMapBtn).toContainText('Mở bản đồ BAY World')
      await expect(heroMapBtn).toHaveAttribute('aria-haspopup', 'dialog')
      await expect(heroSection.getByRole('button', { name: /Xem showreel/i })).toHaveCount(0)
      await expect(heroSection.getByTestId('hero-fpv-bottom-right')).toHaveText(
        'BAY WORLD · PHÍM M',
      )

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'hero-map-cta-1440.png'),
          fullPage: false,
        })
      }

      // Open BAY World map from hero button -> Esc closes -> focus returns to heroMapBtn
      await heroMapBtn.click()
      const mapDialog = page.getByTestId('bay-world-map-dialog')
      await expect(mapDialog).toBeVisible({ timeout: 15_000 })
      await page.keyboard.press('Escape')
      await expect(mapDialog).toBeHidden()
      await expect(heroMapBtn).toBeFocused()

      // ------------------------------------------------------------------
      // 2. Mobile 390x844 (fresh tab -> fresh sessionStorage): toast does NOT overlap top-left HUD,
      //    then capture clean mobile hero with "Mở bản đồ BAY World"
      // ------------------------------------------------------------------
      const mobilePage = await ctx.newPage()
      await mobilePage.setViewportSize({ width: 390, height: 844 })
      await mobilePage.goto('/', { waitUntil: 'domcontentloaded' })

      const mobileToast = mobilePage.getByTestId('bay-world-homepoint-toast')
      await expect(mobileToast).toBeVisible({ timeout: 5_000 })
      await mobilePage.evaluate(() => document.fonts.ready)
      // Wait briefly for toast enter animation to settle (well inside 1500ms duration)
      await mobilePage.waitForTimeout(260)

      const topLeftHud = mobilePage.getByTestId('hero-fpv-top-left')
      const topRightHud = mobilePage.getByTestId('hero-fpv-top-right')
      const mobileHeroCopy = mobilePage.getByTestId('hero-copy')

      const [toastBox, tlHudBox, trHudBox, copyBox] = await Promise.all([
        mobileToast.boundingBox(),
        topLeftHud.boundingBox(),
        topRightHud.boundingBox(),
        mobileHeroCopy.boundingBox(),
      ])
      expect(toastBox && tlHudBox && trHudBox && copyBox).toBeTruthy()
      expect(boxesOverlap(toastBox!, tlHudBox!)).toBe(false)
      expect(boxesOverlap(toastBox!, trHudBox!)).toBe(false)
      expect(boxesOverlap(toastBox!, copyBox!)).toBe(false)
      expect(toastBox!.y).toBeGreaterThanOrEqual(tlHudBox!.y + tlHudBox!.height - 1)

      if (SHOULD_CAPTURE) {
        await mobilePage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'toast-390.png'),
          fullPage: false,
        })
      }

      // Wait for toast to auto-dismiss cleanly, verify mobile hero map CTA and capture hero-map-cta-390.png
      await expect(mobileToast).toHaveCount(0, { timeout: 5_000 })
      const mobileHeroMapBtn = mobilePage.locator('section#hero').getByTestId('hero-map-cta')
      await expect(mobileHeroMapBtn).toBeVisible()
      await expect(mobileHeroMapBtn).toContainText('Mở bản đồ BAY World')

      const mobileOverflow = await mobilePage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(mobileOverflow).toBeLessThanOrEqual(1)

      if (SHOULD_CAPTURE) {
        await mobilePage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'hero-map-cta-390.png'),
          fullPage: false,
        })
      }

      await mobilePage.close()

      // ------------------------------------------------------------------
      // 3. Admin `/admin/trang-chu`: select "showreel" -> public hero shows "Xem showreel",
      //    then select "none" -> public hero shows neither secondary button
      // ------------------------------------------------------------------
      const adminCookieLogin = await ctx.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminCookieLogin.ok()).toBe(true)

      await page.goto('/admin/trang-chu', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })

      const ctaSelect = page.getByTestId('hero-secondary-cta-select')
      await expect(ctaSelect).toBeVisible()
      await expect(ctaSelect).toHaveValue('auto')

      if (SHOULD_CAPTURE) {
        const heroCard = page.getByTestId('home-block-card-home.hero')
        await heroCard.scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        await heroCard.screenshot({
          path: path.join(SCREENSHOT_DIR, 'admin-hero-secondary-cta.png'),
        })
      }

      // Choose 'showreel' in Admin Homepage Editor
      await ctaSelect.selectOption('showreel')
      await expect(ctaSelect).toHaveValue('showreel')
      await expect(page.getByTestId('hero-media-panel-home.hero')).toContainText(
        'Đã lưu nút phụ của hero',
        { timeout: 15_000 },
      )

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(heroSection.getByTestId('hero-map-cta')).toHaveCount(0)
      await expect(heroSection.getByRole('button', { name: /Xem showreel/i })).toBeVisible()
      await expect(heroSection.getByTestId('hero-fpv-bottom-right')).toHaveText(
        'SHOWREEL BAY ACADEMY',
      )

      // Choose 'none' in Admin Homepage Editor
      await page.goto('/admin/trang-chu', { waitUntil: 'networkidle' })
      await expect(ctaSelect).toHaveValue('showreel')
      await ctaSelect.selectOption('none')
      await expect(page.getByTestId('hero-media-panel-home.hero')).toContainText(
        'Đã lưu nút phụ của hero',
        { timeout: 15_000 },
      )

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(heroSection.getByTestId('hero-map-cta')).toHaveCount(0)
      await expect(heroSection.getByRole('button', { name: /Xem showreel/i })).toHaveCount(0)

      // ------------------------------------------------------------------
      // 4. Restore 'auto' + disable BAY World -> hero falls back to "Xem showreel" as before
      // ------------------------------------------------------------------
      await request.patch(`/api/slots/${heroSlot!.id}`, {
        headers: authHeaders,
        data: { heroSecondaryCta: 'auto' },
      })
      const disableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: false, homeLabel: 'HOMEPOINT' },
          header: TEST_NAV_HEADER,
        },
      })
      expect(disableNavRes.ok()).toBe(true)

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(heroSection.getByTestId('hero-map-cta')).toHaveCount(0)
      await expect(heroSection.getByRole('button', { name: /Xem showreel/i })).toBeVisible()
      await expect(heroSection.getByTestId('hero-fpv-bottom-right')).toHaveText(
        'SHOWREEL BAY ACADEMY',
      )
    } finally {
      await ctx.close().catch(() => {})
      if (adminToken && originalHeroSlot) {
        await request
          .patch(`/api/slots/${originalHeroSlot.id}`, {
            headers: { Authorization: `JWT ${adminToken}` },
            data: { heroSecondaryCta: originalHeroSlot.heroSecondaryCta },
          })
          .catch(() => {})
      }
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
