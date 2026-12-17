import { expect, test } from '@playwright/test'

const SEEDED_COURSE_PATH = '/courses/chung-chi-uav-hang-a/'
const SEEDED_PROJECT_PATH = '/projects/du-an-mau-quay-fpv-le-hoi-am-nhac/'

const RESPONSIVE_VIEWPORTS = [
  { label: 'mobile-375', width: 375, height: 812 },
  { label: 'tablet-768', width: 768, height: 1024 },
  { label: 'desktop-1280', width: 1280, height: 800 },
] as const

const TARGET_PAGES = [
  {
    name: 'Homepage',
    path: '/',
    primaryCtaSelector: 'section[data-slot-key="home.hero"] a',
  },
  {
    name: 'Courses catalog',
    path: '/courses/',
    primaryCtaSelector: 'article[data-testid="course-catalog-card"] a:has-text("Xem chi tiết")',
  },
  {
    name: 'Seeded course detail',
    path: SEEDED_COURSE_PATH,
    primaryCtaSelector:
      'main section button:has-text("Đăng ký"), main section a:has-text("Đăng ký")',
  },
] as const

test.describe('E7-04 & E7-05 — Responsive layout (AC-RESP-01) & VideoObject JSON-LD (AC-SEO-04)', () => {
  test('AC-RESP-01: homepage, /courses/, and seeded course render cleanly at 375px, 768px, and 1280px with zero overflow and >= 44px tap targets', async ({
    page,
  }) => {
    for (const vp of RESPONSIVE_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      for (const target of TARGET_PAGES) {
        const response = await page.goto(target.path, { waitUntil: 'domcontentloaded' })
        expect(response?.status(), `${target.name} (${vp.label}) should return 200`).toBe(200)

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          innerWidth: window.innerWidth,
        }))

        expect(
          metrics.scrollWidth,
          `${target.name} at ${vp.label} must have no horizontal overflow (scrollWidth=${metrics.scrollWidth}, clientWidth=${metrics.clientWidth})`,
        ).toBeLessThanOrEqual(metrics.clientWidth)

        // Primary CTA must be visible and satisfy >= 44px tap target height
        const primaryCta = page.locator(target.primaryCtaSelector).first()
        await expect(primaryCta, `${target.name} primary CTA visible at ${vp.label}`).toBeVisible()
        const ctaBox = await primaryCta.boundingBox()
        expect(ctaBox, `${target.name} primary CTA bounding box at ${vp.label}`).not.toBeNull()
        expect(
          ctaBox!.height,
          `${target.name} primary CTA height >= 44px at ${vp.label}`,
        ).toBeGreaterThanOrEqual(44)

        if (vp.width === 375) {
          // Mobile menu trigger must be >= 44x44px
          const menuButton = page.locator('button[aria-label="Mở menu điều hướng"]')
          await expect(menuButton).toBeVisible()
          const menuBox = await menuButton.boundingBox()
          expect(menuBox).not.toBeNull()
          expect(menuBox!.width).toBeGreaterThanOrEqual(44)
          expect(menuBox!.height).toBeGreaterThanOrEqual(44)

          // Legacy circular floating buttons must be visible with >= 44px tap targets
          const floatingContacts = page.locator('[data-testid="floating-contacts"]')
          await expect(floatingContacts).toBeVisible()
          const floatingActions = floatingContacts.locator('a, button')
          const actionCount = await floatingActions.count()
          expect(actionCount).toBeGreaterThanOrEqual(1)
          for (let i = 0; i < actionCount; i += 1) {
            const box = await floatingActions.nth(i).boundingBox()
            expect(box).not.toBeNull()
            expect(box!.height).toBeGreaterThanOrEqual(44)
          }
        }

        if (target.path === SEEDED_COURSE_PATH) {
          const tabs = page.locator('[data-testid="course-section-tabs"] button')
          const tabCount = await tabs.count()
          expect(tabCount).toBeGreaterThanOrEqual(2)
          for (let i = 0; i < tabCount; i += 1) {
            const box = await tabs.nth(i).boundingBox()
            expect(box).not.toBeNull()
            expect(box!.height).toBeGreaterThanOrEqual(44)
          }
        }
      }
    }
  })

  test('AC-SEO-04: seeded project & course emit valid VideoObject JSON-LD and /projects/{slug}/ is listed in /sitemap.xml', async ({
    page,
    request,
  }) => {
    // 1. Seeded project page must emit valid Schema.org VideoObject
    const projectRes = await page.goto(SEEDED_PROJECT_PATH, { waitUntil: 'domcontentloaded' })
    expect(projectRes?.status()).toBe(200)

    const projectJsonLdList = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => JSON.parse(node.textContent ?? '{}') as Record<string, unknown>),
      )

    const projectVideoLd = projectJsonLdList.find((entry) => entry['@type'] === 'VideoObject')
    expect(projectVideoLd, 'Expected VideoObject JSON-LD on seeded project page').toBeDefined()
    expect(typeof projectVideoLd?.name).toBe('string')
    expect((projectVideoLd?.name as string).trim().length).toBeGreaterThan(0)
    expect(typeof projectVideoLd?.description).toBe('string')
    expect((projectVideoLd?.description as string).trim().length).toBeGreaterThan(0)
    expect(String(projectVideoLd?.thumbnailUrl ?? '')).toMatch(/^https?:\/\//)
    expect(String(projectVideoLd?.embedUrl ?? '')).toMatch(
      /^https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/,
    )
    expect(String(projectVideoLd?.contentUrl ?? '')).toMatch(
      /^https:\/\/(www\.youtube\.com\/watch\?v=|vimeo\.com\/)/,
    )
    expect(typeof projectVideoLd?.uploadDate).toBe('string')

    // 2. Seeded course page with video emits both Course and VideoObject JSON-LD
    const courseRes = await page.goto(SEEDED_COURSE_PATH, { waitUntil: 'domcontentloaded' })
    expect(courseRes?.status()).toBe(200)

    const courseJsonLdList = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => JSON.parse(node.textContent ?? '{}') as Record<string, unknown>),
      )

    expect(courseJsonLdList.some((entry) => entry['@type'] === 'Course')).toBe(true)
    const courseVideoLd = courseJsonLdList.find((entry) => entry['@type'] === 'VideoObject')
    expect(courseVideoLd, 'Expected VideoObject JSON-LD on seeded course page').toBeDefined()
    expect(String(courseVideoLd?.thumbnailUrl ?? '')).toMatch(/^https?:\/\//)
    expect(String(courseVideoLd?.embedUrl ?? '')).toMatch(/^https:\/\//)
    expect(String(courseVideoLd?.contentUrl ?? '')).toMatch(/^https:\/\//)

    // 3. Sitemap includes /projects/ and seeded project URL
    const sitemapRes = await request.get('/sitemap.xml')
    expect(sitemapRes.status()).toBe(200)
    const sitemapXml = await sitemapRes.text()
    expect(sitemapXml).toContain('/projects/</loc>')
    expect(sitemapXml).toContain(`${SEEDED_PROJECT_PATH}</loc>`)
  })
})
