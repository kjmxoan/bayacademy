import { expect, test } from '@playwright/test'

test.describe('E7-02 — Sitemap XML, robots.txt & unified trailing-slash URL consistency (AC-SEO-02, AC-SEO-03)', () => {
  test('GET /sitemap.xml returns valid XML with homepage & seeded course (no /admin or queries, zero redirect chain vs canonical) and GET /robots.txt declares Sitemap & Disallow /admin', async ({
    request,
    page,
  }) => {
    // 1. GET /sitemap.xml
    const sitemapRes = await request.get('/sitemap.xml')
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

    // Requirement #5: Seeded course URL from sitemap resolves directly with 200 (NO 301/308 redirect chain)
    // and matches <link rel="canonical"> verbatim
    const coursePath = new URL(courseLoc!).pathname
    const directRes = await request.get(coursePath, { maxRedirects: 0 })
    expect(directRes.status()).toBe(200)

    await page.goto(coursePath)
    const canonicalHref = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(canonicalHref).toBe(courseLoc)

    // 2. GET /robots.txt
    const robotsRes = await request.get('/robots.txt')
    expect(robotsRes.status()).toBe(200)
    const robotsText = await robotsRes.text()
    expect(robotsText).toMatch(/User-Agent:\s*\*/i)
    expect(robotsText).toMatch(/Disallow:\s*\/admin/i)
    expect(robotsText).toMatch(/Disallow:\s*\/api/i)
    expect(robotsText).toMatch(/Disallow:\s*\/preview/i)
    expect(robotsText).toMatch(/Sitemap:\s*https?:\/\/.+\/sitemap\.xml/i)
  })
})
