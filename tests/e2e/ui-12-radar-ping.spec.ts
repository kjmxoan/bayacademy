import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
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
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/ui-12')
const SHOULD_CAPTURE = process.env.CAPTURE_UI12_SCREENSHOTS === '1'

const UI_12_TEST_HEADER = [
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

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseHelperJson<T>(output: string): T {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as T
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Unable to allocate TCP port')))
        return
      }
      const { port } = address
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

function cloneNextBuildForIsolatedServer(destDirName: string): string {
  const srcRoot = path.resolve(process.cwd(), '.next')
  const destRoot = path.resolve(process.cwd(), destDirName)
  fs.rmSync(destRoot, { recursive: true, force: true })
  fs.mkdirSync(destRoot, { recursive: true })

  const excludedTopLevel = new Set(['cache', 'standalone', 'dev', 'types', 'diagnostics', 'trace'])
  for (const entry of fs.readdirSync(srcRoot, { withFileTypes: true })) {
    if (excludedTopLevel.has(entry.name)) {
      continue
    }
    const srcPath = path.join(srcRoot, entry.name)
    const destPath = path.join(destRoot, entry.name)
    if (entry.name === 'node_modules' || entry.name === 'static') {
      fs.symlinkSync(srcPath, destPath, process.platform === 'win32' ? 'junction' : 'dir')
      continue
    }
    fs.cpSync(srcPath, destPath, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (srcItem) => {
        const rel = path.relative(srcRoot, srcItem).split(path.sep).join('/')
        return !(rel === 'server/route-cache' || rel.startsWith('server/route-cache/'))
      },
    })
  }

  const requiredFilesPath = path.join(destRoot, 'required-server-files.json')
  if (fs.existsSync(requiredFilesPath)) {
    const parsed = JSON.parse(fs.readFileSync(requiredFilesPath, 'utf8')) as {
      config?: { distDir?: string }
    }
    if (parsed.config) {
      parsed.config.distDir = destDirName
      fs.writeFileSync(requiredFilesPath, JSON.stringify(parsed))
    }
  }
  return destRoot
}

