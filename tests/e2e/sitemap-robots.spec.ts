import { execFileSync } from 'node:child_process'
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

function parseLocationPathAndSearch(locationHeader: string | undefined): {
  pathname: string
  search: string
} {
  expect(locationHeader, 'Expected Location header on redirect response').toBeTruthy()
  const parsed = new URL(locationHeader!, 'http://localhost')
  return { pathname: parsed.pathname, search: parsed.search }
}

test.describe('E7-02 — Sitemap XML, robots.txt & single-hop trailing-slash canonicalization (AC-SEO-02, AC-SEO-03)', () => {
  test('GET /sitemap.xml & /robots.txt return 200 directly; public URLs without "/" return single-hop 308 preserving query; /admin & /api are untouched; old slug redirects in 1 hop', async ({
    request,
    page,
  }) => {
    // 1. GET /sitemap.xml returns 200 directly (no redirect) with valid XML
    const sitemapRes = await request.get('/sitemap.xml', { maxRedirects: 0 })
    expect(sitemapRes.status()).toBe(200)
    const contentType = sitemapRes.headers()['content-type'] ?? ''
    expect(contentType.toLowerCase()).toContain('xml')

    const xml = await sitemapRes.text()
    expect(xml).toContain('<urlset')
    expect(xml).toContain('</urlset>')

    const locs = Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g)).map((m) => m[1]!)
    expect(locs.length).toBeGreaterThanOrEqual(3)

    // Contains homepage ("/") and at least one seeded course ("/courses/<slug>/")
    const homeLoc = locs.find((loc) => new URL(loc).pathname === '/')
    expect(homeLoc).toBeDefined()

    const courseLoc = locs.find((loc) => /^\/courses\/[^/]+\/$/.test(new URL(loc).pathname))
    expect(courseLoc).toBeDefined()

    // Never contains /admin, /api, /preview, or query parameters; all URLs end with "/"
    for (const loc of locs) {
      expect(loc).toMatch(/^https?:\/\/[^?]+\/$/)
      expect(loc).not.toContain('/admin')
      expect(loc).not.toContain('/api')
      expect(loc).not.toContain('/preview')
    }

    // 2. Seeded course URL:
    //    - WITHOUT trailing "/" -> 308 in 1 hop to trailing-slash URL (and preserves query string)
    //    - WITH trailing "/" -> 200 directly, matching <link rel="canonical"> verbatim
    const coursePath = new URL(courseLoc!).pathname
    const coursePathNoSlash = coursePath.slice(0, -1)

    const noSlashCourseRes = await request.get(coursePathNoSlash, { maxRedirects: 0 })
    expect(noSlashCourseRes.status()).toBe(308)
    const courseRedirectTarget = parseLocationPathAndSearch(noSlashCourseRes.headers()['location'])
    expect(courseRedirectTarget).toEqual({ pathname: coursePath, search: '' })

    const noSlashWithQueryRes = await request.get(
      `${coursePathNoSlash}?utm_source=e2e-check&dia-diem=ha-noi`,
      { maxRedirects: 0 },
    )
    expect(noSlashWithQueryRes.status()).toBe(308)
    expect(parseLocationPathAndSearch(noSlashWithQueryRes.headers()['location'])).toEqual({
      pathname: coursePath,
      search: '?utm_source=e2e-check&dia-diem=ha-noi',
    })

    // Following the 308 target returns 200 directly (total = 1 hop)
    const directCourseRes = await request.get(coursePath, { maxRedirects: 0 })
    expect(directCourseRes.status()).toBe(200)

    // Public listing without "/" also redirects 308 -> /courses/ in 1 hop
    const noSlashListingRes = await request.get('/courses', { maxRedirects: 0 })
    expect(noSlashListingRes.status()).toBe(308)
    expect(parseLocationPathAndSearch(noSlashListingRes.headers()['location'])).toEqual({
      pathname: '/courses/',
      search: '',
    })

    await page.goto(coursePath)
    const canonicalHref = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(canonicalHref).toBe(courseLoc)
    // Internal public links keep their canonical trailing slash in rendered HTML (zero redundant 308s)
    expect(await page.locator('a[href="/courses/"]').count()).toBeGreaterThan(0)
    expect(await page.locator('a[href="/courses"]').count()).toBe(0)

    // 3. GET /robots.txt returns 200 directly (no redirect)
    const robotsRes = await request.get('/robots.txt', { maxRedirects: 0 })
    expect(robotsRes.status()).toBe(200)
    const robotsText = await robotsRes.text()
    expect(robotsText).toMatch(/User-Agent:\s*\*/i)
    expect(robotsText).toMatch(/Disallow:\s*\/admin/i)
    expect(robotsText).toMatch(/Disallow:\s*\/api/i)
    expect(robotsText).toMatch(/Disallow:\s*\/preview/i)
    expect(robotsText).toMatch(/Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i)

    // 4. Excluded routes (/api/health, /admin) MUST NOT receive trailing-slash 308 redirects
    const healthRes = await request.get('/api/health', { maxRedirects: 0 })
    expect(healthRes.status()).toBe(200)

    const adminRes = await request.get('/admin', { maxRedirects: 0 })
    expect(adminRes.status()).not.toBe(308)
    const adminLocation = adminRes.headers()['location']
    if (adminLocation) {
      expect(new URL(adminLocation, 'http://localhost').pathname).not.toBe('/admin/')
    }

    // 5. Old slug in `redirects` collection jumps straight to canonical target in 1 single hop (301 -> 200)
    //    for BOTH no-slash and trailing-slash incoming requests (NEVER 308 -> 301).
    //    Uses a temporary redirect pointing to the existing seeded course (ZERO new published courses!).
    const adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    let createdRedirectId: number | null = null
    let authToken: string | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: adminUser.email, password: adminUser.password },
        maxRedirects: 0,
      })
      expect(loginRes.status()).toBe(200)
      const loginBody = (await loginRes.json()) as { token?: string }
      expect(loginBody.token).toBeTruthy()
      authToken = loginBody.token!

      const oldSlug = `e2e-old-redirect-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      const createRedirectRes = await request.post('/api/redirects', {
        headers: { Authorization: `JWT ${authToken}` },
        data: {
          from: `/courses/${oldSlug}/`,
          to: {
            type: 'custom',
            url: coursePath,
          },
          type: '301',
        },
        maxRedirects: 0,
      })
      expect(createRedirectRes.status()).toBe(201)
      const createdRedirectBody = (await createRedirectRes.json()) as { doc?: { id?: number } }
      createdRedirectId = createdRedirectBody.doc?.id ?? null
      expect(createdRedirectId).toBeTruthy()

      // Request WITHOUT trailing slash -> 301 directly to canonical coursePath (1 single hop, NOT 308!)
      const oldSlugNoSlashRes = await request.get(`/courses/${oldSlug}`, { maxRedirects: 0 })
      expect(oldSlugNoSlashRes.status()).toBe(301)
      const noSlashTarget = parseLocationPathAndSearch(oldSlugNoSlashRes.headers()['location'])
      expect(noSlashTarget).toEqual({ pathname: coursePath, search: '' })

      // Request WITH trailing slash -> 301 directly to canonical coursePath (1 single hop)
      const oldSlugWithSlashRes = await request.get(`/courses/${oldSlug}/`, { maxRedirects: 0 })
      expect(oldSlugWithSlashRes.status()).toBe(301)
      const withSlashTarget = parseLocationPathAndSearch(oldSlugWithSlashRes.headers()['location'])
      expect(withSlashTarget).toEqual({ pathname: coursePath, search: '' })

      // Target URL resolves directly to 200 OK (proving total chain length = 1 hop)
      const finalTargetRes = await request.get(noSlashTarget.pathname, { maxRedirects: 0 })
      expect(finalTargetRes.status()).toBe(200)
    } finally {
      if (createdRedirectId && authToken) {
        await request
          .delete(`/api/redirects/${createdRedirectId}`, {
            headers: { Authorization: `JWT ${authToken}` },
            maxRedirects: 0,
          })
          .catch(() => {})
      }
      runHelper(['delete', String(adminUser.id)])
    }
  })
})
