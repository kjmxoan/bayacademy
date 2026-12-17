import { expect, test } from '@playwright/test'

const SEEDED_COURSE_PATH = '/courses/chung-chi-uav-hang-a/'

const AUDIT_ROUTES = ['/', '/courses/', SEEDED_COURSE_PATH, '/projects/', '/blog/'] as const

const AUDIT_VIEWPORTS = [
  { label: '375px', width: 375, height: 812 },
  { label: '768px', width: 768, height: 1024 },
  { label: '1280px', width: 1280, height: 800 },
  { label: '1440px', width: 1440, height: 900 },
] as const

test.describe('UX-09 — Public layout polish (equal heights, schedule buttons, carousel, CourseCard price, FloatingContacts, touch targets)', () => {
  test('CourseGridBlock sub-tiles have equal heights per row (<= 1px diff), max 2 per card, unified badges; ScheduleList buttons have uniform width', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'
    await page.setViewportSize(
      isMobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/', { waitUntil: 'networkidle' })

    // 1. CourseGridBlock: max 2 sub-tiles per group card & equal sub-tile heights within each visual row
    const courseGrid = page.locator('section[data-slot-key="home.courses"]')
    await expect(courseGrid).toBeVisible()

    const groupCards = courseGrid.locator('[data-testid="course-group-card"]')
    const cardCount = await groupCards.count()
    expect(cardCount).toBeGreaterThanOrEqual(3)

    for (let i = 0; i < cardCount; i += 1) {
      const subItems = groupCards.nth(i).locator('[data-testid="course-group-item"]')
      const subCount = await subItems.count()
      expect(subCount, `Group card #${i} must show at most 2 sub-course tiles`).toBeLessThanOrEqual(
        2,
      )
    }

    const subItemRects = await courseGrid
      .locator('[data-testid="course-group-item"]')
      .evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect()
          return { top: Math.round(r.top), height: r.height }
        }),
      )

    expect(subItemRects.length).toBeGreaterThanOrEqual(2)

    // Group sub-tiles that share the same visual row (within 24px top offset) and assert height diff <= 1px
    const rows: Array<Array<{ top: number; height: number }>> = []
    for (const rect of subItemRects) {
      const matchingRow = rows.find((row) => Math.abs(row[0]!.top - rect.top) <= 24)
      if (matchingRow) {
        matchingRow.push(rect)
      } else {
        rows.push([rect])
      }
    }

    for (const row of rows) {
      if (row.length >= 2) {
        const heights = row.map((item) => item.height)
        const diff = Math.max(...heights) - Math.min(...heights)
        expect(
          diff,
          `Sub-tile height variance in row (${heights.join(', ')}) must be <= 1px`,
        ).toBeLessThanOrEqual(1)
      }
    }

    // All sub-tiles across the entire CourseGrid should also be uniform (<= 1px diff)
    const allHeights = subItemRects.map((item) => item.height)
    expect(Math.max(...allHeights) - Math.min(...allHeights)).toBeLessThanOrEqual(1)

    // Unified badge palette: "Đăng ký sớm" uses info (orange outline, NOT grey neutral); "Tạm hoãn" uses orange
    const earlyBadge = courseGrid.locator('[data-badge-tone="info"]').first()
    if ((await earlyBadge.count()) > 0) {
      await expect(earlyBadge).toContainText('Đăng ký sớm')
    }
    const postponedBadge = page.locator('[data-badge-tone="orange"]').first()
    if ((await postponedBadge.count()) > 0) {
      await expect(postponedBadge).toContainText('Tạm hoãn')
    }

    // 2. ScheduleListBlock: all action buttons have identical widths (>= 160px on desktop), and prices don't wrap ₫
    const schedule = page.locator('section[data-slot-key="home.schedule"]')
    await expect(schedule).toBeVisible()

    const scheduleButtons = schedule.locator('[data-testid="schedule-row-cta"]')
    const btnCount = await scheduleButtons.count()
    expect(btnCount).toBeGreaterThanOrEqual(2)

    const btnWidths = await scheduleButtons.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().width),
    )
    const widthDiff = Math.max(...btnWidths) - Math.min(...btnWidths)
    expect(
      widthDiff,
      `Schedule CTA widths (${btnWidths.map((w) => w.toFixed(1)).join(', ')}) must match within 1px`,
    ).toBeLessThanOrEqual(1)

    if (!isMobile) {
      for (const width of btnWidths) {
        expect(width, 'Desktop schedule CTA width should be >= 160px').toBeGreaterThanOrEqual(160)
      }
    }

    // Prices use non-breaking ₫ so the currency symbol never drops onto a separate line
    const schedulePrices = await schedule
      .locator('[data-testid="price-value"]')
      .evaluateAll((els) =>
        els.map((el) => ({
          text: el.textContent ?? '',
          whiteSpace: window.getComputedStyle(el).whiteSpace,
          rects: el.getClientRects().length,
        })),
      )
    expect(schedulePrices.length).toBeGreaterThan(0)
    for (const price of schedulePrices) {
      if (price.text.includes('₫')) {
        expect(price.text).toContain('\u00A0₫')
        expect(price.rects, `Price "${price.text}" should stay on a single line`).toBe(1)
      }
    }
  })

  test('HorizontalCarousel hides native scrollbar, toggles edge fade gradients, and disables arrows at start/end', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'
    await page.setViewportSize(
      isMobile ? { width: 375, height: 812 } : { width: 1280, height: 800 },
    )
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/', { waitUntil: 'networkidle' })

    const hotTrend = page.locator('section[data-slot-key="home.hot_trend"]')
    await expect(hotTrend).toBeVisible()

    const track = hotTrend.locator('[data-testid="carousel-track"]')
    await expect(track).toBeVisible()

    const trackInfo = await track.evaluate((el) => ({
      scrollbarWidth: window.getComputedStyle(el).scrollbarWidth,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollLeft: el.scrollLeft,
      tabIndex: el.tabIndex,
    }))
    expect(trackInfo.scrollbarWidth).toBe('none')
    expect(trackInfo.tabIndex).toBe(0)

    const fadeLeft = hotTrend.locator('[data-testid="carousel-fade-left"]')
    const fadeRight = hotTrend.locator('[data-testid="carousel-fade-right"]')
    await expect(fadeLeft).toHaveAttribute('data-visible', 'false')

    const canScroll = trackInfo.scrollWidth > trackInfo.clientWidth + 2
    if (canScroll) {
      await expect(fadeRight).toHaveAttribute('data-visible', 'true')

      if (!isMobile) {
        const prevBtn = hotTrend.locator('[data-testid="carousel-prev"]')
        const nextBtn = hotTrend.locator('[data-testid="carousel-next"]')
        await expect(prevBtn).toBeDisabled()
        await expect(nextBtn).toBeEnabled()

        // Keyboard arrow scrolls track right
        await track.focus()
        await page.keyboard.press('ArrowRight')
        await expect
          .poll(async () => track.evaluate((el) => el.scrollLeft), { timeout: 3_000 })
          .toBeGreaterThan(0)
        await expect(prevBtn).toBeEnabled()
        await expect(fadeLeft).toHaveAttribute('data-visible', 'true')

        // Scroll to the very end -> Next disabled and right fade hidden
        await track.evaluate((el) => {
          el.scrollTo({ left: el.scrollWidth, behavior: 'instant' })
          el.dispatchEvent(new Event('scroll'))
        })
        await expect(nextBtn).toBeDisabled()
        await expect(fadeRight).toHaveAttribute('data-visible', 'false')
      }
    }
  })

  test('CourseCard on /courses/ always shows a price line, aligns rows, and is never obscured by FloatingContacts at 1440px', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'
    await page.setViewportSize(
      isMobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    )
    await page.goto('/courses/', { waitUntil: 'networkidle' })

    const cards = page.locator('[data-testid="course-catalog-card"]')
    const cardCount = await cards.count()
    expect(cardCount).toBeGreaterThanOrEqual(8)

    for (let i = 0; i < cardCount; i += 1) {
      const card = cards.nth(i)
      const priceEl = card.locator('[data-testid="course-card-price"]')
      await expect(priceEl).toBeVisible()
      const priceText = (await priceEl.innerText()).replace(/\s+/g, ' ').trim()
      expect(
        priceText,
        `Card #${i} price "${priceText}" must be "Từ X ₫", "Học phí tham khảo X ₫", or "Liên hệ"`,
      ).toMatch(/^(Từ [\d.]+ ₫|Học phí tham khảo [\d.]+ ₫|Liên hệ)$/)

      await expect(card.locator('[data-testid="course-card-schedule-summary"]')).toBeVisible()
    }

    // Seeded course without displayed classes (Paramotor) must show reference price + Đăng ký sớm badge
    const paramotorCard = cards.filter({ hasText: 'Paramotor' }).first()
    await expect(paramotorCard).toBeVisible()
    await expect(paramotorCard.locator('[data-testid="course-card-price"]')).toContainText(
      'Học phí tham khảo',
    )
    await expect(paramotorCard.locator('[data-badge-tone="info"]')).toContainText('Đăng ký sớm')

    if (!isMobile) {
      // UI-01: FloatingContacts shows direct circular Zalo (and optional Messenger) button
      const floating = page.locator('[data-testid="floating-contacts"]')
      await expect(floating).toBeVisible()
      await expect(floating.getByTestId('floating-zalo')).toBeVisible()

      // Check elementFromPoint at center of every "Xem chi tiết" button at 1440px -> NEVER obscured by FloatingContacts
      const ctaButtons = page.locator(
        '[data-testid="course-catalog-card"] a:has-text("Xem chi tiết")',
      )
      const ctaCount = await ctaButtons.count()
      expect(ctaCount).toBeGreaterThanOrEqual(3)

      for (let i = 0; i < ctaCount; i += 1) {
        const btn = ctaButtons.nth(i)
        await btn.scrollIntoViewIfNeeded()
        const box = await btn.boundingBox()
        expect(box).not.toBeNull()
        const hit = await page.evaluate(
          ({ x, y }) => {
            const topEl = document.elementFromPoint(x, y)
            return {
              inFloating: Boolean(topEl?.closest('[data-testid="floating-contacts"]')),
              text: topEl?.textContent?.trim() ?? '',
            }
          },
          { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 },
        )
        expect(
          hit.inFloating,
          `"Xem chi tiết" button #${i} center must not be obscured by FloatingContacts`,
        ).toBe(false)
      }
    }
  })

  test('Course detail hero pricing is cleanly aligned and sticky tuition card is never obscured by FloatingContacts at 1440px', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'
    await page.setViewportSize(
      isMobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    )
    await page.goto(SEEDED_COURSE_PATH, { waitUntil: 'networkidle' })

    // Hero pricing block: upcoming classes caption sits below the display price (not floating up next to "Học phí")
    const heroPricing = page.locator('[data-testid="course-hero-pricing"]')
    await expect(heroPricing).toBeVisible()
    const priceBox = await heroPricing.locator('[data-testid="course-display-price"]').boundingBox()
    const captionBox = await heroPricing.locator('p').first().boundingBox()
    expect(priceBox).not.toBeNull()
    expect(captionBox).not.toBeNull()
    expect(
      captionBox!.y,
      'Upcoming classes caption must sit cleanly below (or aligned with) the price line, not above it',
    ).toBeGreaterThanOrEqual(priceBox!.y + priceBox!.height - 4)

    if (!isMobile) {
      // Scroll down so sticky tuition card sits on the right side near viewport bottom/middle
      await page.evaluate(() => window.scrollTo(0, 600))
      await page.waitForTimeout(150)

      const tuitionCard = page.locator('[data-testid="course-tuition-card"]')
      await expect(tuitionCard).toBeVisible()

      const cardBox = await tuitionCard.boundingBox()
      expect(cardBox).not.toBeNull()

      const cardHit = await page.evaluate(
        ({ x, y }) => {
          const topEl = document.elementFromPoint(x, y)
          return {
            inFloating: Boolean(topEl?.closest('[data-testid="floating-contacts"]')),
            inCard: Boolean(topEl?.closest('[data-testid="course-tuition-card"]')),
          }
        },
        { x: cardBox!.x + cardBox!.width / 2, y: cardBox!.y + cardBox!.height / 2 },
      )
      expect(cardHit.inFloating).toBe(false)
      expect(cardHit.inCard).toBe(true)

      // Also verify the sticky card's bottom-right corner doesn't overlap FloatingContacts
      const floatingBox = await page.locator('[data-testid="floating-contacts"]').boundingBox()
      expect(floatingBox).not.toBeNull()
      const overlapsCard =
        cardBox!.x < floatingBox!.x + floatingBox!.width &&
        cardBox!.x + cardBox!.width > floatingBox!.x &&
        cardBox!.y < floatingBox!.y + floatingBox!.height &&
        cardBox!.y + cardBox!.height > floatingBox!.y
      expect(overlapsCard, 'FloatingContacts must not overlap sticky tuition card at 1440px').toBe(
        false,
      )
    }
  })

  test('All key public pages have zero horizontal overflow across 375/768/1280/1440px and >= 44x44px mobile tap targets', async ({
    page,
  }, testInfo) => {
    // Run the full viewport sweep once (on desktop project) and mobile tap target audit on mobile project
    if (testInfo.project.name === 'desktop') {
      for (const vp of AUDIT_VIEWPORTS) {
        await page.setViewportSize({ width: vp.width, height: vp.height })
        for (const route of AUDIT_ROUTES) {
          const res = await page.goto(route, { waitUntil: 'domcontentloaded' })
          expect(res?.status(), `${route} at ${vp.label} must return 200`).toBe(200)
          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
            clientWidth: document.documentElement.clientWidth,
          }))
          expect(
            metrics.scrollWidth,
            `${route} at ${vp.label}: scrollWidth (${metrics.scrollWidth}) must equal innerWidth/clientWidth (${metrics.clientWidth})`,
          ).toBeLessThanOrEqual(metrics.clientWidth)
        }
      }
      return
    }

    // Mobile (375px): verify tap targets >= 44x44px for links, filter chips, section actions, and detail tabs
    await page.setViewportSize({ width: 375, height: 812 })

    // 1. Homepage: section header "Xem tất cả →" links across courses, schedule, and projects
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const homeMetrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }))
    expect(homeMetrics.scrollWidth).toBe(homeMetrics.innerWidth)

    for (const slotKey of ['home.courses', 'home.schedule', 'home.projects']) {
      const link = page
        .locator(`section[data-slot-key="${slotKey}"]`)
        .getByRole('link', { name: 'Xem tất cả →' })
        .first()
      await expect(link).toBeVisible()
      const box = await link.boundingBox()
      expect(box, `Mobile action link in "${slotKey}" boundingBox`).not.toBeNull()
      expect(
        box!.height,
        `Mobile action link in "${slotKey}" height >= 44px`,
      ).toBeGreaterThanOrEqual(44)
      expect(box!.width, `Mobile action link in "${slotKey}" width >= 44px`).toBeGreaterThanOrEqual(
        44,
      )
    }

    // Mobile shows legacy circular floating buttons with >= 44px tap targets
    const mobileFloating = page.locator('[data-testid="floating-contacts"]')
    await expect(mobileFloating).toBeVisible()
    await expect(mobileFloating.getByTestId('floating-zalo')).toBeVisible()

    // 2. /courses/: filter chips >= 44x44px
    await page.goto('/courses/', { waitUntil: 'domcontentloaded' })
    const courseFilterChips = page.locator('[data-testid="course-filter-nav"] a')
    const courseChipCount = await courseFilterChips.count()
    expect(courseChipCount).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < courseChipCount; i += 1) {
      const box = await courseFilterChips.nth(i).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.height, `/courses/ filter chip #${i} height >= 44px`).toBeGreaterThanOrEqual(44)
      expect(box!.width, `/courses/ filter chip #${i} width >= 44px`).toBeGreaterThanOrEqual(44)
    }

    // 3. /projects/: filter chips >= 44x44px
    await page.goto('/projects/', { waitUntil: 'domcontentloaded' })
    const projectFilterChips = page.locator('[aria-label="Lọc dự án theo lĩnh vực"] a')
    const projectChipCount = await projectFilterChips.count()
    expect(projectChipCount).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < projectChipCount; i += 1) {
      const box = await projectFilterChips.nth(i).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.height, `/projects/ filter chip #${i} height >= 44px`).toBeGreaterThanOrEqual(44)
      expect(box!.width, `/projects/ filter chip #${i} width >= 44px`).toBeGreaterThanOrEqual(44)
    }

    // 4. Course detail tabs >= 44x44px
    await page.goto(SEEDED_COURSE_PATH, { waitUntil: 'domcontentloaded' })
    const detailTabs = page.locator('[data-testid="course-section-tabs"] button')
    const tabCount = await detailTabs.count()
    expect(tabCount).toBeGreaterThanOrEqual(3)
    for (let i = 0; i < tabCount; i += 1) {
      const box = await detailTabs.nth(i).boundingBox()
      expect(box).not.toBeNull()
      expect(box!.height, `Course detail tab #${i} height >= 44px`).toBeGreaterThanOrEqual(44)
      expect(box!.width, `Course detail tab #${i} width >= 44px`).toBeGreaterThanOrEqual(44)
    }
  })
})
