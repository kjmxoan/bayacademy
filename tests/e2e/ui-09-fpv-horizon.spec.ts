import { expect, test } from '@playwright/test'

function rectsOverlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

test.describe('UI-09 — Interactive "FPV Horizon" Hero Background (Canvas 2D, bottom-left layout, drone reticle, poster opacity, a11y, reduced-motion RAF pause)', () => {
  test('renders aria-hidden non-blocking Canvas 2D after idle, anchors copy bottom-left without HUD overlap, caps poster opacity <= 0.25, updates HUD on pointermove, pauses offscreen, and keeps CTAs clickable', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px, 1024px, and 390px viewports run once under desktop project',
    )

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })
    await page.evaluate(() => document.fonts.ready)

    const hero = page.locator('section#hero')
    const heroViewport = hero.locator('.bay-hero')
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

    // Poster image opacity <= 0.25 so it never clashes with the horizon mountains
    const posterImg = hero.locator('[data-testid="hero-showreel-media"] img').first()
    if ((await posterImg.count()) > 0) {
      const posterOpacity = await posterImg.evaluate((el) =>
        Number.parseFloat(window.getComputedStyle(el).opacity),
      )
      expect(posterOpacity).toBeLessThanOrEqual(0.25)
    }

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

    // Bottom-left layout & non-overlap verification at 1440px and 1024px
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(vp)
      await page.waitForTimeout(150)

      const heroBox = await heroViewport.boundingBox()
      const copyBox = await hero.getByTestId('hero-copy').boundingBox()
      const topLeftHud = await hero.getByTestId('hero-fpv-top-left').boundingBox()
      const bottomLeftHud = await hero.getByTestId('hero-fpv-bottom-left').boundingBox()
      const bottomRightHud = await hero.getByTestId('hero-fpv-bottom-right').boundingBox()
      const reticle = hero.getByTestId('hero-fpv-crosshair')
      const reticleBox = await reticle.boundingBox()

      expect(heroBox).not.toBeNull()
      expect(copyBox).not.toBeNull()
      expect(topLeftHud).not.toBeNull()
      expect(bottomLeftHud).not.toBeNull()
      expect(bottomRightHud).not.toBeNull()
      expect(reticleBox).not.toBeNull()

      // Copy anchored ~64-96px above hero bottom, leaving upper sky/horizon open
      const bottomGap = heroBox!.y + heroBox!.height - (copyBox!.y + copyBox!.height)
      expect(bottomGap, `Bottom spacing at ${vp.width}px`).toBeGreaterThanOrEqual(60)
      expect(bottomGap, `Bottom spacing at ${vp.width}px`).toBeLessThanOrEqual(104)

      // Zero overlap between hero copy and top/bottom HUD corners
      expect(rectsOverlap(copyBox!, topLeftHud!)).toBe(false)
      expect(rectsOverlap(copyBox!, bottomLeftHud!)).toBe(false)
      expect(rectsOverlap(copyBox!, bottomRightHud!)).toBe(false)

      // Reticle sits near the 44% horizon vanishing point with horizontal wings + small V chevron
      const reticleCenterRatio =
        (reticleBox!.y + reticleBox!.height / 2 - heroBox!.y) / heroBox!.height
      expect(reticleCenterRatio).toBeGreaterThanOrEqual(0.36)
      expect(reticleCenterRatio).toBeLessThanOrEqual(0.52)
      await expect(reticle.locator('polyline')).toHaveCount(1)
    }

    // Restore 1440px for pointer & interaction tests
    await page.setViewportSize({ width: 1440, height: 900 })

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

    // Mobile 390x844: hero >= 100svh, zero overflow, copy in lower half without touching top HUD or reticle
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/', { waitUntil: 'load' })
    await expect(hero.getByTestId('hero-fpv-horizon-canvas')).toBeVisible({ timeout: 10_000 })

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(mobileOverflow).toBeLessThanOrEqual(1)

    const mobileHeroBox = await heroViewport.boundingBox()
    const mobileCopyBox = await hero.getByTestId('hero-copy').boundingBox()
    const mobileTopHud = await hero.getByTestId('hero-fpv-top-left').boundingBox()
    expect(mobileHeroBox).not.toBeNull()
    expect(mobileCopyBox).not.toBeNull()
    expect(mobileTopHud).not.toBeNull()
    expect(mobileHeroBox!.height).toBeGreaterThanOrEqual(844)
    expect(rectsOverlap(mobileCopyBox!, mobileTopHud!)).toBe(false)
    // Copy midpoint resides firmly in the lower half of the mobile hero
    expect(mobileCopyBox!.y + mobileCopyBox!.height / 2).toBeGreaterThan(
      mobileHeroBox!.height * 0.5,
    )

    // Short mobile viewport (<768px): reticle hides cleanly if it would touch hero copy
    await page.setViewportSize({ width: 390, height: 600 })
    await page.waitForTimeout(150)
    const shortCopyBox = await hero.getByTestId('hero-copy').boundingBox()
    const shortReticle = hero.getByTestId('hero-fpv-crosshair')
    const shortReticleVisible = await shortReticle.isVisible()
    if (shortReticleVisible) {
      const shortReticleBox = await shortReticle.boundingBox()
      expect(shortReticleBox).not.toBeNull()
      expect(rectsOverlap(shortCopyBox!, shortReticleBox!)).toBe(false)
    } else {
      await expect(shortReticle).toHaveAttribute('data-reticle-hidden', 'collision')
    }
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