async function waitForHealth(baseUrl: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no response'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`)
      if (res.status === 200) {
        return
      }
      lastError = `HTTP ${res.status}`
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health (${lastError})`)
}

test.describe('UI-12 — BAY World radar ping animation, hover radial, reduced motion & 3 small fixes', () => {
  test('verifies map & minimap radar ping, reduced-motion disable, hover/focus radial active class, admin hero CTA label, login subtitle with Google on/off, and captures UI-12 media', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit desktop & capture flow verified in a single deterministic run',
    )
    test.setTimeout(180_000)

    const admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalNavigation: Record<string, unknown> | null = null
    let originalSiteSettings: Record<string, unknown> | null = null
    let originalHeroSlot: { id: number; heroSecondaryCta: string | null } | null = null

    let googleAppChild: ChildProcess | null = null
    let googleDistAbsPath: string | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(adminToken).toBeTruthy()
      const authHeaders = { Authorization: `JWT ${adminToken}` }

      const [navRes, settingsRes, slotsRes] = await Promise.all([
        request.get('/api/globals/navigation?depth=0', { headers: authHeaders }),
        request.get('/api/globals/site-settings?depth=0', { headers: authHeaders }),
        request.get('/api/slots?where[key][equals]=home.hero&limit=1&depth=0', {
          headers: authHeaders,
        }),
      ])
      expect(navRes.ok()).toBe(true)
      expect(settingsRes.ok()).toBe(true)
      expect(slotsRes.ok()).toBe(true)

      originalNavigation = (await navRes.json()) as Record<string, unknown>
      originalSiteSettings = (await settingsRes.json()) as Record<string, unknown>
      const origFeatures =
        (originalSiteSettings.features as Record<string, unknown> | undefined) ?? {}
      const slotsJson = (await slotsRes.json()) as {
        docs?: Array<{ id: number; heroSecondaryCta?: string | null }>
      }
      const heroSlot = slotsJson.docs?.[0]
      if (heroSlot) {
        originalHeroSlot = {
          id: heroSlot.id,
          heroSecondaryCta: heroSlot.heroSecondaryCta ?? 'auto',
        }
        await request.patch(`/api/slots/${heroSlot.id}`, {
          headers: authHeaders,
          data: { heroSecondaryCta: 'auto' },
        })
      }

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // Enable BAY World with 5 zones around HOMEPOINT
      const enableNavRes = await request.post('/api/globals/navigation', {
        headers: authHeaders,
        data: {
          bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
          header: UI_12_TEST_HEADER,
        },
      })
      expect(enableNavRes.ok()).toBe(true)

      const ctx = await browser.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
      })

      try {
        const page = await ctx.newPage()

        // ------------------------------------------------------------------
        // 1. Minimap radar ping (8s cycle, opacity max 0.35, aria-hidden)
        // ------------------------------------------------------------------
        await page.goto('/courses/', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)

        const minimap = page.getByTestId('bay-world-minimap')
        await expect(minimap).toBeVisible()
        const minimapPing = minimap.getByTestId('bay-world-minimap-ping')
        await expect(minimapPing).toHaveCount(1)
        await expect(minimapPing).toHaveAttribute('aria-hidden', 'true')

        const minimapPingStyle = await minimapPing.evaluate((el) => {
          const cs = window.getComputedStyle(el)
          return {
            animationName: cs.animationName,
            animationDuration: cs.animationDuration,
            vectorEffect: cs.vectorEffect,
          }
        })
        expect(minimapPingStyle.animationName).toBe('bay-world-minimap-ping')
        expect(minimapPingStyle.animationDuration).toBe('8s')
        expect(minimapPingStyle.vectorEffect).toBe('non-scaling-stroke')

        if (SHOULD_CAPTURE) {
          // Seek minimap ping to mid-expansion (~950ms of the 2.4s active sweep) for crisp capture
          await minimapPing.evaluate((el) => {
            for (const anim of el.getAnimations()) {
              anim.pause()
              anim.currentTime = 950
            }
          })
          await minimap.screenshot({
            path: path.join(SCREENSHOT_DIR, 'minimap-ping.png'),
          })
          await minimapPing.evaluate((el) => {
            for (const anim of el.getAnimations()) {
              anim.play()
            }
          })
        }

        // ------------------------------------------------------------------
        // 2. Open big BAY World map dialog -> radar ping animation & center alignment
        // ------------------------------------------------------------------
        await page.getByTestId('header-map-trigger').click()
        const dialog = page.getByTestId('bay-world-map-dialog')
        await expect(dialog).toBeVisible({ timeout: 15_000 })

        const mapPing = dialog.getByTestId('bay-world-map-ping')
        await expect(mapPing).toHaveCount(1)
        await expect(mapPing).toHaveAttribute('aria-hidden', 'true')

        const mapPingStyle = await mapPing.evaluate((el) => {
          const cs = window.getComputedStyle(el)
          return {
            animationName: cs.animationName,
            animationDuration: cs.animationDuration,
            vectorEffect: cs.vectorEffect,
          }
        })
        expect(mapPingStyle.animationName).toBe('bay-world-radar-ping')
        expect(mapPingStyle.animationDuration).toBe('3.5s')
        expect(mapPingStyle.vectorEffect).toBe('non-scaling-stroke')

        // Verify ping expands symmetrically from Homepoint center & diamonds carry ordered --ping-delay
        const geometry = await dialog.evaluate(() => {
          const pingEl = document.querySelector<SVGCircleElement>(
            '[data-testid="bay-world-map-ping"]',
          )!
          const homeEl = document.querySelector<HTMLElement>(
            '[data-testid="bay-world-map-zone"][data-zone-code="HOMEPOINT"]',
          )!
          const originEl = document.querySelector<HTMLElement>(
            '[data-testid="bay-world-map-zone"][data-zone-code="ORIGIN POINT"]',
          )!
          const controlEl = document.querySelector<HTMLElement>(
            '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
          )!

          for (const anim of pingEl.getAnimations()) {
            anim.pause()
            anim.currentTime = 1100
          }
          const pingRect = pingEl.getBoundingClientRect()
          const homeRect = homeEl.getBoundingClientRect()
          for (const anim of pingEl.getAnimations()) {
            anim.play()
          }

          return {
            pingCenterX: pingRect.left + pingRect.width / 2,
            pingCenterY: pingRect.top + pingRect.height / 2,
            pingWidth: pingRect.width,
            homeCenterX: homeRect.left + homeRect.width / 2,
            homeCenterY: homeRect.top + homeRect.height / 2,
            originDelay: originEl.style.getPropertyValue('--ping-delay'),
            controlDelay: controlEl.style.getPropertyValue('--ping-delay'),
          }
        })
        expect(geometry.pingWidth).toBeGreaterThan(80)
        expect(Math.abs(geometry.pingCenterX - geometry.homeCenterX)).toBeLessThanOrEqual(4)
        expect(Math.abs(geometry.pingCenterY - geometry.homeCenterY)).toBeLessThanOrEqual(4)
        expect(parseFloat(geometry.originDelay)).toBeGreaterThan(0)
        expect(parseFloat(geometry.controlDelay)).toBeGreaterThan(parseFloat(geometry.originDelay))

        if (SHOULD_CAPTURE) {
          // Seek all map animations to t=1128ms (wave mid-map + MISSION FIELD diamond at peak orange catch-wave glow)
          await dialog.evaluate(() => {
            for (const anim of document.getAnimations()) {
              anim.pause()
              anim.currentTime = 1128
            }
          })
          await page.waitForTimeout(80)
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'map-ping-1440.png'),
            fullPage: false,
          })
          await dialog.evaluate(() => {
            for (const anim of document.getAnimations()) {
              anim.play()
            }
          })
        }

        // ------------------------------------------------------------------
        // 3. Hover zone (both node & label) -> matching radial gets class `active` & runs dash flow
        // ------------------------------------------------------------------
        const controlZoneBtn = dialog.locator(
          '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
        )
        const controlRadial = dialog.locator(
          '[data-testid="bay-world-map-radial"][data-zone-code="CONTROL TOWER"]',
        )
        const trainingRadial = dialog.locator(
          '[data-testid="bay-world-map-radial"][data-zone-code="TRAINING ZONE"]',
        )

        await expect(controlRadial).not.toHaveClass(/\bactive\b/)
        await controlZoneBtn.locator('.bay-world-map-node-label').hover()
        await expect(controlRadial).toHaveClass(/\bactive\b/)
        await expect(trainingRadial).not.toHaveClass(/\bactive\b/)

        await expect(controlRadial).toHaveCSS('stroke', 'rgb(255, 72, 0)')
        await expect(controlRadial).toHaveCSS('animation-name', 'bay-world-radial-flow')
        await expect(controlRadial).toHaveCSS('animation-duration', '1.2s')
        await expect(controlZoneBtn.locator('.bay-world-map-node-label')).toHaveCSS(
          'border-top-color',
          'rgb(255, 72, 0)',
        )

        if (SHOULD_CAPTURE) {
          await page.waitForTimeout(120)
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'map-hover-zone-1440.png'),
            fullPage: false,
          })
        }

        // Leaving hover resets radial back to inactive
        await page.mouse.move(10, 10)
        await expect(controlRadial).not.toHaveClass(/\bactive\b/)

        // ------------------------------------------------------------------
        // 4. Emulate prefers-reduced-motion: reduce -> animation-name is none, hover still colors line
        // ------------------------------------------------------------------
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await expect(mapPing).toHaveCSS('animation-name', 'none')
        await expect(minimapPing).toHaveCSS('animation-name', 'none')

        await controlZoneBtn.hover()
        await expect(controlRadial).toHaveClass(/\bactive\b/)
        await expect(controlRadial).toHaveCSS('stroke', 'rgb(255, 72, 0)')
        await expect(controlRadial).toHaveCSS('animation-name', 'none')

        await page.mouse.move(10, 10)
        await page.emulateMedia({ reducedMotion: 'no-preference' })
        await page.keyboard.press('Escape')
        await expect(dialog).toBeHidden()

        // ------------------------------------------------------------------
        // 5. Fix 5a: Admin > Trình chỉnh Trang chủ > "Nút phụ của hero" shows full "Tự động (khuyên dùng)"
        // ------------------------------------------------------------------
        const adminCookieLogin = await ctx.request.post('/api/users/login', {
          data: { email: admin.email, password: admin.password },
        })
        expect(adminCookieLogin.ok()).toBe(true)

        await page.goto('/admin/trang-chu', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })

        const ctaSelect = page.getByTestId('hero-secondary-cta-select')
        await expect(ctaSelect).toBeVisible()
        await expect(ctaSelect).toHaveValue('auto')

        const selectMetrics = await ctaSelect.evaluate((el) => {
          const select = el as HTMLSelectElement
          const selectedText = select.options[select.selectedIndex]?.text ?? ''
          const cs = window.getComputedStyle(select)
          const canvas = document.createElement('canvas')
          const ctx2d = canvas.getContext('2d')!
          ctx2d.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
          const textWidth = ctx2d.measureText(selectedText).width
          const innerWidth =
            select.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
          return { selectedText, textWidth, innerWidth }
        })
        expect(selectMetrics.selectedText).toBe('Tự động (khuyên dùng)')
        expect(selectMetrics.innerWidth).toBeGreaterThan(selectMetrics.textWidth)

        const ctaDesc = page.getByTestId('hero-secondary-cta-description')
        await expect(ctaDesc).toBeVisible()
        await expect(ctaDesc).toContainText('BAY World')
        await expect(ctaDesc).toContainText('Xem showreel')

        if (SHOULD_CAPTURE) {
          const heroCard = page.getByTestId('home-block-card-home.hero')
          await heroCard.scrollIntoViewIfNeeded()
          await page.waitForTimeout(150)
          await heroCard.screenshot({
            path: path.join(SCREENSHOT_DIR, 'admin-hero-cta-label.png'),
          })
        }

        // ------------------------------------------------------------------
        // 6. Fix 5b (Google OFF): /login/ keeps original email-and-password subtitle
        // ------------------------------------------------------------------
        await request.post('/api/globals/site-settings', {
          headers: authHeaders,
          data: {
            features: {
              ...origFeatures,
              store: origFeatures.store === true,
              onlinePayment: origFeatures.onlinePayment === true,
              accounts: true,
              googleLogin: false,
            },
          },
        })
        await page.goto('/login/', { waitUntil: 'networkidle' })
        await expect(page.getByTestId('google-auth-btn')).toHaveCount(0)
        await expect(page.getByTestId('login-page-subtitle')).toHaveText(
          'Đăng nhập bằng email và mật khẩu để truy cập trang Tài khoản của tôi.',
        )
      } finally {
        await ctx.close().catch(() => {})
      }

      // ------------------------------------------------------------------
      // 7. Capture short WebM video of live radar ping + hover (< 1 MB)
      // ------------------------------------------------------------------
      if (SHOULD_CAPTURE) {
        const tmpVideoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ui12-video-'))
        const videoCtx = await browser.newContext({
          baseURL,
          viewport: { width: 1024, height: 680 },
          recordVideo: { dir: tmpVideoDir, size: { width: 1024, height: 680 } },
        })
        try {
          const vPage = await videoCtx.newPage()
          await vPage.goto('/courses/', { waitUntil: 'networkidle' })
          await vPage.getByTestId('header-map-trigger').click()
          const vDialog = vPage.getByTestId('bay-world-map-dialog')
          await expect(vDialog).toBeVisible({ timeout: 15_000 })
          // Let 1+ full 3.5s radar ping cycle play cleanly
          await vPage.waitForTimeout(3700)
          // Hover CONTROL TOWER to show marching orange dashed line
          await vDialog
            .locator('[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]')
            .locator('.bay-world-map-node-label')
            .hover()
          await vPage.waitForTimeout(1500)
          const videoHandle = vPage.video()
          await videoCtx.close()
          const recordedPath = await videoHandle?.path()
          expect(recordedPath).toBeTruthy()
          const destWebm = path.join(SCREENSHOT_DIR, 'map-ping.webm')
          fs.copyFileSync(recordedPath!, destWebm)
          const sizeBytes = fs.statSync(destWebm).size
          expect(sizeBytes).toBeGreaterThan(10_000)
          expect(sizeBytes).toBeLessThan(1024 * 1024)
        } finally {
          await videoCtx.close().catch(() => {})
          fs.rmSync(tmpVideoDir, { recursive: true, force: true })
        }
      }

      // ------------------------------------------------------------------
      // 8. Fix 5b & 5c (Google ON): /login/ displays new subtitle when Google button is shown
      // ------------------------------------------------------------------
      const googlePort = await allocateFreePort()
      const googleBaseUrl = `http://127.0.0.1:${googlePort}`
      const distDirName = `.next-e2e-ui12-${process.pid}-${Date.now()}`
      const hasProdBuild = fs.existsSync(path.resolve(process.cwd(), '.next', 'BUILD_ID'))
      const nextBin = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next')

      if (hasProdBuild) {
        googleDistAbsPath = cloneNextBuildForIsolatedServer(distDirName)
      } else {
        googleDistAbsPath = path.resolve(process.cwd(), distDirName)
      }

      const childArgs = hasProdBuild
        ? [nextBin, 'start', '-H', '127.0.0.1', '-p', String(googlePort)]
        : [nextBin, 'dev', '-H', '127.0.0.1', '-p', String(googlePort)]

      googleAppChild = spawn(process.execPath, childArgs, {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: hasProdBuild ? 'production' : 'development',
          SITE_ENV: 'local',
          E2E_GOOGLE_OAUTH_MOCK: '1',
          NEXT_PUBLIC_SITE_URL: googleBaseUrl,
          NEXT_DIST_DIR: distDirName,
          GOOGLE_OAUTH_CLIENT_ID: 'e2e-ui12-client-id.apps.googleusercontent.com',
          GOOGLE_OAUTH_CLIENT_SECRET: 'e2e-ui12-client-secret-value',
        },
        stdio: 'ignore',
      })

      await waitForHealth(googleBaseUrl)

      // Enable accounts + googleLogin
      const enableGoogleRes = await fetch(`${googleBaseUrl}/api/globals/site-settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `JWT ${adminToken}`,
        },
        body: JSON.stringify({
          features: {
            ...origFeatures,
            store: origFeatures.store === true,
            onlinePayment: origFeatures.onlinePayment === true,
            accounts: true,
            googleLogin: true,
          },
        }),
      })
      expect(enableGoogleRes.ok).toBe(true)

      const googleCtx = await browser.newContext({
        baseURL: googleBaseUrl,
        viewport: { width: 1440, height: 900 },
      })
      try {
        const gPage = await googleCtx.newPage()
        await gPage.goto('/login/', { waitUntil: 'networkidle' })
        await expect(gPage.getByTestId('google-auth-btn')).toBeVisible()
        await expect(gPage.getByTestId('login-page-subtitle')).toHaveText(
          'Đăng nhập để truy cập trang Tài khoản của tôi.',
        )
      } finally {
        await googleCtx.close().catch(() => {})
      }
    } finally {
      if (googleAppChild && !googleAppChild.killed) {
        googleAppChild.kill('SIGTERM')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            googleAppChild?.kill('SIGKILL')
            resolve()
          }, 5_000)
          googleAppChild?.once('exit', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
      if (googleDistAbsPath) {
        fs.rmSync(googleDistAbsPath, { recursive: true, force: true })
      }
      if (adminToken && originalHeroSlot) {
        await request
          .patch(`/api/slots/${originalHeroSlot.id}`, {
            headers: { Authorization: `JWT ${adminToken}` },
            data: { heroSecondaryCta: originalHeroSlot.heroSecondaryCta },
          })
          .catch(() => {})
      }
      if (adminToken && originalSiteSettings) {
        await request
          .post('/api/globals/site-settings', {
            headers: { Authorization: `JWT ${adminToken}` },
            data: {
              features: originalSiteSettings.features ?? {
                store: false,
                accounts: false,
                googleLogin: false,
                onlinePayment: false,
              },
            },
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
