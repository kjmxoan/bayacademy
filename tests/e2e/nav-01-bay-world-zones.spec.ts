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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/nav-01')
const SHOULD_CAPTURE = process.env.CAPTURE_NAV01_SCREENSHOTS === '1'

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

const NAV_01_TEST_HEADER = [
  {
    label: 'Khóa học',
    linkType: 'url',
    url: '/courses/',
    visible: true,
    zoneCode: 'TRAINING ZONE',
    distanceM: 450,
    headingDeg: 315,
    mapLabelSide: 'right',
    children: [
      {
        label: 'Chứng chỉ UAV',
        linkType: 'url',
        url: '/courses/?linh-vuc=chung-chi-uav',
        visible: true,
      },
      {
        label: 'FPV',
        linkType: 'url',
        url: '/courses/?linh-vuc=fpv',
        visible: true,
      },
    ],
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
    mapLabelSide: 'right',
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
    mapLabelSide: 'right',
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
    mapLabelSide: 'right',
    children: [],
  },
]

test.describe('NAV-01 — BAY World zones, header distance chip, tooltips, mobile labels & admin form', () => {
  test('shows accurate BAY World chip on /, /courses/, course detail, /contact/, hides on unmatched routes & small viewports, renders hover/focus/mobile distance labels, and removes all DOM when disabled', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px, 1200px, and 390px viewports are tested in a single deterministic run',
    )
    test.setTimeout(120_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let publishedCourseSlug = 'chung-chi-uav-hang-a'
    let publishedProjectSlug = ''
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
        const slug = courseJson.docs?.[0]?.slug
        if (slug) {
          publishedCourseSlug = slug
        }
      }

      const projectRes = await request.get(
        '/api/projects?where[_status][equals]=published&limit=1&depth=0',
        { headers: authHeaders },
      )
      if (projectRes.ok()) {
        const projectJson = (await projectRes.json()) as { docs?: Array<{ slug?: string }> }
        if (projectJson.docs?.[0]?.slug) {
          publishedProjectSlug = projectJson.docs[0].slug
        }
      }

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // Enable BAY World with all 6 zones
      const enableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: true,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_01_TEST_HEADER,
        },
      })
      expect(enableRes.ok()).toBe(true)

      const page = await ctx.newPage()

      // 1. Desktop 1440px: Homepage `/` -> D 0m HOMEPOINT
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const chip = page.getByTestId('bay-world-chip')
      await expect(chip).toBeVisible()
      await expect(chip).toContainText('D')
      await expect(chip).toContainText('0m')
      await expect(chip).toContainText('HOMEPOINT')
      await expect(chip).toHaveAttribute(
        'aria-label',
        'Khoảng cách từ Homepoint: 0 mét, khu vực Homepoint',
      )

      const chipStyles = await chip.evaluate((el) => {
        const chipCs = window.getComputedStyle(el)
        const dEl = el.querySelector('.bay-world-chip-d')
        const dCs = dEl ? window.getComputedStyle(dEl) : null
        return {
          fontFamily: chipCs.fontFamily.toLowerCase(),
          borderTopColor: chipCs.borderTopColor,
          dColor: dCs?.color ?? '',
        }
      })
      expect(chipStyles.fontFamily).toContain('jetbrains mono')
      expect(chipStyles.dColor).toBe('rgb(255, 72, 0)')

      const homeOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(homeOverflow).toBeLessThanOrEqual(1)

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-1440-home.png'),
          clip: { x: 0, y: 0, width: 1440, height: 360 },
        })
      }

      // 2. Desktop 1440px: `/courses/` -> D 450m TRAINING ZONE + hover & focus tooltip (no CLS)
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      await expect(chip).toBeVisible()
      await expect(chip).toContainText('450m')
      await expect(chip).toContainText('TRAINING ZONE')
      await expect(chip).toHaveAttribute(
        'aria-label',
        'Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone',
      )

      const header = page.locator('header').first()
      const headerHeightBefore = await header.evaluate((el) => el.getBoundingClientRect().height)

      const primaryNav = header.getByRole('navigation', { name: 'Điều hướng chính' })
      const projectsItem = primaryNav.locator('li', { hasText: 'Dự án thực tế' }).first()
      const projectsLink = projectsItem.getByRole('link', { name: 'Dự án thực tế', exact: true })
      const projectsTooltip = projectsItem.getByTestId('nav-item-zone-tooltip')

      await expect(projectsTooltip).toBeHidden()
      await projectsLink.hover()
      await expect(projectsTooltip).toBeVisible()
      await expect(projectsTooltip).toHaveText('D 650m')

      const tooltipStyles = await projectsTooltip.evaluate((el) => {
        const cs = window.getComputedStyle(el)
        return {
          color: cs.color,
          backgroundColor: cs.backgroundColor,
          position: cs.position,
        }
      })
      expect(tooltipStyles.color).toBe('rgb(255, 72, 0)')
      expect(tooltipStyles.backgroundColor).toBe('rgb(0, 0, 0)')
      expect(tooltipStyles.position).toBe('absolute')

      const headerHeightAfterHover = await header.evaluate(
        (el) => el.getBoundingClientRect().height,
      )
      expect(Math.abs(headerHeightAfterHover - headerHeightBefore)).toBeLessThanOrEqual(0.5)

      if (SHOULD_CAPTURE) {
        await page.waitForTimeout(250)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-1440-courses-hover.png'),
          clip: { x: 0, y: 0, width: 1440, height: 360 },
        })
      }

      // Keyboard focus on "Liên hệ" also reveals tooltip "D 1.2km"
      const contactItem = primaryNav.locator('li', { hasText: 'Liên hệ' }).first()
      const contactLink = contactItem.getByRole('link', { name: 'Liên hệ', exact: true })
      const contactTooltip = contactItem.getByTestId('nav-item-zone-tooltip')
      await contactLink.focus()
      await expect(contactTooltip).toBeVisible()
      await expect(contactTooltip).toHaveText('D 1.2km')

      // 3a. Non-clean detail route `/projects/<slug>/` -> longest prefix match -> D 650m MISSION FIELD
      if (publishedProjectSlug) {
        await page.goto(`/projects/${publishedProjectSlug}/`, { waitUntil: 'networkidle' })
        await expect(chip).toBeVisible()
        await expect(chip).toContainText('650m')
        await expect(chip).toContainText('MISSION FIELD')
      }

      // 3b. Course detail `/courses/${publishedCourseSlug}/` -> NAV-05 clean transactional mode hides chip D
      await page.goto(`/courses/${publishedCourseSlug}/`, { waitUntil: 'networkidle' })
      await expect(chip).toHaveCount(0)

      // 4. `/contact/` -> D 1.2km CONTROL TOWER
      await page.goto('/contact/', { waitUntil: 'networkidle' })
      await expect(chip).toBeVisible()
      await expect(chip).toContainText('1.2km')
      await expect(chip).toContainText('CONTROL TOWER')
      await expect(chip).toHaveAttribute(
        'aria-label',
        'Khoảng cách từ Homepoint: 1200 mét, khu vực Control Tower',
      )

      // 5. Unmatched route `/search/` -> chip hidden
      await page.goto('/search/', { waitUntil: 'networkidle' })
      await expect(chip).toHaveCount(0)

      // 6. Below 1260px (1200px): hides zone name, keeps "D 450m"
      await page.setViewportSize({ width: 1200, height: 800 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await expect(chip).toBeVisible()
      await expect(chip.locator('.bay-world-chip-dist')).toBeVisible()
      await expect(chip.locator('.bay-world-chip-zone')).toBeHidden()

      // 7. Below 560px (390px): hides chip completely; mobile drawer shows D labels next to menu items
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await expect(chip).toBeHidden()

      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(mobileOverflow).toBeLessThanOrEqual(1)

      await page.getByRole('button', { name: 'Mở menu điều hướng' }).click()
      const drawer = page.locator('#mobile-nav-drawer')
      await expect(drawer).toBeVisible()
      const mobileBadges = drawer.getByTestId('mobile-nav-zone-distance')
      await expect(mobileBadges).toHaveCount(5)
      await expect(mobileBadges.nth(0)).toHaveText('D 450m')
      await expect(mobileBadges.nth(1)).toHaveText('D 650m')
      await expect(mobileBadges.nth(2)).toHaveText('D 800m')
      await expect(mobileBadges.nth(3)).toHaveText('D 250m')
      await expect(mobileBadges.nth(4)).toHaveText('D 1.2km')

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-390.png'),
          fullPage: false,
        })
      }
      await page.keyboard.press('Escape')

      // 8. Admin Navigation editor shows BAY World settings & collapsible zone form on level-1 item
      const adminLoginRes = await ctx.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(adminLoginRes.ok()).toBe(true)

      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/admin/globals/navigation', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('nav-bay-world-settings')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('nav-bay-world-enabled-checkbox')).toBeChecked()
      await expect(page.getByTestId('nav-bay-world-home-label-input')).toHaveValue('HOMEPOINT')

      // Select "Khóa học" level-1 item -> collapsible zone panel open with TRAINING ZONE / 450 / 315 / right
      await page
        .getByTestId('nav-header-row-level1')
        .filter({ hasText: 'Khóa học' })
        .first()
        .click()
      const zonePanel = page.getByTestId('nav-inspector-bay-world-zone')
      await expect(zonePanel).toBeVisible()
      await expect(page.getByTestId('nav-inspector-zone-code')).toHaveValue('TRAINING ZONE')
      await expect(page.getByTestId('nav-inspector-zone-distance')).toHaveValue('450')
      await expect(page.getByTestId('nav-inspector-zone-heading')).toHaveValue('315')
      await expect(page.getByTestId('nav-inspector-zone-side')).toHaveValue('right')

      if (SHOULD_CAPTURE) {
        await page.setViewportSize({ width: 1440, height: 1120 })
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(200)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'admin-navigation-zone.png'),
          fullPage: true,
        })
        await page.setViewportSize({ width: 1440, height: 900 })
      }

      // Level-2 child item MUST NOT show BAY World zone fields
      await page.getByTestId('nav-header-row-level2').first().click()
      await expect(page.getByTestId('nav-inspector-bay-world-zone')).toHaveCount(0)

      // 9. Disable bayWorld -> zero chip, zero tooltip, zero mobile distance labels
      const disableRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: {
            enabled: false,
            homeLabel: 'HOMEPOINT',
          },
          header: NAV_01_TEST_HEADER,
        },
      })
      expect(disableRes.ok()).toBe(true)

      await page.setViewportSize({ width: 1440, height: 900 })
      for (const route of ['/', '/courses/', '/contact/']) {
        await page.goto(route, { waitUntil: 'networkidle' })
        await expect(page.getByTestId('bay-world-chip')).toHaveCount(0)
        await expect(page.getByTestId('nav-item-zone-tooltip')).toHaveCount(0)
      }

      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/courses/', { waitUntil: 'networkidle' })
      await page.getByRole('button', { name: 'Mở menu điều hướng' }).click()
      await expect(page.locator('#mobile-nav-drawer')).toBeVisible()
      await expect(
        page.locator('#mobile-nav-drawer').getByTestId('mobile-nav-zone-distance'),
      ).toHaveCount(0)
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
