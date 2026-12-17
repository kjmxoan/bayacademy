import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): { id: number; email: string; password: string } {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as { id: number; email: string; password: string }
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Unable to resolve ephemeral TCP port')))
        return
      }
      const { port } = address
      server.close((err) => {
        if (err) {
          reject(err)
          return
        }
        resolve(port)
      })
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
        // Exclude runtime ISR disk cache written by the running production server
        if (rel === 'server/route-cache' || rel.startsWith('server/route-cache/')) {
          return false
        }
        return true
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

async function waitForHealth(baseUrl: string, timeoutMs = 30_000): Promise<void> {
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
    await new Promise((resolve) => setTimeout(resolve, 300))
  }

  throw new Error(`Timed out waiting for staging server at ${baseUrl}/api/health (${lastError})`)
}

test.describe('UX-05 — Mobile drawer portal/focus trap, staging noindex, and public Cache-Control', () => {
  test('mobile drawer renders above FloatingContacts at 375px, traps focus, closes on Escape, and bottom nav link is unobstructed & clickable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')

    const menuButton = page.getByRole('button', { name: 'Mở menu điều hướng' })
    await expect(menuButton).toBeVisible()
    await expect(page.locator('[data-testid="floating-contacts"]')).toBeVisible()

    // 1. Open mobile drawer
    await menuButton.click()
    const drawer = page.locator('#mobile-nav-drawer')
    await expect(drawer).toBeVisible()

    // 2. Verify drawer is portaled to document.body (outside <header> stacking context)
    const isOutsideHeader = await drawer.evaluate((el) => !el.closest('header'))
    expect(isOutsideHeader).toBe(true)

    // 3. Verify last focusable nav link inside drawer is visible and NOT obscured by FloatingContacts
    const lastDrawerLink = drawer.locator('nav a[href]:visible').last()
    await expect(lastDrawerLink).toBeVisible()
    await lastDrawerLink.scrollIntoViewIfNeeded()
    const linkBox = await lastDrawerLink.boundingBox()
    expect(linkBox).not.toBeNull()

    const hitTest = await page.evaluate(
      ({ x, y }) => {
        const topEl = document.elementFromPoint(x, y)
        return {
          inDrawer: Boolean(topEl?.closest('#mobile-nav-drawer')),
          inFloatingContacts: Boolean(topEl?.closest('[data-testid="floating-contacts"]')),
          tagName: topEl?.tagName ?? null,
        }
      },
      {
        x: linkBox!.x + linkBox!.width / 2,
        y: linkBox!.y + linkBox!.height / 2,
      },
    )
    expect(hitTest.inFloatingContacts).toBe(false)
    expect(hitTest.inDrawer).toBe(true)

    // 4. Verify focus starts on close button and Shift+Tab / Tab trap focus inside the drawer
    const closeButton = drawer.getByRole('button', { name: 'Đóng menu điều hướng' })
    await expect(closeButton).toBeFocused()

    const lastFocusable = drawer.locator('a[href], button:not([disabled])').last()
    await page.keyboard.press('Shift+Tab')
    await expect(lastFocusable).toBeFocused()

    await page.keyboard.press('Tab')
    await expect(closeButton).toBeFocused()

    // 5. Verify Escape closes drawer and restores focus to trigger button
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(menuButton).toBeFocused()

    // 6. Re-open drawer and click last nav link cleanly (real Playwright hit-test, NO force: true)
    await menuButton.click()
    await expect(lastDrawerLink).toBeVisible()
    const expectedHref = await lastDrawerLink.getAttribute('href')
    expect(expectedHref).toBeTruthy()
    await lastDrawerLink.click()
    await expect(drawer).toBeHidden()
    if (expectedHref && expectedHref.startsWith('/')) {
      const expectedPathname = new URL(expectedHref, 'http://localhost').pathname
      await expect(page).toHaveURL(
        new RegExp(`${expectedPathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      )
    }
  })

  test('public routes emit short-term CDN Cache-Control while filtered listings, /admin, /api, and Draft Mode keep no-store', async ({
    request,
    playwright,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'HTTP Cache-Control assertions are viewport-independent and already covered in desktop project',
    )

    // Discover real seeded slugs dynamically from /sitemap.xml (no hardcoded business slugs)
    const sitemapRes = await request.get('/sitemap.xml', { maxRedirects: 0 })
    expect(sitemapRes.status()).toBe(200)
    const sitemapXml = await sitemapRes.text()
    const locs = Array.from(sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]!)
    const paths = locs.map((loc) => new URL(loc).pathname)

    const courseDetailPath = paths.find((p) => /^\/courses\/[^/]+\/$/.test(p))
    const projectDetailPath = paths.find((p) => /^\/projects\/[^/]+\/$/.test(p))
    const blogDetailPath = paths.find((p) => /^\/blog\/[^/]+\/$/.test(p))
    const staticPagePath = paths.find((p) => /^\/p\/[^/]+\/$/.test(p))

    expect(courseDetailPath, 'Expected at least one seeded course URL in sitemap').toBeTruthy()
    expect(projectDetailPath, 'Expected at least one seeded project URL in sitemap').toBeTruthy()
    expect(blogDetailPath, 'Expected at least one seeded blog post URL in sitemap').toBeTruthy()
    expect(staticPagePath, 'Expected at least one seeded static page URL in sitemap').toBeTruthy()

    const publicCacheableRoutes = [
      '/',
      '/courses/',
      courseDetailPath!,
      '/projects/',
      projectDetailPath!,
      '/blog/',
      blogDetailPath!,
      staticPagePath!,
    ]

    for (const routePath of publicCacheableRoutes) {
      const res = await request.get(routePath, { maxRedirects: 0 })
      expect(res.status(), `Expected 200 on ${routePath}`).toBe(200)

      const cacheControl = (res.headers()['cache-control'] ?? '').toLowerCase()
      expect(cacheControl, `Expected s-maxage=60 on ${routePath}, got "${cacheControl}"`).toContain(
        's-maxage=60',
      )
      expect(
        cacheControl,
        `Expected stale-while-revalidate=300 on ${routePath}, got "${cacheControl}"`,
      ).toContain('stale-while-revalidate=300')
      expect(cacheControl, `Must NOT return no-store on ${routePath}`).not.toContain('no-store')
      expect(cacheControl, `Must NOT return private on ${routePath}`).not.toContain('private')
      expect(
        res.headers()['set-cookie'],
        `Must NOT emit Set-Cookie on ${routePath}`,
      ).toBeUndefined()
      expect(
        res.headers()['x-robots-tag'] ?? '',
        `Production ${routePath} must NOT emit X-Robots-Tag noindex`,
      ).not.toMatch(/noindex/i)
    }

    // Query-filtered listing pages stay dynamic (no-store) to prevent CDN cache fragmentation
    for (const filteredPath of ['/courses/?linh-vuc=fpv', '/blog/?page=2']) {
      const res = await request.get(filteredPath, { maxRedirects: 0 })
      expect(res.status()).toBe(200)
      const cacheControl = (res.headers()['cache-control'] ?? '').toLowerCase()
      expect(cacheControl, `Expected no-store on ${filteredPath}`).toContain('no-store')
    }

    // /admin, /api/health, and /api/preview MUST remain no-store
    for (const sensitivePath of [
      '/admin/login',
      '/api/health',
      '/api/preview?collection=courses&slug=invalid-slug',
    ]) {
      const res = await request.get(sensitivePath, { maxRedirects: 0 })
      const cacheControl = (res.headers()['cache-control'] ?? '').toLowerCase()
      expect(cacheControl, `Expected no-store on ${sensitivePath}`).toContain('no-store')
    }

    // Draft Mode preview (with Set-Cookie __prerender_bypass) MUST return no-store
    const adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    const courseSlug = courseDetailPath!.replace(/^\/courses\/|\/$/g, '')
    const authCtx = await playwright.request.newContext({
      baseURL: testInfo.project.use.baseURL,
    })

    try {
      const loginRes = await authCtx.post('/api/users/login', {
        data: { email: adminUser.email, password: adminUser.password },
        maxRedirects: 0,
      })
      expect(loginRes.status()).toBe(200)

      const previewRes = await authCtx.get(
        `/api/preview?collection=courses&slug=${encodeURIComponent(courseSlug)}`,
        { maxRedirects: 0 },
      )
      expect(previewRes.status()).toBe(307)
      expect((previewRes.headers()['cache-control'] ?? '').toLowerCase()).toContain('no-store')

      const draftPageRes = await authCtx.get(courseDetailPath!, { maxRedirects: 0 })
      expect(draftPageRes.status()).toBe(200)
      expect((draftPageRes.headers()['cache-control'] ?? '').toLowerCase()).toContain('no-store')
      const draftHtml = await draftPageRes.text()
      expect(draftHtml).toMatch(
        /<meta[^>]+name=["']robots["'][^>]+content=["']noindex,\s*nofollow["']/i,
      )

      const exitRes = await authCtx.get('/api/preview/exit?redirect=/courses/', { maxRedirects: 0 })
      expect(exitRes.status()).toBe(307)
      expect((exitRes.headers()['cache-control'] ?? '').toLowerCase()).toContain('no-store')
    } finally {
      await authCtx.dispose()
      runHelper(['delete', String(adminUser.id)])
    }
  })

  test('SITE_ENV=staging emits meta robots noindex/nofollow, X-Robots-Tag header, Disallow robots.txt, and empty sitemap.xml', async ({
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    test.skip(
      testInfo.project.name === 'mobile',
      'Staging server header & metadata check is viewport-independent and already covered in desktop project',
    )

    const buildIdPath = path.resolve(process.cwd(), '.next', 'BUILD_ID')
    test.skip(
      !fs.existsSync(buildIdPath),
      'Requires a production .next build to launch isolated SITE_ENV=staging next start server',
    )

    // Discover a seeded course & static page path from the running production server's sitemap
    const prodSitemapXml = await (await request.get('/sitemap.xml', { maxRedirects: 0 })).text()
    const prodPaths = Array.from(prodSitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)).map(
      (m) => new URL(m[1]!).pathname,
    )
    const courseDetailPath = prodPaths.find((p) => /^\/courses\/[^/]+\/$/.test(p))
    const staticPagePath = prodPaths.find((p) => /^\/p\/[^/]+\/$/.test(p))
    expect(courseDetailPath).toBeTruthy()
    expect(staticPagePath).toBeTruthy()

    const stagingPort = await allocateFreePort()
    const stagingBaseUrl = `http://127.0.0.1:${stagingPort}`
    const stagingDistDirName = `.next-e2e-staging-${process.pid}-${Date.now()}`
    const stagingDistAbsPath = cloneNextBuildForIsolatedServer(stagingDistDirName)
    const nextBin = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next')

    const child = spawn(
      process.execPath,
      [nextBin, 'start', '-H', '127.0.0.1', '-p', String(stagingPort)],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: 'production',
          SITE_ENV: 'staging',
          NEXT_PUBLIC_SITE_ENV: 'staging',
          NEXT_DIST_DIR: stagingDistDirName,
        },
        stdio: 'ignore',
      },
    )

    try {
      await waitForHealth(stagingBaseUrl)

      for (const routePath of ['/', '/courses/', courseDetailPath!, staticPagePath!]) {
        const res = await fetch(`${stagingBaseUrl}${routePath}`, { redirect: 'manual' })
        expect(res.status, `Expected 200 on staging ${routePath}`).toBe(200)
        expect(
          res.headers.get('x-robots-tag')?.toLowerCase(),
          `Expected X-Robots-Tag: noindex, nofollow on staging ${routePath}`,
        ).toBe('noindex, nofollow')

        const html = await res.text()
        expect(
          html,
          `Expected <meta name="robots" content="noindex, nofollow"> on staging ${routePath}`,
        ).toMatch(/<meta[^>]+name=["']robots["'][^>]+content=["']noindex,\s*nofollow["']/i)
      }

      const robotsRes = await fetch(`${stagingBaseUrl}/robots.txt`, { redirect: 'manual' })
      expect(robotsRes.status).toBe(200)
      const robotsText = await robotsRes.text()
      expect(robotsText).toMatch(/Disallow:\s*\/\s*$/im)
      expect(robotsText).not.toMatch(/Sitemap:/i)

      const stagingSitemapRes = await fetch(`${stagingBaseUrl}/sitemap.xml`, { redirect: 'manual' })
      expect(stagingSitemapRes.status).toBe(200)
      expect(stagingSitemapRes.headers.get('x-robots-tag')?.toLowerCase()).toBe('noindex, nofollow')
      const stagingSitemapXml = await stagingSitemapRes.text()
      expect(stagingSitemapXml).toContain('<urlset')
      expect(stagingSitemapXml).not.toContain('<loc>')
    } finally {
      if (!child.killed) {
        child.kill('SIGTERM')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            child.kill('SIGKILL')
            resolve()
          }, 5_000)
          child.once('exit', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
      fs.rmSync(stagingDistAbsPath, { recursive: true, force: true })
    }
  })
})
