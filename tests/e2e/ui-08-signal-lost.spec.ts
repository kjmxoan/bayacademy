import { expect, test } from '@playwright/test'

test.describe('UI-08 — 404 "Signal Lost" page & View Transitions fly-through navigation', () => {
  test('returns HTTP 404 with noindex, shared header/footer, FPV Signal Lost UI, working CTAs & search form at 1440px and 390px', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px desktop and 390px mobile checks run once under desktop project',
    )

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })

    // 1. Unknown route returns genuine HTTP 404
    const response = await page.goto('/toa-do-khong-ton-tai-ui08/', { waitUntil: 'load' })
    expect(response?.status()).toBe(404)
    await page.evaluate(() => document.fonts.ready)

    // noindex meta tag present
    const robotsContent = await page.locator('meta[name="robots"]').first().getAttribute('content')
    expect(robotsContent?.toLowerCase()).toContain('noindex')

    // Shared Header & Footer rendered
    await expect(page.locator('header').first()).toBeVisible()
    await expect(page.locator('footer').first()).toBeVisible()

    // Signal Lost FPV content & typography
    const section = page.getByTestId('not-found-page')
    await expect(section).toBeVisible()
    await expect(section).toHaveAttribute('data-theme', 'dark')
    await expect(section).toContainText('SIGNAL LOST · RTH')
    await expect(section.getByTestId('not-found-code')).toHaveText('404')
    await expect(section.getByRole('heading', { level: 1, name: 'Mất tín hiệu' })).toBeVisible()

    const fontFamilies = await section.evaluate((el) => {
      const code = el.querySelector('[data-testid="not-found-code"]')
      const h1 = el.querySelector('h1')
      return {
        codeFont: code ? window.getComputedStyle(code).fontFamily.toLowerCase() : '',
        h1Font: h1 ? window.getComputedStyle(h1).fontFamily.toLowerCase() : '',
      }
    })
    expect(fontFamilies.codeFont).toContain('jetbrains mono')
    expect(fontFamilies.h1Font).toContain('chakra petch')

    // Noise animation runs when reduced-motion is off
    const noiseAnim = await section
      .getByTestId('not-found-noise')
      .evaluate((el) => window.getComputedStyle(el).animationName)
    expect(noiseAnim).not.toBe('none')

    // Primary CTA "Về điểm xuất phát" (/) & Secondary CTA "Xem khóa học" (/courses/)
    const homeBtn = section.getByRole('link', { name: /Về điểm xuất phát/i })
    const coursesBtn = section.getByRole('link', { name: /Xem khóa học/i })
    await expect(homeBtn).toBeVisible()
    await expect(homeBtn).toHaveAttribute('href', '/')
    await expect(coursesBtn).toBeVisible()
    await expect(coursesBtn).toHaveAttribute('href', '/courses/')

    // Search form navigates cleanly to /search/?q=UAV
    const searchInput = section.getByTestId('not-found-search-input')
    const searchSubmit = section.getByTestId('not-found-search-submit')
    await expect(searchInput).toBeVisible()
    await searchInput.fill('UAV')
    await searchSubmit.click()
    await page.waitForURL(
      (url) => url.pathname === '/search/' && url.searchParams.get('q') === 'UAV',
    )

    // Return to 404 and test primary CTA navigation back to "/"
    await page.goto('/courses/khoa-khong-ton-tai-ui08/', { waitUntil: 'load' })
    await expect(page.getByRole('heading', { level: 1, name: 'Mất tín hiệu' })).toBeVisible()
    await page.getByRole('link', { name: /Về điểm xuất phát/i }).click()
    await page.waitForURL((url) => url.pathname === '/')

    // Mobile 390px: zero horizontal overflow and >= 44px CTA tap targets
    await page.setViewportSize({ width: 390, height: 844 })
    const mobileRes = await page.goto('/toa-do-khong-ton-tai-ui08/', { waitUntil: 'load' })
    expect(mobileRes?.status()).toBe(404)
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(mobileOverflow).toBeLessThanOrEqual(1)
    const mobileHomeBox = await page.getByRole('link', { name: /Về điểm xuất phát/i }).boundingBox()
    expect(mobileHomeBox).not.toBeNull()
    expect(mobileHomeBox!.height).toBeGreaterThanOrEqual(44)
  })

  test('View Transitions API runs on desktop internal navigation without blocking clicks, and stays completely disabled on prefers-reduced-motion and mobile (<768px)', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit desktop/mobile/reduced-motion View Transition checks run once under desktop project',
    )

    // Spy on document.startViewTransition calls
    await page.addInitScript(() => {
      const win = window as unknown as { __ui08VtCalls: number }
      win.__ui08VtCalls = 0
      const doc = document as unknown as {
        startViewTransition?: (cb: () => void | Promise<void>) => unknown
      }
      if (typeof doc.startViewTransition === 'function') {
        const orig = doc.startViewTransition.bind(document)
        doc.startViewTransition = (cb: () => void | Promise<void>) => {
          win.__ui08VtCalls += 1
          return orig(cb)
        }
      }
    })

    // 1. Desktop 1440px + no-preference -> internal Link click invokes startViewTransition
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })

    const desktopSupportsVt = await page.evaluate(
      () =>
        typeof (document as unknown as { startViewTransition?: unknown }).startViewTransition ===
        'function',
    )
    await page.locator('header').first().getByRole('link', { name: 'Khóa học' }).first().click()
    await page.waitForURL((url) => url.pathname === '/courses/')

    if (desktopSupportsVt) {
      const desktopVtCalls = await page.evaluate(
        () => (window as unknown as { __ui08VtCalls: number }).__ui08VtCalls,
      )
      expect(desktopVtCalls).toBeGreaterThanOrEqual(1)
    }

    // 2. prefers-reduced-motion: reduce -> 404 static noise stops AND startViewTransition is NOT called
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/toa-do-khong-ton-tai-ui08/', { waitUntil: 'load' })

    const reducedNoiseAnim = await page
      .getByTestId('not-found-noise')
      .evaluate((el) => window.getComputedStyle(el).animationName)
    expect(reducedNoiseAnim).toBe('none')

    await page.evaluate(() => {
      ;(window as unknown as { __ui08VtCalls: number }).__ui08VtCalls = 0
    })
    await page.getByRole('link', { name: /Về điểm xuất phát/i }).click()
    await page.waitForURL((url) => url.pathname === '/')
    const reducedVtCalls = await page.evaluate(
      () => (window as unknown as { __ui08VtCalls: number }).__ui08VtCalls,
    )
    expect(reducedVtCalls).toBe(0)

    // 3. Mobile (<768px) with motion allowed -> startViewTransition is NOT called
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/toa-do-khong-ton-tai-ui08/', { waitUntil: 'load' })
    await page.evaluate(() => {
      ;(window as unknown as { __ui08VtCalls: number }).__ui08VtCalls = 0
    })
    await page.getByRole('link', { name: /Về điểm xuất phát/i }).click()
    await page.waitForURL((url) => url.pathname === '/')
    const mobileVtCalls = await page.evaluate(
      () => (window as unknown as { __ui08VtCalls: number }).__ui08VtCalls,
    )
    expect(mobileVtCalls).toBe(0)
  })
})
