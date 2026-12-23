import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/ui-11')
const SHOULD_CAPTURE = process.env.CAPTURE_UI11_SCREENSHOTS === '1'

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

async function installClsObserver(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const win = window as unknown as {
      __ui11Cls: number
      __ui11WindowCls: number
    }
    win.__ui11Cls = 0
    win.__ui11WindowCls = 0
    if (typeof PerformanceObserver === 'undefined') {
      return
    }
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & {
            value?: number
            hadRecentInput?: boolean
          }
          if (!shift.hadRecentInput && typeof shift.value === 'number') {
            win.__ui11Cls += shift.value
            win.__ui11WindowCls += shift.value
          }
        }
      })
      observer.observe({ type: 'layout-shift', buffered: true })
    } catch {
      // Ignore unsupported browser environments
    }
  })
}

async function resetWindowCls(page: Page): Promise<void> {
  await page.evaluate(() => {
    const win = window as unknown as { __ui11WindowCls?: number }
    win.__ui11WindowCls = 0
  })
}

async function readCls(page: Page): Promise<{ total: number; window: number }> {
  return page.evaluate(() => {
    const win = window as unknown as { __ui11Cls?: number; __ui11WindowCls?: number }
    return { total: win.__ui11Cls ?? 0, window: win.__ui11WindowCls ?? 0 }
  })
}

