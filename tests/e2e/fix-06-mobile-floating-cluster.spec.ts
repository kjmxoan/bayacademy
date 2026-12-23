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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/fix-06')
const SHOULD_CAPTURE = process.env.CAPTURE_FIX06_SCREENSHOTS === '1'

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

test.describe('FIX-06 — Unified mobile floating cluster, scroll auto-hide, CTA avoidance & desktop preservation', () => {
  test('unifies mobile floating cluster at 390x844 and 360x740, auto-hides on scroll down, never covers campaign CTA, preserves 1440px minimap, and hides map icon when BAY World is disabled', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 390x844, 360x740, and 1440x900 viewports are tested in a single deterministic run',
    )
    test.setTimeout(150_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let originalCampaignSlot: { id: number; enabled: boolean } | null = null
    let publishedCourseSlug = 'chung-chi-uav-hang-a'
    const baseURL = testInfo.project.use.baseURL

    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 844 },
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

      // Enable BAY World
      const enableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
          header: TEST_NAV_HEADER,
        },
      })
      expect(enableNavRes.ok()).toBe(true)

      // Enable home.campaign slot so we can verify its "Đăng ký" CTA button on mobile
      const slotRes = await request.get(
        '/api/slots?where[key][equals]=home.campaign&limit=1&depth=0',
        { headers: authHeaders },
      )
      expect(slotRes.ok()).toBe(true)
      const slotJson = (await slotRes.json()) as {
        docs?: Array<{ id: number; enabled?: boolean }>
      }
      const campaignSlot = slotJson.docs?.[0]
      expect(campaignSlot).toBeTruthy()
      originalCampaignSlot = {
        id: campaignSlot!.id,
        enabled: Boolean(campaignSlot!.enabled),
      }
      if (!campaignSlot!.enabled) {
        const patchRes = await request.patch(`/api/slots/${campaignSlot!.id}`, {
          headers: authHeaders,
          data: { enabled: true },
        })
        expect(patchRes.ok()).toBe(true)
      }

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

      const page = await ctx.newPage()

      // ------------------------------------------------------------------
      // 1. Mobile 390x844 on `/`: single fixed cluster, 48x48 circular map icon at bottom, 12px gap, 16px inset
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const overflow390 = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow390).toBeLessThanOrEqual(1)

      const cluster = page.getByTestId('floating-cluster')
      const contacts = page.getByTestId('floating-contacts')
      const zaloBtn = page.getByTestId('floating-zalo')
      const mapBtn = page.getByTestId('bay-world-minimap')

      await expect(cluster).toHaveCount(1)
      await expect(cluster).toBeVisible()
      await expect(contacts).toBeVisible()
      await expect(mapBtn).toBeVisible()

      // Confirm exactly ONE fixed floating container on mobile (children are position: static inside it)
      const positioning = await page.evaluate(() => {
        const c = document.querySelector<HTMLElement>('[data-testid="floating-cluster"]')
        const fc = document.querySelector<HTMLElement>('[data-testid="floating-contacts"]')
        const mm = document.querySelector<HTMLElement>('[data-testid="bay-world-minimap"]')
        if (!c || !fc || !mm) return null
        return {
          clusterPosition: window.getComputedStyle(c).position,
          contactsPosition: window.getComputedStyle(fc).position,
          mapPosition: window.getComputedStyle(mm).position,
          contactsInsideCluster: c.contains(fc),
          mapInsideCluster: c.contains(mm),
          mapBorderRadius: window.getComputedStyle(mm).borderRadius,
        }
      })
      expect(positioning).not.toBeNull()
      expect(positioning!.clusterPosition).toBe('fixed')
      expect(positioning!.contactsPosition).toBe('static')
      expect(positioning!.mapPosition).toBe('static')
      expect(positioning!.contactsInsideCluster).toBe(true)
      expect(positioning!.mapInsideCluster).toBe(true)

      // Circular 48x48 map icon button without text bar
      await expect(mapBtn).toHaveAttribute('aria-label', 'Mở bản đồ BAY World')
      await expect(mapBtn.locator('.bay-world-minimap-svg')).toBeHidden()
      await expect(mapBtn.locator('.bay-world-minimap-label')).toBeHidden()
      await expect(mapBtn.locator('.bay-world-minimap-mobile-icon')).toBeVisible()

      const [clusterBox, zaloBox, mapBox] = await Promise.all([
        cluster.boundingBox(),
        zaloBtn.boundingBox(),
        mapBtn.boundingBox(),
      ])
      expect(clusterBox && zaloBox && mapBox).toBeTruthy()
      expect(Math.round(mapBox!.width)).toBe(48)
      expect(Math.round(mapBox!.height)).toBe(48)
      // Map button sits at the bottom of the vertical stack with exact 12px spacing
      expect(mapBox!.y).toBeGreaterThan(zaloBox!.y)
      expect(Math.round(mapBox!.y - (zaloBox!.y + zaloBox!.height))).toBe(12)
      // 16px from right and bottom edges
      expect(Math.round(390 - (clusterBox!.x + clusterBox!.width))).toBe(16)
      expect(Math.round(844 - (clusterBox!.y + clusterBox!.height))).toBe(16)

      if (SHOULD_CAPTURE) {
        // Wait for Homepoint toast (700ms + 1500ms) or capture immediately at initial visible state
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'cluster-390.png'),
          fullPage: false,
        })
      }

      // Clicking circular map button opens BAY World map dialog
      await mapBtn.click()
      const dialog = page.getByTestId('bay-world-map-dialog')
      await expect(dialog).toBeVisible({ timeout: 15_000 })
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()

      // ------------------------------------------------------------------
      // 2. Scroll down > 24px hides cluster; scroll up reveals cluster; idle > 1.2s reveals cluster
      // ------------------------------------------------------------------
      await page.evaluate(() => {
        window.scrollTo({ top: 160, behavior: 'instant' })
      })
      await page.waitForTimeout(80)
      await page.evaluate(() => {
        window.scrollTo({ top: 360, behavior: 'instant' })
      })

      await expect(cluster).toHaveAttribute('data-floating-hidden', 'true')
      await expect(cluster).toHaveAttribute('aria-hidden', 'true')
      await expect(mapBtn).toHaveAttribute('tabindex', '-1')
      await expect(zaloBtn).toHaveAttribute('tabindex', '-1')

      // Wait for the 200ms transform/opacity transition to finish (still well inside the 1.2s idle window)
      await page.waitForTimeout(260)
      const hiddenStyles = await cluster.evaluate((el) => {
        const s = window.getComputedStyle(el)
        return { opacity: Number(s.opacity), pointerEvents: s.pointerEvents }
      })
      expect(hiddenStyles.opacity).toBeLessThanOrEqual(0.05)
      expect(hiddenStyles.pointerEvents).toBe('none')

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'cluster-390-scrolling.png'),
          fullPage: false,
        })
      }

      // Scroll up -> reveals immediately
      await page.evaluate(() => {
        window.scrollTo({ top: 240, behavior: 'instant' })
      })
      await expect(cluster).not.toHaveAttribute('data-floating-hidden', 'true')
      await expect(cluster).not.toHaveAttribute('aria-hidden', 'true')
      await expect(mapBtn).not.toHaveAttribute('tabindex', '-1')

      // Scroll down again, then stop for > 1.2s -> reveals automatically
      await page.evaluate(() => {
        window.scrollTo({ top: 420, behavior: 'instant' })
      })
      await expect(cluster).toHaveAttribute('data-floating-hidden', 'true')
      await page.waitForTimeout(1450)
      await expect(cluster).not.toHaveAttribute('data-floating-hidden', 'true')

      // ------------------------------------------------------------------
      // 3. Campaign "Đăng ký" button is NEVER covered (verified via elementFromPoint at center & right edge)
      // ------------------------------------------------------------------
      const campaignEl = page.getByTestId('home-campaign-block')
      await expect(campaignEl).toBeVisible()
      const firstRegisterBtn = campaignEl.getByTestId('campaign-course-cta').first()
      await expect(firstRegisterBtn).toHaveAttribute('data-floating-avoid', 'true')

      // Frame Campaign block cleanly beneath the 64px header (where Card 1's Đăng ký CTA sits in the lower viewport)
      for (let pass = 0; pass < 2; pass += 1) {
        await page.evaluate(() => {
          const target = document.querySelector<HTMLElement>('[data-testid="home-campaign-block"]')
          if (!target) return
          const y = target.getBoundingClientRect().top + window.scrollY - 64
          window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
        })
        await page.waitForTimeout(180)
      }
      // Let idle timer settle so ONLY the IntersectionObserver CTA-avoid rule (or non-overlap geometry) governs visibility
      await page.waitForTimeout(1350)

      // Check elementFromPoint at exact center of the "Đăng ký" button
      const centerHit390 = await firstRegisterBtn.evaluate((btn) => {
        const rect = btn.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        const rx = rect.right - 14
        const centerEl = document.elementFromPoint(cx, cy)
        const rightEl = document.elementFromPoint(rx, cy)
        return {
          centerInsideBtn: Boolean(centerEl && (centerEl === btn || btn.contains(centerEl))),
          rightInsideBtn: Boolean(rightEl && (rightEl === btn || btn.contains(rightEl))),
          centerTag: centerEl?.tagName ?? null,
          rightTag: rightEl?.tagName ?? null,
        }
      })
      expect(centerHit390.centerInsideBtn).toBe(true)
      expect(centerHit390.rightInsideBtn).toBe(true)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'campaign-390.png'),
          fullPage: false,
        })
      }

      // Explicitly align the "Đăng ký" button directly behind the bottom-right cluster zone
      // and confirm IntersectionObserver temporarily hides the cluster so the CTA stays clickable
      await firstRegisterBtn.evaluate((btn) => {
        const rect = btn.getBoundingClientRect()
        const targetBottom = window.innerHeight - 32
        const nextY = window.scrollY + (rect.bottom - targetBottom)
        window.scrollTo({ top: Math.max(0, nextY), behavior: 'instant' })
      })
      await page.waitForTimeout(1400)
      await expect(cluster).toHaveAttribute('data-floating-hidden', 'true')
      await expect(cluster).toHaveAttribute('data-floating-reason', 'avoid-cta')

      const cornerHit390 = await firstRegisterBtn.evaluate((btn) => {
        const rect = btn.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        const rx = rect.right - 14
        const centerEl = document.elementFromPoint(cx, cy)
        const rightEl = document.elementFromPoint(rx, cy)
        return {
          centerInsideBtn: Boolean(centerEl && (centerEl === btn || btn.contains(centerEl))),
          rightInsideBtn: Boolean(rightEl && (rightEl === btn || btn.contains(rightEl))),
        }
      })
      expect(cornerHit390.centerInsideBtn).toBe(true)
      expect(cornerHit390.rightInsideBtn).toBe(true)

      // Verify clean mode route `/courses/<slug>/` omits the map button from mobile cluster
      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      await expect(page.getByTestId('floating-cluster')).toBeVisible()
      await expect(page.getByTestId('floating-contacts')).toBeVisible()
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)

      // ------------------------------------------------------------------
      // 4. Mobile 360x740 on `/`: same single cluster, scroll hide/show, and uncovered campaign CTA
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 360, height: 740 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const overflow360 = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(overflow360).toBeLessThanOrEqual(1)

      await expect(cluster).toHaveCount(1)
      await expect(mapBtn).toBeVisible()
      const mapBox360 = await mapBtn.boundingBox()
      expect(mapBox360).not.toBeNull()
      expect(Math.round(mapBox360!.width)).toBe(48)
      expect(Math.round(mapBox360!.height)).toBe(48)

      // Scroll down hides, scroll up reveals
      await page.evaluate(() => window.scrollTo({ top: 200, behavior: 'instant' }))
      await page.waitForTimeout(80)
      await page.evaluate(() => window.scrollTo({ top: 380, behavior: 'instant' }))
      await expect(cluster).toHaveAttribute('data-floating-hidden', 'true')

      await page.evaluate(() => window.scrollTo({ top: 260, behavior: 'instant' }))
      await expect(cluster).not.toHaveAttribute('data-floating-hidden', 'true')

      // Campaign CTA at 360x740 center elementFromPoint check
      const campaignBtn360 = page
        .getByTestId('home-campaign-block')
        .getByTestId('campaign-course-cta')
        .first()
      await campaignBtn360.scrollIntoViewIfNeeded()
      await page.waitForTimeout(1350)
      const hit360 = await campaignBtn360.evaluate((btn) => {
        const rect = btn.getBoundingClientRect()
        const cx = rect.left + rect.width / 2
        const cy = rect.top + rect.height / 2
        const el = document.elementFromPoint(cx, cy)
        return Boolean(el && (el === btn || btn.contains(el)))
      })
      expect(hit360).toBe(true)

      // ------------------------------------------------------------------
      // 5. Desktop 1440x900: tactical 168px SVG minimap unchanged, never hides on scroll
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      await expect(mapBtn).toBeVisible()
      await expect(mapBtn.locator('.bay-world-minimap-svg')).toBeVisible()
      await expect(mapBtn.locator('.bay-world-minimap-label')).toBeVisible()
      await expect(mapBtn.locator('.bay-world-minimap-mobile-icon')).toBeHidden()
      await expect(mapBtn).toContainText('BAY WORLD · Mở bản đồ')

      const desktopMapBox = await mapBtn.boundingBox()
      expect(desktopMapBox).not.toBeNull()
      expect(Math.round(desktopMapBox!.width)).toBe(168)

      // Scrolling down on desktop does NOT hide the cluster
      await page.evaluate(() => window.scrollTo({ top: 450, behavior: 'instant' }))
      await page.waitForTimeout(250)
      await expect(cluster).not.toHaveAttribute('data-floating-hidden', 'true')
      await expect(mapBtn).toBeVisible()

      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      await page.waitForTimeout(200)
      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'home-1440.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 6. BAY World disabled -> no map button on mobile or desktop; contacts remain
      // ------------------------------------------------------------------
      const disableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: false, homeLabel: 'HOMEPOINT' },
          header: TEST_NAV_HEADER,
        },
      })
      expect(disableNavRes.ok()).toBe(true)

      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('floating-cluster')).toBeVisible()
      await expect(page.getByTestId('floating-contacts')).toBeVisible()
      await expect(page.getByTestId('bay-world-minimap')).toHaveCount(0)
    } finally {
      await ctx.close().catch(() => {})
      if (adminToken && originalCampaignSlot) {
        await request
          .patch(`/api/slots/${originalCampaignSlot.id}`, {
            headers: { Authorization: `JWT ${adminToken}` },
            data: { enabled: originalCampaignSlot.enabled },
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
