import { expect, test } from '@playwright/test'

test.describe('UI-09 — Interactive "FPV Horizon" Hero Background (Canvas 2D, a11y, non-blocking CTAs, reduced-motion RAF pause)', () => {
  test('renders aria-hidden non-blocking Canvas 2D after idle, updates HUD telemetry on pointermove, pauses offscreen, and allows CTA + Showreel clicks', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px desktop and 390px mobile viewports run once under desktop project',
    )

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)

    const hero = page.locator('section#hero')
    await expect(hero).toBeVisible()

    // Horizon wrapper & deferred Canvas 2D mount cleanly after idle
    const horizonWrapper = hero.getByTestId('hero-fpv-horizon')
    await expect(horizonWrapper).toHaveAttribute('aria-hidden', 'true')
    await expect(horizonWrapper).toHaveCSS('pointer-events', 'none')

    const canvas = hero.getByTestId('hero-fpv-horizon-canvas')
    await expect(canvas).toBeVisible({ timeout: 10_000 })
    await expect(canvas).toHaveAttribute('aria-hidden', 'true')
    await expect(canvas).toHaveAttribute('tabindex', '-1')
    await expect(canvas).toHaveCSS('pointer-events', 'none')
    await expect(canvas).toHaveAttribute('data-reduced-motion', 'false')
    await expect(canvas).toHaveAttribute('data-raf-active', 'true')

    // DPR <= 2 backing store check
    const canvasMetrics = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement
      const rect = c.getBoundingClientRect()
      return {
        cssW: Math.round(rect.width),
        cssH: Math.round(rect.height),
        backingW: c.width,
        backingH: c.height,
      }
    })
    expect(canvasMetrics.cssW).toBeGreaterThanOrEqual(1200)
    expect(canvasMetrics.cssH).toBeGreaterThanOrEqual(600)
    expect(canvasMetrics.backingW).toBeGreaterThan(0)
    expect(canvasMetrics.backingW).toBeLessThanOrEqual(canvasMetrics.cssW * 2 + 2)

    // Pointer move updates throttled HUD ALT/HDG refs smoothly
    const altEl = hero.getByTestId('hero-fpv-alt')
    const hdgEl = hero.getByTestId('hero-fpv-hdg')
    await expect(altEl).toBeVisible()
    await expect(hdgEl).toBeVisible()

    const initialHdg = ((await hdgEl.textContent()) ?? '').trim()
    await page.mouse.move(1320, 180, { steps: 8 })
    await expect
      .poll(async () => ((await hdgEl.textContent()) ?? '').trim(), { timeout: 4_000 })
      .not.toBe(initialHdg)

    // Scrolling hero out of viewport pauses RAF via IntersectionObserver
    await page.evaluate(() => window.scrollTo(0, 2600))
    await expect(canvas).toHaveAttribute('data-raf-active', 'false', { timeout: 3_000 })

    // Scrolling back to top resumes RAF
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(canvas).toHaveAttribute('data-raf-active', 'true', { timeout: 3_000 })

    // Showreel button (when present) is clickable without canvas interception
    const showreelBtn = hero.getByRole('button', { name: /Xem showreel/i })
    if ((await showreelBtn.count()) > 0) {
      await expect(showreelBtn).toBeVisible()
      await showreelBtn.click()
      const dialog = page.getByRole('dialog')
      await expect(dialog).toBeVisible({ timeout: 5_000 })
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
    }

    // Primary CTA button in Hero is clickable and navigates cleanly (never blocked by canvas)
    const primaryCta = hero.locator('a.bay-btn-primary').first()
    await expect(primaryCta).toBeVisible()
    const targetHref = (await primaryCta.getAttribute('href')) ?? '/courses/'
    await primaryCta.click()
    await page.waitForURL(
      (url) => url.pathname === targetHref || url.pathname.startsWith('/courses'),
    )

    // Mobile 390px: canvas renders cleanly with zero horizontal overflow and clickable CTA
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/', { waitUntil: 'load' })
    await expect(hero.getByTestId('hero-fpv-horizon-canvas')).toBeVisible({ timeout: 10_000 })
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(mobileOverflow).toBeLessThanOrEqual(1)
  })

  test('prefers-reduced-motion: draws 1 static canvas frame, stops continuous RAF loop, and keeps ALT/HDG static on pointermove', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Reduced-motion RAF verification runs once under desktop project',
    )

    // Spy on window.requestAnimationFrame calls after page script starts
    await page.addInitScript(() => {
      const win = window as unknown as { __ui09RafCalls: number }
      win.__ui09RafCalls = 0
      const origRaf = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
        win.__ui09RafCalls += 1
        return origRaf(cb)
      }
    })

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)

    const hero = page.locator('section#hero')
    const canvas = hero.getByTestId('hero-fpv-horizon-canvas')
    await expect(canvas).toBeVisible({ timeout: 10_000 })
    await expect(canvas).toHaveAttribute('aria-hidden', 'true')
    await expect(canvas).toHaveAttribute('data-reduced-motion', 'true')
    await expect(canvas).toHaveAttribute('data-raf-active', 'false')

    // Reset RAF counter after mount and wait 800ms while moving mouse: zero continuous RAF loop
    await page.evaluate(() => {
      ;(window as unknown as { __ui09RafCalls: number }).__ui09RafCalls = 0
    })
    await page.mouse.move(1320, 180, { steps: 6 })
    await page.mouse.move(180, 620, { steps: 6 })
    await page.waitForTimeout(800)

    const rafDelta = await page.evaluate(
      () => (window as unknown as { __ui09RafCalls: number }).__ui09RafCalls,
    )
    expect(
      rafDelta,
      'Reduced-motion must not run continuous requestAnimationFrame loop',
    ).toBeLessThanOrEqual(2)

    // HUD stays at static baseline ALT 12m / HDG 045°
    await expect(hero.getByTestId('hero-fpv-alt')).toHaveText('ALT 12m')
    await expect(hero.getByTestId('hero-fpv-hdg')).toHaveText('HDG 045°')
  })
})
