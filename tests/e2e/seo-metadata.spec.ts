import { expect, test } from '@playwright/test'

test.describe('E7-01 — Public SEO metadata, Open Graph, canonical & JSON-LD (AC-SEO-01)', () => {
  test('renders valid title template, absolute query-free canonical, og:image, noindex on query list, and parseable Course/Organization JSON-LD', async ({
    page,
  }) => {
    // 1. Homepage: inspect <head> metadata & site-wide Organization JSON-LD
    await page.goto('/')
    await expect(page).toHaveTitle(/\S+/)

    const homeCanonical = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(homeCanonical).toMatch(/^https?:\/\/[^?]+$/)
    expect(new URL(homeCanonical!).pathname).toBe('/')

    const homeDescription = await page
      .locator('head meta[name="description"]')
      .getAttribute('content')
    expect(homeDescription?.trim().length).toBeGreaterThan(10)

    const homeOgImage = await page
      .locator('head meta[property="og:image"]')
      .first()
      .getAttribute('content')
    expect(homeOgImage).toMatch(/^https?:\/\/.+/)

    const homeOgLocale = await page
      .locator('head meta[property="og:locale"]')
      .getAttribute('content')
    expect(homeOgLocale).toBe('vi_VN')

    const homeTwitterCard = await page
      .locator('head meta[name="twitter:card"]')
      .getAttribute('content')
    expect(homeTwitterCard).toBe('summary_large_image')

    const homeJsonLdRaw = await page.locator('script[type="application/ld+json"]').allTextContents()
    expect(homeJsonLdRaw.length).toBeGreaterThanOrEqual(1)
    const homeJsonLdObjects = homeJsonLdRaw.map((raw) => JSON.parse(raw) as Record<string, unknown>)
    const orgNode = homeJsonLdObjects.find((obj) => obj['@type'] === 'EducationalOrganization')
    expect(orgNode).toBeDefined()
    expect(typeof orgNode?.name).toBe('string')
    expect((orgNode?.name as string).length).toBeGreaterThan(0)

    // 2. Filtered list page with query params -> query-free canonical + robots noindex
    await page.goto('/courses/?utm_source=e2e-check&fbclid=abc123')
    const filteredCanonical = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(filteredCanonical).toMatch(/^https?:\/\/[^?]+\/courses\/$/)
    const filteredRobots = await page.locator('head meta[name="robots"]').getAttribute('content')
    expect(filteredRobots?.toLowerCase()).toContain('noindex')

    // Discover a seeded published course link (never creates a new published course)
    await page.goto('/courses/')
    const firstCourseLink = page.locator('[data-testid="course-catalog-card"] a[href^="/courses/"]')
    await expect(firstCourseLink.first()).toBeVisible()
    const courseHref = await firstCourseLink.first().getAttribute('href')
    expect(courseHref).toMatch(/^\/courses\/[^/]+\/?$/)
    const expectedCoursePath = courseHref!.endsWith('/') ? courseHref! : `${courseHref!}/`

    // 3. Seeded course detail page: title "<Course> | <SiteName>", absolute canonical, og:image, JSON-LD Course + BreadcrumbList
    await page.goto(courseHref!)
    const courseTitle = await page.title()
    expect(courseTitle).toContain(' | ')

    const courseCanonical = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(courseCanonical).toMatch(new RegExp(`^https?://[^?]+${expectedCoursePath}$`))

    const courseOgImage = await page
      .locator('head meta[property="og:image"]')
      .first()
      .getAttribute('content')
    expect(courseOgImage).toMatch(/^https?:\/\/.+/)

    const courseOgTitle = await page
      .locator('head meta[property="og:title"]')
      .getAttribute('content')
    expect(courseOgTitle).toBe(courseTitle)

    const courseJsonLdRaw = await page
      .locator('script[type="application/ld+json"]')
      .allTextContents()
    expect(courseJsonLdRaw.length).toBeGreaterThanOrEqual(3)

    const courseJsonLdObjects = courseJsonLdRaw.map(
      (raw) => JSON.parse(raw) as Record<string, unknown>,
    )
    const courseNode = courseJsonLdObjects.find((obj) => obj['@type'] === 'Course')
    expect(courseNode).toBeDefined()
    expect(typeof courseNode?.name).toBe('string')
    expect((courseNode?.name as string).length).toBeGreaterThan(0)
    expect(typeof courseNode?.description).toBe('string')
    expect((courseNode?.provider as Record<string, unknown>)?.['@type']).toBe(
      'EducationalOrganization',
    )

    const breadcrumbNode = courseJsonLdObjects.find((obj) => obj['@type'] === 'BreadcrumbList')
    expect(breadcrumbNode).toBeDefined()
    expect(Array.isArray(breadcrumbNode?.itemListElement)).toBe(true)
  })
})
