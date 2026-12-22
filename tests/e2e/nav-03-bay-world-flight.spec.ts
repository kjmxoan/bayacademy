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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/nav-03')
const SHOULD_CAPTURE = process.env.CAPTURE_NAV03_SCREENSHOTS === '1'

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

const NAV_03_TEST_HEADER = [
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

test.describe('NAV-03 — BAY World cross-zone FPV flight transition, HUD, minimap & exclusions', () => {
  test('flies between zones on click and map selection, skips same-zone/detail/Ctrl+click/reduced-motion/disabled, and runs compact 450ms popstate overlay on Back', async ({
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
          header: NAV_03_TEST_HEADER,
        },
      })
      expect(enableRes.ok()).toBe(true)

      const page = await ctx.newPage()

      const installFlightObserver = async () => {
        await page.evaluate(() => {
          const w = window as unknown as {
            __flightEvents?: Array<{ mode: string | null; to: string | null; enRoute: boolean }>
            __flightObserver?: MutationObserver
          }
          w.__flightObserver?.disconnect()
          w.__flightEvents = []
          const record = () => {
            const ov = document.querySelector('[data-testid="bay-world-flight-overlay"]')
            if (ov) {
              const chip = document.querySelector('[data-testid="bay-world-chip"]')
              w.__flightEvents!.push({
                mode: ov.getAttribute('data-flight-mode'),
                to: ov.getAttribute('data-flight-to'),
                enRoute: chip?.getAttribute('data-en-route') === 'true',
              })
            }
          }
          const obs = new MutationObserver(record)
          obs.observe(document.body, { childList: true, subtree: true, attributes: true })
          w.__flightObserver = obs
        })
      }

      const readFlightEvents = async () =>
        page.evaluate(() => {
          const w = window as unknown as {
            __flightEvents?: Array<{ mode: string | null; to: string | null; enRoute: boolean }>
          }
          return w.__flightEvents ?? []
        })

      // ------------------------------------------------------------------
      // 1. Click "Khóa học" from Homepage (/) -> sees flight overlay + EN ROUTE chip -> lands on /courses/
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const chip = page.getByTestId('bay-world-chip')
      await expect(chip).toContainText('HOMEPOINT')
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0)

      await installFlightObserver()
      const coursesHeaderLink = page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
      await coursesHeaderLink.hover()
      await page.waitForTimeout(150)
      await coursesHeaderLink.click()

      // Verify overlay appears with HUD and then cleanly unmounts after landing on /courses/
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 5_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveAttribute(
        'aria-hidden',
        'true',
      )
      await expect(page).toHaveURL(/\/courses\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })
      await expect(chip).toContainText('TRAINING ZONE')

      const homeToCoursesEvents = await readFlightEvents()
      expect(homeToCoursesEvents.some((e) => e.mode === 'flight' && e.to === 'TRAINING ZONE')).toBe(
        true,
      )
      expect(homeToCoursesEvents.some((e) => e.enRoute)).toBe(true)

      // ------------------------------------------------------------------
      // 2. Click a course inside /courses/ (same zone + detail route) -> NO flight overlay
      // ------------------------------------------------------------------
      await installFlightObserver()
      const firstCourseCardLink = page
        .locator('main a[href^="/courses/"]:not([href="/courses/"]):not([href^="/courses/?"])')
        .first()
      await expect(firstCourseCardLink).toBeVisible()
      await firstCourseCardLink.click()
      await expect(page).toHaveURL(/\/courses\/[^/]+\/?$/, { timeout: 15_000 })
      const sameZoneEvents = await readFlightEvents()
      expect(sameZoneEvents).toHaveLength(0)

      // ------------------------------------------------------------------
      // 3. Ctrl+click on cross-zone link -> NO flight overlay
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await installFlightObserver()
      const popupPromise = ctx.waitForEvent('page', { timeout: 5_000 }).catch(() => null)
      await page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
        .click({ modifiers: ['Control'] })
      const popup = await popupPromise
      if (popup) {
        await popup.close().catch(() => {})
      }
      await page.waitForTimeout(250)
      expect(await readFlightEvents()).toHaveLength(0)
      await expect(page).toHaveURL(/\/$/)

      // ------------------------------------------------------------------
      // 4. prefers-reduced-motion: reduce -> NO flight overlay
      // ------------------------------------------------------------------
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await installFlightObserver()
      await page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
        .click()
      await expect(page).toHaveURL(/\/courses\/?$/, { timeout: 15_000 })
      await page.waitForTimeout(200)
      expect(await readFlightEvents()).toHaveLength(0)
      await page.emulateMedia({ reducedMotion: 'no-preference' })

      // ------------------------------------------------------------------
      // 5. Click zone on BAY World Map dialog -> flies via flyTo() to /contact/
      // ------------------------------------------------------------------
      await installFlightObserver()
      await page.getByTestId('header-map-trigger').click()
      const dialog = page.getByTestId('bay-world-map-dialog')
      await expect(dialog).toBeVisible({ timeout: 10_000 })
      const contactZoneBtn = dialog.locator(
        '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
      )
      await contactZoneBtn.click()
      await expect(dialog).toBeHidden()
      await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 5_000 })
      await expect(page).toHaveURL(/\/contact\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })
      await expect(chip).toContainText('CONTROL TOWER')

      const mapFlightEvents = await readFlightEvents()
      expect(mapFlightEvents.some((e) => e.mode === 'flight' && e.to === 'CONTROL TOWER')).toBe(
        true,
      )

      // ------------------------------------------------------------------
      // 6. Browser Back (popstate) from /contact/ -> /courses/ -> compact 450ms popstate overlay
      // ------------------------------------------------------------------
      await installFlightObserver()
      await page.goBack({ waitUntil: 'domcontentloaded' })
      await expect(page).toHaveURL(/\/courses\/?$/, { timeout: 15_000 })
      await expect(page.getByTestId('bay-world-flight-overlay')).toHaveCount(0, { timeout: 10_000 })
      const popstateEvents = await readFlightEvents()
      expect(popstateEvents.some((e) => e.mode === 'popstate' && e.to === 'TRAINING ZONE')).toBe(
        true,
      )

      // ------------------------------------------------------------------
      // 7. Deterministic screenshot captures at fixed progress timestamps
      // ------------------------------------------------------------------
      if (SHOULD_CAPTURE) {
        // 7a. Desktop 1440px TAKEOFF (t = 0.16)
        await page.setViewportSize({ width: 1440, height: 900 })
        await page.goto('/', { waitUntil: 'networkidle' })
        await page.evaluate(() => {
          document.documentElement.dataset.bayFlightFreezeT = '0.16'
          delete document.documentElement.dataset.bayFlightFreezePush
        })
        await page
          .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
          .first()
          .click()
        await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
        await page.waitForTimeout(120)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-1440-takeoff.png'),
          fullPage: false,
        })

        // 7b. Desktop 1440px MID-FLIGHT (t = 0.50)
        await page.goto('/', { waitUntil: 'networkidle' })
        await page.evaluate(() => {
          document.documentElement.dataset.bayFlightFreezeT = '0.5'
          delete document.documentElement.dataset.bayFlightFreezePush
        })
        await page
          .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
          .first()
          .click()
        await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
        await page.waitForTimeout(120)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-1440-mid.png'),
          fullPage: false,
        })

        // 7c. Desktop 1440px ARRIVAL (t = 0.84, with destination /courses/ rendered beneath fading overlay)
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
        await expect(page.getByTestId('bay-world-flight-overlay')).toBeVisible({ timeout: 10_000 })
        await page.waitForTimeout(150)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-1440-arrival.png'),
          fullPage: false,
        })

        // 7d. Mobile 390px MID-FLIGHT (t = 0.50)
        await page.setViewportSize({ width: 390, height: 844 })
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
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'flight-390-mid.png'),
          fullPage: false,
        })

        await page.evaluate(() => {
          delete document.documentElement.dataset.bayFlightFreezeT
          delete document.documentElement.dataset.bayFlightFreezePush
        })
      }

      // ------------------------------------------------------------------
      // 8. Disable bayWorld -> zero flight overlay on cross-route navigation
      // ------------------------------------------------------------------
      const disableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: false,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_03_TEST_HEADER,
        },
      })
      expect(disableRes.ok()).toBe(true)

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await installFlightObserver()
      await page
        .locator('header nav a[href="/courses/"], header nav a[href="/courses"]')
        .first()
        .click()
      await expect(page).toHaveURL(/\/courses\/?$/, { timeout: 15_000 })
      await page.waitForTimeout(200)
      expect(await readFlightEvents()).toHaveLength(0)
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