test.describe('UI-11 — Header account icon (guest & member at 1440px and 390px, zero overlap & zero CLS)', () => {
  test('renders guest outline icon & member 28px orange circle avatar cleanly at 1440px and 390px without overlap or CLS', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are verified in one deterministic run',
    )
    test.setTimeout(150_000)

    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const studentEmail = `e2e.ui11.${unique}@example.com`
    const studentPhone = `093${String(Date.now()).slice(-7)}`
    const studentFullName = 'Nguyễn Hoàng An'

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let originalSiteSettings: Record<string, unknown> | null = null
    const baseURL = testInfo.project.use.baseURL

    const ctxGuest = await browser.newContext({
      baseURL,
      viewport: { width: 1440, height: 900 },
    })
    const ctxMember = await browser.newContext({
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

      const [navRes, settingsRes] = await Promise.all([
        request.get('/api/globals/navigation?depth=0', { headers: authHeaders }),
        request.get('/api/globals/site-settings?depth=0', { headers: authHeaders }),
      ])
      expect(navRes.ok()).toBe(true)
      expect(settingsRes.ok()).toBe(true)
      originalNavigation = (await navRes.json()) as Record<string, unknown>
      originalSiteSettings = (await settingsRes.json()) as Record<string, unknown>

      const origFeatures =
        (originalSiteSettings.features as Record<string, unknown> | undefined) ?? {}

      // Enable both BAY World (so header map button is shown) and Student Accounts
      const [enableNavRes, enableAccRes] = await Promise.all([
        request.post('/api/globals/navigation', {
          headers: authHeaders,
          data: {
            bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
            header: TEST_NAV_HEADER,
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

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // ------------------------------------------------------------------
      // 1. GUEST @ 1440x900
      // ------------------------------------------------------------------
      const guestPage = await ctxGuest.newPage()
      await installClsObserver(guestPage)
      // Mark Homepoint toast as already seen so header screenshots are unobstructed
      await guestPage.addInitScript(() => {
        try {
          window.sessionStorage.setItem('bay_world_homepoint_welcomed', '1')
        } catch {
          // Ignore
        }
      })

      await guestPage.goto('/', { waitUntil: 'networkidle' })
      await guestPage.evaluate(() => document.fonts.ready)

      const guestLoginLink = guestPage.getByTestId('header-login-link')
      await expect(guestLoginLink).toBeVisible()
      await expect(guestLoginLink).toHaveAttribute('aria-label', 'Đăng nhập')

      const guestLabel = guestLoginLink.getByTestId('header-account-label')
      await expect(guestLabel).toBeVisible()
      await expect(guestLabel).toHaveText('Đăng nhập')

      const guestIcon = guestLoginLink.getByTestId('header-account-guest-icon')
      await expect(guestIcon).toBeVisible()

      const desktopMapBtn = guestPage.getByTestId('header-map-trigger')
      const desktopSearchBtn = guestPage.getByTestId('header-search-trigger')
      await expect(desktopMapBtn).toBeVisible()

      // Icon matches header map icon size & outline stroke, and sits before "Đăng nhập"
      const [
        guestIconMeta,
        mapIconMeta,
        guestIconBox,
        guestLabelBox,
        guestBtnBox,
        mapBtnBox,
        searchBtnBox,
      ] = await Promise.all([
        guestIcon.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            fill: el.getAttribute('fill'),
            strokeWidth: el.getAttribute('stroke-width'),
          }
        }),
        desktopMapBtn.locator('svg').evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            fill: el.getAttribute('fill'),
            strokeWidth: el.getAttribute('stroke-width'),
          }
        }),
        guestIcon.boundingBox(),
        guestLabel.boundingBox(),
        guestLoginLink.boundingBox(),
        desktopMapBtn.boundingBox(),
        desktopSearchBtn.boundingBox(),
      ])

      expect(guestIconMeta.fill).toBe('none')
      expect(guestIconMeta.strokeWidth).toBe(mapIconMeta.strokeWidth)
      expect(guestIconMeta.width).toBe(mapIconMeta.width)
      expect(guestIconMeta.height).toBe(mapIconMeta.height)
      expect(guestIconBox && guestLabelBox && guestBtnBox && mapBtnBox && searchBtnBox).toBeTruthy()
      expect(guestIconBox!.x + guestIconBox!.width).toBeLessThanOrEqual(guestLabelBox!.x + 1)
      expect(boxesOverlap(guestBtnBox!, mapBtnBox!)).toBe(false)
      expect(boxesOverlap(guestBtnBox!, searchBtnBox!)).toBe(false)
      expect((await readCls(guestPage)).total).toBeLessThan(0.05)

      if (SHOULD_CAPTURE) {
        await guestPage.waitForTimeout(150)
        await guestPage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-guest-1440.png'),
          clip: { x: 0, y: 0, width: 1440, height: 220 },
        })
      }

      // ------------------------------------------------------------------
      // 2. GUEST @ 390x844
      // ------------------------------------------------------------------
      const guestMobilePage = await ctxGuest.newPage()
      await guestMobilePage.setViewportSize({ width: 390, height: 844 })
      await installClsObserver(guestMobilePage)
      await guestMobilePage.addInitScript(() => {
        try {
          window.sessionStorage.setItem('bay_world_homepoint_welcomed', '1')
        } catch {
          // Ignore
        }
      })

      await guestMobilePage.goto('/', { waitUntil: 'networkidle' })
      await guestMobilePage.evaluate(() => document.fonts.ready)

      const mobileGuestLogin = guestMobilePage.getByTestId('header-login-link')
      await expect(mobileGuestLogin).toBeVisible()
      await expect(mobileGuestLogin).toHaveAttribute('aria-label', 'Đăng nhập')
      await expect(mobileGuestLogin.getByTestId('header-account-label')).toBeHidden()

      const mobileGuestIcon = mobileGuestLogin.getByTestId('header-account-guest-icon')
      await expect(mobileGuestIcon).toBeVisible()

      const mobileMapBtn = guestMobilePage.getByTestId('mobile-map-btn')
      const mobileSearchBtn = guestMobilePage.getByTestId('mobile-search-btn')
      const mobileMenuBtn = guestMobilePage.locator('button[aria-label="Mở menu điều hướng"]')
      await expect(mobileMapBtn).toBeVisible()
      await expect(mobileMenuBtn).toBeVisible()

      const [
        mobileGuestIconMeta,
        mobileMapIconMeta,
        mobileGuestBox,
        mobileMapBox,
        mobileMenuBox,
        mobileSearchBox,
      ] = await Promise.all([
        mobileGuestIcon.evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            fill: el.getAttribute('fill'),
            strokeWidth: el.getAttribute('stroke-width'),
          }
        }),
        mobileMapBtn.locator('svg').evaluate((el) => {
          const rect = el.getBoundingClientRect()
          return {
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            fill: el.getAttribute('fill'),
            strokeWidth: el.getAttribute('stroke-width'),
          }
        }),
        mobileGuestLogin.boundingBox(),
        mobileMapBtn.boundingBox(),
        mobileMenuBtn.boundingBox(),
        mobileSearchBtn.boundingBox(),
      ])

      expect(mobileGuestIconMeta.fill).toBe('none')
      expect(mobileGuestIconMeta.strokeWidth).toBe(mobileMapIconMeta.strokeWidth)
      expect(mobileGuestIconMeta.width).toBe(mobileMapIconMeta.width)
      expect(mobileGuestIconMeta.height).toBe(mobileMapIconMeta.height)
      expect(mobileGuestBox && mobileMapBox && mobileMenuBox && mobileSearchBox).toBeTruthy()
      expect(mobileGuestBox!.width).toBeGreaterThanOrEqual(44)
      expect(mobileGuestBox!.height).toBeGreaterThanOrEqual(44)
      expect(boxesOverlap(mobileGuestBox!, mobileMapBox!)).toBe(false)
      expect(boxesOverlap(mobileGuestBox!, mobileMenuBox!)).toBe(false)
      expect(boxesOverlap(mobileGuestBox!, mobileSearchBox!)).toBe(false)

      const guestMobileOverflow = await guestMobilePage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(guestMobileOverflow).toBeLessThanOrEqual(1)
      expect((await readCls(guestMobilePage)).total).toBeLessThan(0.05)

      if (SHOULD_CAPTURE) {
        await guestMobilePage.waitForTimeout(150)
        await guestMobilePage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-guest-390.png'),
          clip: { x: 0, y: 0, width: 390, height: 200 },
        })
      }

      await guestPage.close()
      await guestMobilePage.close()

      // ------------------------------------------------------------------
      // 3. Register real student account in ctxMember -> MEMBER @ 1440x900
      //    Delay /api/student-auth/me slightly to prove ZERO CLS during auth hydration!
      // ------------------------------------------------------------------
      const registerRes = await ctxMember.request.post('/api/student-auth/register', {
        data: {
          fullName: studentFullName,
          email: studentEmail,
          phone: studentPhone,
          password: 'StudentPass123',
          confirmPassword: 'StudentPass123',
          consentConfirmed: true,
        },
      })
      expect(registerRes.ok()).toBe(true)

      const memberPage = await ctxMember.newPage()
      await installClsObserver(memberPage)
      await memberPage.addInitScript(() => {
        try {
          window.sessionStorage.setItem('bay_world_homepoint_welcomed', '1')
        } catch {
          // Ignore
        }
      })

      let releaseAuthResolve!: () => void
      const authGate = new Promise<void>((resolve) => {
        releaseAuthResolve = resolve
      })
      await memberPage.route('**/api/student-auth/me', async (route) => {
        await authGate
        await route.continue()
      })

      await memberPage.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(memberPage.getByTestId('header-map-trigger')).toBeVisible()
      await memberPage.evaluate(() => document.fonts.ready)

      // Capture map & search boxes BEFORE auth state finishes loading and reset CLS window
      const mapBoxBefore = await memberPage.getByTestId('header-map-trigger').boundingBox()
      const searchBoxBefore = await memberPage.getByTestId('header-search-trigger').boundingBox()
      const slotBoxBefore = await memberPage.getByTestId('header-account-slot').boundingBox()
      expect(mapBoxBefore && searchBoxBefore && slotBoxBefore).toBeTruthy()
      await resetWindowCls(memberPage)

      // Release /api/student-auth/me and wait for logged-in trigger
      releaseAuthResolve()
      const memberTrigger = memberPage.getByTestId('header-account-menu-trigger')
      await expect(memberTrigger).toBeVisible({ timeout: 15_000 })
      await expect(memberTrigger).toHaveAttribute('aria-label', `Tài khoản của ${studentFullName}`)
      await expect(memberPage.getByTestId('header-account-guest-icon')).toHaveCount(0)

      const memberAvatar = memberTrigger.getByTestId('header-account-avatar')
      await expect(memberAvatar).toBeVisible()
      await expect(memberAvatar).toHaveText('A')

      const memberLabel = memberTrigger.getByTestId('header-account-label')
      await expect(memberLabel).toBeVisible()
      await expect(memberLabel).toHaveText('Hoàng An')

      const avatarStyle = await memberAvatar.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const cs = window.getComputedStyle(el)
        return {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          backgroundColor: cs.backgroundColor,
          color: cs.color,
          borderRadius: Number.parseFloat(cs.borderRadius),
        }
      })
      expect(avatarStyle.width).toBe(28)
      expect(avatarStyle.height).toBe(28)
      expect(avatarStyle.backgroundColor).toBe('rgb(255, 72, 0)')
      expect(avatarStyle.color).toBe('rgb(255, 255, 255)')
      expect(avatarStyle.borderRadius).toBeGreaterThanOrEqual(14)

      const [memberBtnBox, mapBoxAfter, searchBoxAfter, slotBoxAfter] = await Promise.all([
        memberTrigger.boundingBox(),
        memberPage.getByTestId('header-map-trigger').boundingBox(),
        memberPage.getByTestId('header-search-trigger').boundingBox(),
        memberPage.getByTestId('header-account-slot').boundingBox(),
      ])
      expect(memberBtnBox && mapBoxAfter && searchBoxAfter && slotBoxAfter).toBeTruthy()
      expect(boxesOverlap(memberBtnBox!, mapBoxAfter!)).toBe(false)
      expect(boxesOverlap(memberBtnBox!, searchBoxAfter!)).toBe(false)

      // Zero shift of neighboring header controls & account slot across auth hydration + zero CLS
      expect(Math.abs(mapBoxAfter!.x - mapBoxBefore!.x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(mapBoxAfter!.y - mapBoxBefore!.y)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(searchBoxAfter!.x - searchBoxBefore!.x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(slotBoxAfter!.width - slotBoxBefore!.width)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(slotBoxAfter!.height - slotBoxBefore!.height)).toBeLessThanOrEqual(0.5)
      const memberCls = await readCls(memberPage)
      expect(memberCls.window).toBe(0)
      expect(memberCls.total).toBeLessThan(0.05)

      if (SHOULD_CAPTURE) {
        await memberPage.waitForTimeout(150)
        await memberPage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-member-1440.png'),
          clip: { x: 0, y: 0, width: 1440, height: 220 },
        })
      }

      // ------------------------------------------------------------------
      // 4. MEMBER @ 390x844 (icon-only 28px circle inside >=44x44 target, zero overlap & zero CLS)
      // ------------------------------------------------------------------
      const memberMobilePage = await ctxMember.newPage()
      await memberMobilePage.setViewportSize({ width: 390, height: 844 })
      await installClsObserver(memberMobilePage)
      await memberMobilePage.addInitScript(() => {
        try {
          window.sessionStorage.setItem('bay_world_homepoint_welcomed', '1')
        } catch {
          // Ignore
        }
      })

      let releaseMobileAuth!: () => void
      const mobileAuthGate = new Promise<void>((resolve) => {
        releaseMobileAuth = resolve
      })
      await memberMobilePage.route('**/api/student-auth/me', async (route) => {
        await mobileAuthGate
        await route.continue()
      })

      await memberMobilePage.goto('/', { waitUntil: 'domcontentloaded' })
      await expect(memberMobilePage.getByTestId('mobile-map-btn')).toBeVisible()
      await memberMobilePage.evaluate(() => document.fonts.ready)

      const mobileMapBefore = await memberMobilePage.getByTestId('mobile-map-btn').boundingBox()
      const mobileMenuBefore = await memberMobilePage
        .locator('button[aria-label="Mở menu điều hướng"]')
        .boundingBox()
      const mobileSlotBefore = await memberMobilePage
        .getByTestId('header-account-slot')
        .boundingBox()
      expect(mobileMapBefore && mobileMenuBefore && mobileSlotBefore).toBeTruthy()
      await resetWindowCls(memberMobilePage)

      releaseMobileAuth()
      const mobileMemberTrigger = memberMobilePage.getByTestId('header-account-menu-trigger')
      await expect(mobileMemberTrigger).toBeVisible({ timeout: 15_000 })
      await expect(mobileMemberTrigger).toHaveAttribute(
        'aria-label',
        `Tài khoản của ${studentFullName}`,
      )
      await expect(mobileMemberTrigger.getByTestId('header-account-label')).toBeHidden()
      await expect(mobileMemberTrigger.getByTestId('header-account-chevron')).toBeHidden()

      const mobileAvatar = mobileMemberTrigger.getByTestId('header-account-avatar')
      await expect(mobileAvatar).toBeVisible()
      await expect(mobileAvatar).toHaveText('A')

      const mobileAvatarStyle = await mobileAvatar.evaluate((el) => {
        const rect = el.getBoundingClientRect()
        const cs = window.getComputedStyle(el)
        return {
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          backgroundColor: cs.backgroundColor,
          color: cs.color,
          borderRadius: Number.parseFloat(cs.borderRadius),
        }
      })
      expect(mobileAvatarStyle.width).toBe(28)
      expect(mobileAvatarStyle.height).toBe(28)
      expect(mobileAvatarStyle.backgroundColor).toBe('rgb(255, 72, 0)')
      expect(mobileAvatarStyle.color).toBe('rgb(255, 255, 255)')
      expect(mobileAvatarStyle.borderRadius).toBeGreaterThanOrEqual(14)

      const [mobileMemberBox, mobileMapAfter, mobileMenuAfter, mobileSearchAfter, mobileSlotAfter] =
        await Promise.all([
          mobileMemberTrigger.boundingBox(),
          memberMobilePage.getByTestId('mobile-map-btn').boundingBox(),
          memberMobilePage.locator('button[aria-label="Mở menu điều hướng"]').boundingBox(),
          memberMobilePage.getByTestId('mobile-search-btn').boundingBox(),
          memberMobilePage.getByTestId('header-account-slot').boundingBox(),
        ])
      expect(
        mobileMemberBox &&
          mobileMapAfter &&
          mobileMenuAfter &&
          mobileSearchAfter &&
          mobileSlotAfter,
      ).toBeTruthy()
      expect(mobileMemberBox!.width).toBeGreaterThanOrEqual(44)
      expect(mobileMemberBox!.height).toBeGreaterThanOrEqual(44)
      expect(boxesOverlap(mobileMemberBox!, mobileMapAfter!)).toBe(false)
      expect(boxesOverlap(mobileMemberBox!, mobileMenuAfter!)).toBe(false)
      expect(boxesOverlap(mobileMemberBox!, mobileSearchAfter!)).toBe(false)

      // Zero shift of neighboring mobile controls & account slot across auth hydration + zero CLS
      expect(Math.abs(mobileMapAfter!.x - mobileMapBefore!.x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(mobileMenuAfter!.x - mobileMenuBefore!.x)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(mobileSlotAfter!.width - mobileSlotBefore!.width)).toBeLessThanOrEqual(0.5)
      expect(Math.abs(mobileSlotAfter!.height - mobileSlotBefore!.height)).toBeLessThanOrEqual(0.5)
      const mobileMemberCls = await readCls(memberMobilePage)
      expect(mobileMemberCls.window).toBe(0)
      expect(mobileMemberCls.total).toBeLessThan(0.05)

      const memberMobileOverflow = await memberMobilePage.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(memberMobileOverflow).toBeLessThanOrEqual(1)

      if (SHOULD_CAPTURE) {
        await memberMobilePage.waitForTimeout(150)
        await memberMobilePage.screenshot({
          path: path.join(SCREENSHOT_DIR, 'header-member-390.png'),
          clip: { x: 0, y: 0, width: 390, height: 200 },
        })
      }

      // Clicking mobile avatar opens dropdown cleanly without overflow
      await mobileMemberTrigger.click()
      await expect(memberMobilePage.getByTestId('header-account-menu')).toBeVisible()
      await memberMobilePage.keyboard.press('Escape')
      await expect(memberMobilePage.getByTestId('header-account-menu')).toHaveCount(0)

      await memberPage.close()
      await memberMobilePage.close()
    } finally {
      await ctxGuest.close().catch(() => {})
      await ctxMember.close().catch(() => {})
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
      runHelper(['delete-student', studentEmail])
      if (admin?.id) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
