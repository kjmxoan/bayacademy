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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/home-01')
const SHOULD_CAPTURE = process.env.CAPTURE_HOME01_SCREENSHOTS === '1'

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

const HOME_01_BAY_WORLD_HEADER = [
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
]

test.describe('HOME-01 — 3 new CMS homepage blocks (campaign, explore, proof), admin ordering, schedule dedupe & minimap footer avoidance', () => {
  test('renders 3 blocks in exact admin order when enabled, deduplicates Hạng A from schedule, hides blocks when disabled, and lifts minimap above footer without overlap at 1440 & 390', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are verified in one deterministic run',
    )
    test.setTimeout(180_000)

    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    const originalSlots = new Map<
      string,
      { id: number; enabled: boolean; displayOrder: number | null; title: string | null }
    >()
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

      // Save original navigation & slots state
      const [navRes, slotsRes] = await Promise.all([
        request.get('/api/globals/navigation?depth=0', { headers: authHeaders }),
        request.get('/api/slots?limit=50&depth=0', { headers: authHeaders }),
      ])
      expect(navRes.ok()).toBe(true)
      expect(slotsRes.ok()).toBe(true)
      originalNavigation = (await navRes.json()) as Record<string, unknown>

      const slotsJson = (await slotsRes.json()) as {
        docs: Array<{
          id: number
          key: string
          enabled: boolean
          displayOrder?: number | null
          title?: string | null
        }>
      }
      for (const s of slotsJson.docs) {
        if (s.key.startsWith('home.')) {
          originalSlots.set(s.key, {
            id: s.id,
            enabled: s.enabled,
            displayOrder: typeof s.displayOrder === 'number' ? s.displayOrder : null,
            title: s.title ?? null,
          })
        }
      }

      const campaignSlot = originalSlots.get('home.campaign')
      const exploreSlot = originalSlots.get('home.explore')
      const proofSlot = originalSlots.get('home.proof')
      expect(campaignSlot).toBeDefined()
      expect(exploreSlot).toBeDefined()
      expect(proofSlot).toBeDefined()

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // Enable BAY World for explore zone tags + minimap footer avoidance checks
      const enableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
          header: HOME_01_BAY_WORLD_HEADER,
        },
      })
      expect(enableNavRes.ok()).toBe(true)

      const page = await ctx.newPage()

      // ------------------------------------------------------------------
      // 1. Default state: all 3 slots OFF -> none rendered on `/`, Hạng A appears in home.schedule
      // ------------------------------------------------------------------
      for (const key of ['home.campaign', 'home.explore', 'home.proof']) {
        const s = originalSlots.get(key)!
        const offRes = await request.patch(`/api/slots/${s.id}`, {
          headers: authHeaders,
          data: { enabled: false },
        })
        expect(offRes.ok()).toBe(true)
      }

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('home-campaign-block')).toHaveCount(0)
      await expect(page.getByTestId('home-explore-block')).toHaveCount(0)
      await expect(page.getByTestId('home-proof-block')).toHaveCount(0)
      // Hạng A class IS listed in schedule when campaign is OFF
      await expect(page.locator('#schedule')).toContainText('Hạng A')

      // ------------------------------------------------------------------
      // 2. Admin `/admin/trang-chu`: enable all 3 slots via toggles, capture admin screenshot,
      //    and test reordering blocks via move-up button
      // ------------------------------------------------------------------
      const adminCookieLogin = await ctx.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(adminCookieLogin.ok()).toBe(true)

      await page.goto('/admin/trang-chu', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('home-block-card-home.campaign')).toBeVisible()
      await expect(page.getByTestId('home-block-card-home.explore')).toBeVisible()
      await expect(page.getByTestId('home-block-card-home.proof')).toBeVisible()

      // Toggle all 3 slots ON right in Admin Trang chủ
      for (const key of ['home.campaign', 'home.explore', 'home.proof']) {
        const toggle = page.getByTestId(`home-block-toggle-${key}`)
        if ((await toggle.getAttribute('aria-checked')) !== 'true') {
          await toggle.click()
          await expect(toggle).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })
        }
      }

      if (SHOULD_CAPTURE) {
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(200)
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'admin-home-slots.png'),
          fullPage: true,
        })
      }

      // ------------------------------------------------------------------
      // 3. Public `/` at 1440px: all 3 blocks appear in exact Admin order, Hạng A deduped from schedule
      // ------------------------------------------------------------------
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const sectionKeys = await page.evaluate(() =>
        Array.from(document.querySelectorAll('main > section[data-slot-key]')).map((el) =>
          el.getAttribute('data-slot-key'),
        ),
      )
      const campIdx = sectionKeys.indexOf('home.campaign')
      const exploreIdx = sectionKeys.indexOf('home.explore')
      const proofIdx = sectionKeys.indexOf('home.proof')
      expect(campIdx).toBe(1) // immediately after home.hero (index 0)
      expect(exploreIdx).toBeGreaterThan(campIdx)
      expect(proofIdx).toBeGreaterThan(exploreIdx)

      // Block 1: Campaign
      const campaignEl = page.getByTestId('home-campaign-block')
      await expect(campaignEl).toBeVisible()
      await expect(campaignEl.getByTestId('campaign-eyebrow')).toHaveText('Đang tuyển sinh')
      await expect(campaignEl.getByTestId('campaign-title')).toHaveText('Chứng chỉ điều khiển UAV')
      await expect(campaignEl.getByTestId('campaign-secondary-cta')).toContainText(
        'So sánh các hạng',
      )
      await expect(campaignEl.getByTestId('campaign-course-card')).toHaveCount(2)
      await expect(campaignEl).toContainText('Hạng A')
      await expect(campaignEl).toContainText('Hạng B')
      await expect(campaignEl).toContainText('Chờ đủ lớp')
      await expect(campaignEl.getByTestId('campaign-footnote')).toContainText(
        'Sát hạch theo quy định hiện hành',
      )

      // Schedule deduplication: Hạng A class MUST NOT repeat in `#schedule` while campaign is ON
      const scheduleEl = page.locator('#schedule')
      if ((await scheduleEl.count()) > 0) {
        await expect(scheduleEl).not.toContainText('Chứng chỉ UAV Hạng A')
      }

      if (SHOULD_CAPTURE) {
        await campaignEl.scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        await campaignEl.screenshot({ path: path.join(SCREENSHOT_DIR, 'campaign-1440.png') })
      }

      // Block 2: Explore (with BAY World ON -> zone tags visible!)
      const exploreEl = page.getByTestId('home-explore-block')
      await expect(exploreEl).toBeVisible()
      await expect(exploreEl.getByTestId('explore-tile')).toHaveCount(4)
      const zoneLabels = await exploreEl.getByTestId('explore-tile-zone').allTextContents()
      expect(zoneLabels).toEqual([
        'TRAINING ZONE · D 450m',
        'MISSION FIELD · D 650m',
        'PILOT NETWORK · D 800m',
        'ORIGIN POINT · D 250m',
      ])

      if (SHOULD_CAPTURE) {
        await exploreEl.scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        await exploreEl.screenshot({ path: path.join(SCREENSHOT_DIR, 'explore-1440.png') })
      }

      // Block 3: Proof (media + quote + instructor linking to /about/)
      const proofEl = page.getByTestId('home-proof-block')
      await expect(proofEl).toBeVisible()
      await expect(proofEl.getByTestId('proof-media-column')).toBeVisible()
      await expect(proofEl.getByTestId('proof-quote-card')).toBeVisible()
      await expect(proofEl.getByTestId('proof-instructor-card')).toBeVisible()
      await expect(proofEl.getByTestId('proof-team-link')).toHaveAttribute('href', '/about/')
      await expect(proofEl.getByTestId('proof-team-link')).toContainText('Gặp đội ngũ →')

      if (SHOULD_CAPTURE) {
        await proofEl.scrollIntoViewIfNeeded()
        await page.waitForTimeout(150)
        await proofEl.screenshot({ path: path.join(SCREENSHOT_DIR, 'proof-1440.png') })
      }

      // ------------------------------------------------------------------
      // 4. Fix 4 (NAV-05): Scroll to footer at 1440px -> minimap lifts above footer, zero overlap!
      // ------------------------------------------------------------------
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(300)

      const minimap = page.getByTestId('bay-world-minimap')
      const footerContact = page.getByTestId('footer-block-contact')
      const footerEl = page.locator('footer#footer')
      await expect(minimap).toBeVisible()
      await expect(footerContact).toBeVisible()

      const [minimapBox1440, contactBox1440, footerBox1440] = await Promise.all([
        minimap.boundingBox(),
        footerContact.boundingBox(),
        footerEl.boundingBox(),
      ])
      expect(minimapBox1440).not.toBeNull()
      expect(contactBox1440).not.toBeNull()
      expect(footerBox1440).not.toBeNull()
      expect(boxesOverlap(minimapBox1440!, contactBox1440!)).toBe(false)
      expect(minimapBox1440!.y + minimapBox1440!.height).toBeLessThanOrEqual(footerBox1440!.y + 2)

      const closingCtaBtn = page.locator('#closing-cta a').first()
      if ((await closingCtaBtn.count()) > 0 && (await closingCtaBtn.isVisible())) {
        const ctaBox = await closingCtaBtn.boundingBox()
        if (ctaBox) {
          expect(boxesOverlap(minimapBox1440!, ctaBox)).toBe(false)
        }
      }

      if (SHOULD_CAPTURE) {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, 'footer-minimap-1440.png'),
          fullPage: false,
        })
      }

      // ------------------------------------------------------------------
      // 5. Mobile 390×844: vertical stacking, zero overflow, minimap does not overlap footer contact
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto('/', { waitUntil: 'networkidle' })
      await page.evaluate(() => document.fonts.ready)

      const mobileOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      expect(mobileOverflow).toBeLessThanOrEqual(1)

      // Campaign mobile cards stacked vertically
      const campCards = campaignEl.getByTestId('campaign-course-card')
      const [c0, c1] = await Promise.all([
        campCards.nth(0).boundingBox(),
        campCards.nth(1).boundingBox(),
      ])
      expect(c0 && c1 && c1.y >= c0.y + c0.height - 2).toBe(true)

      // Proof mobile cards stacked vertically: media -> quote -> instructor
      const [pMedia, pQuote, pInstructor] = await Promise.all([
        proofEl.getByTestId('proof-media-column').boundingBox(),
        proofEl.getByTestId('proof-quote-card').boundingBox(),
        proofEl.getByTestId('proof-instructor-card').boundingBox(),
      ])
      expect(
        pMedia &&
          pQuote &&
          pInstructor &&
          pQuote.y >= pMedia.y + pMedia.height - 2 &&
          pInstructor.y >= pQuote.y + pQuote.height - 2,
      ).toBe(true)

      if (SHOULD_CAPTURE) {
        const captureMobileBlock = async (selector: string, filename: string) => {
          // Two-pass instant scroll prevents content-visibility / smooth-scroll offset drift
          for (let pass = 0; pass < 2; pass += 1) {
            await page.evaluate((sel) => {
              const target = document.querySelector<HTMLElement>(sel)
              if (!target) return
              const y = target.getBoundingClientRect().top + window.scrollY - 64
              window.scrollTo({ top: Math.max(0, y), behavior: 'instant' })
            }, selector)
            await page.waitForTimeout(160)
          }
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, filename),
            fullPage: false,
          })
        }

        await captureMobileBlock('[data-testid="home-campaign-block"]', 'campaign-390.png')
        await captureMobileBlock('[data-testid="home-explore-block"]', 'explore-390.png')
        await captureMobileBlock('[data-testid="home-proof-block"]', 'proof-390.png')
      }

      // Mobile footer minimap avoidance check
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.waitForTimeout(300)
      const [minimapBox390, contactBox390] = await Promise.all([
        minimap.boundingBox(),
        footerContact.boundingBox(),
      ])
      expect(minimapBox390).not.toBeNull()
      expect(contactBox390).not.toBeNull()
      expect(boxesOverlap(minimapBox390!, contactBox390!)).toBe(false)

      // ------------------------------------------------------------------
      // 6. Reorder right in Admin `/admin/trang-chu` (move home.explore above home.courses)
      //    and verify public `/` matches the exact updated Admin order
      // ------------------------------------------------------------------
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/admin/trang-chu', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })

      const moveUpExploreBtn = page.getByTestId('home-block-move-up-home.explore')
      await moveUpExploreBtn.click()
      await expect(page.getByTestId('homepage-editor-notice')).toContainText('thứ tự', {
        timeout: 15_000,
      })

      const adminOrderAfterMove = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-home-block-key]')).map((el) =>
          el.getAttribute('data-home-block-key'),
        ),
      )
      expect(adminOrderAfterMove.indexOf('home.explore')).toBeLessThan(
        adminOrderAfterMove.indexOf('home.courses'),
      )

      await page.goto('/', { waitUntil: 'networkidle' })
      const reorderedKeys = await page.evaluate(() =>
        Array.from(document.querySelectorAll('main > section[data-slot-key]')).map((el) =>
          el.getAttribute('data-slot-key'),
        ),
      )
      expect(reorderedKeys.indexOf('home.explore')).toBeLessThan(
        reorderedKeys.indexOf('home.courses'),
      )

      // ------------------------------------------------------------------
      // 7. Turn BAY World OFF -> explore tiles keep rendering WITHOUT zone tags
      // ------------------------------------------------------------------
      const disableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: false, homeLabel: 'HOMEPOINT' },
          header: HOME_01_BAY_WORLD_HEADER,
        },
      })
      expect(disableNavRes.ok()).toBe(true)

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('home-explore-block')).toBeVisible()
      await expect(page.getByTestId('explore-tile-zone')).toHaveCount(0)

      // ------------------------------------------------------------------
      // 8. Turn the 3 slots OFF -> blocks vanish & Hạng A returns to schedule
      // ------------------------------------------------------------------
      for (const key of ['home.campaign', 'home.explore', 'home.proof']) {
        const s = originalSlots.get(key)!
        const offRes = await request.patch(`/api/slots/${s.id}`, {
          headers: authHeaders,
          data: { enabled: false },
        })
        expect(offRes.ok()).toBe(true)
      }

      await page.goto('/', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('home-campaign-block')).toHaveCount(0)
      await expect(page.getByTestId('home-explore-block')).toHaveCount(0)
      await expect(page.getByTestId('home-proof-block')).toHaveCount(0)
      await expect(page.locator('#schedule')).toContainText('Hạng A')
    } finally {
      await ctx.close().catch(() => {})
      if (adminToken) {
        const authHeaders = { Authorization: `JWT ${adminToken}` }
        for (const [, orig] of originalSlots.entries()) {
          await request
            .patch(`/api/slots/${orig.id}`, {
              headers: authHeaders,
              data: {
                enabled: orig.enabled,
                displayOrder: orig.displayOrder,
                ...(orig.title !== null ? { title: orig.title } : {}),
              },
            })
            .catch(() => {})
        }
        if (originalNavigation) {
          await request
            .post('/api/globals/navigation', {
              headers: authHeaders,
              data: {
                bayWorld: originalNavigation.bayWorld ?? { enabled: false, homeLabel: 'HOMEPOINT' },
                header: originalNavigation.header ?? [],
                footer: originalNavigation.footer ?? [],
              },
            })
            .catch(() => {})
        }
      }
      if (admin?.id) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
