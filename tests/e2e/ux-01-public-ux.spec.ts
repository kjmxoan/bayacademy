import { expect, test } from '@playwright/test'

test.describe('UX-01 — Public UX upgrades (mobile bottom bar, sticky course tabs & tuition card, /courses filters)', () => {
  test('mobile (<768px) shows 4-button fixed contact bar with contextual registration; desktop keeps floating contacts', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/')

    const trustStrip = page.locator('[data-testid="trust-strip"]')
    await expect(trustStrip).toBeVisible()
    await expect(trustStrip).toContainText('1.200+')
    await expect(trustStrip).toContainText('350+')

    const mobileBar = page.locator('[data-testid="mobile-contact-bar"]')
    const desktopFloating = page.locator('[data-testid="floating-contacts-desktop"]')

    if (isMobile) {
      await expect(mobileBar).toBeVisible()
      await expect(desktopFloating).toBeHidden()

      const zaloBtn = mobileBar.locator('[data-testid="mobile-bar-zalo"]')
      const callBtn = mobileBar.locator('[data-testid="mobile-bar-call"]')
      const fanpageBtn = mobileBar.locator('[data-testid="mobile-bar-fanpage"]')
      const registerBtn = mobileBar.locator('[data-testid="mobile-bar-register"]')

      await expect(zaloBtn).toBeVisible()
      await expect(zaloBtn).toHaveAttribute('href', 'https://zalo.me/0900000000')
      await expect(callBtn).toBeVisible()
      await expect(callBtn).toHaveAttribute('href', 'tel:0900000000')
      await expect(fanpageBtn).toBeVisible()
      await expect(fanpageBtn).toHaveAttribute('href', 'https://facebook.com/bayacademy.vn')
      await expect(registerBtn).toBeVisible()

      // Tap targets >= 44px height
      const registerBox = await registerBtn.boundingBox()
      expect(registerBox).not.toBeNull()
      expect(registerBox!.height).toBeGreaterThanOrEqual(44)

      // Zero horizontal overflow on 375px mobile
      const hasHomeOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasHomeOverflow).toBe(false)

      // Contextual registration button on a course page opens that course's registration modal
      await page.goto('/courses/chung-chi-uav-hang-a/')
      await expect(mobileBar).toBeVisible()
      await mobileBar.locator('[data-testid="mobile-bar-register"]').click()
      await expect(page.locator('[data-testid="registration-dialog"]')).toBeVisible()
    } else {
      await expect(desktopFloating).toBeVisible()
      await expect(mobileBar).toBeHidden()

      const hasDesktopOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasDesktopOverflow).toBe(false)
    }
  })

  test('course detail renders sticky tabs that scroll to target sections, sticky tuition card, and class seat progress bar', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'

    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/courses/chung-chi-uav-hang-a/')

    // Sticky tab bar with seeded sections
    const tabBar = page.locator('[data-testid="course-section-tabs"]')
    await expect(tabBar).toBeVisible()
    await expect(tabBar.locator('[data-testid="course-tab-tong-quan"]')).toBeVisible()
    await expect(tabBar.locator('[data-testid="course-tab-lo-trinh"]')).toBeVisible()
    await expect(tabBar.locator('[data-testid="course-tab-lich-khai-giang"]')).toBeVisible()
    await expect(tabBar.locator('[data-testid="course-tab-giang-vien"]')).toBeVisible()
    await expect(tabBar.locator('[data-testid="course-tab-cau-hoi-thuong-gap"]')).toBeVisible()

    // Sticky tuition card with key facts & CTAs
    const tuitionCard = page.locator('[data-testid="course-tuition-card"]')
    await expect(tuitionCard).toBeVisible()
    await expect(tuitionCard).toContainText('Học phí từ')
    await expect(tuitionCard).toContainText('Chọn lớp khai giảng')
    await expect(tuitionCard).toContainText('Nhận tư vấn')

    // Class card with big date badge, single deduplicated location line, & seat occupancy progress bar (counts only, no PII)
    const classSelector = isMobile
      ? '[data-testid="course-class-card"]'
      : '[data-testid="course-class-row"]'
    const firstClass = page.locator(classSelector).first()
    await expect(firstClass).toBeVisible()
    const locationLine = firstClass.locator('[data-testid="course-class-location"]')
    await expect(locationLine).toBeVisible()
    await expect(locationLine).not.toContainText('Hà Nội · Hà Nội')
    const progress = firstClass.locator('[data-testid="course-class-seat-progress"]')
    await expect(progress).toBeVisible()
    await expect(progress).toContainText(/Còn \d+\/\d+ chỗ|Đã đủ chỗ/)
    await expect(progress.getByRole('progressbar')).toBeVisible()

    // Clicking FAQ tab scrolls smoothly/directly to #cau-hoi-thuong-gap while tabs stick below header
    const faqTab = tabBar.locator('[data-testid="course-tab-cau-hoi-thuong-gap"]')
    await faqTab.click()

    await expect
      .poll(async () => page.evaluate(() => window.scrollY), { timeout: 5_000 })
      .toBeGreaterThan(200)

    const faqHeadingBox = await page.locator('#cau-hoi-thuong-gap').boundingBox()
    expect(faqHeadingBox).not.toBeNull()
    expect(faqHeadingBox!.y).toBeGreaterThanOrEqual(0)
    expect(faqHeadingBox!.y).toBeLessThan(400)

    // Sticky tab bar stays pinned directly beneath the 72px header
    const tabBarBox = await tabBar.boundingBox()
    expect(tabBarBox).not.toBeNull()
    expect(tabBarBox!.y).toBeGreaterThanOrEqual(60)
    expect(tabBarBox!.y).toBeLessThanOrEqual(84)

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasOverflow).toBe(false)
  })

  test('/courses filters by location to exact seeded course count, supports empty state clear, and ignores unknown params', async ({
    page,
  }) => {
    await page.goto('/courses/')

    const countLabel = page.locator('[data-testid="courses-result-count"]')
    const cards = page.locator('[data-testid="course-catalog-card"]')
    await expect(countLabel).toBeVisible()
    const initialCount = await cards.count()
    expect(initialCount).toBeGreaterThanOrEqual(8)
    await expect(countLabel).toHaveText(`${initialCount} khóa học`)

    // Seeded cards with open classes display "Đang mở N lớp · Khai giảng dd/MM"
    const openScheduleSummary = page
      .locator('[data-testid="course-card-schedule-summary"]')
      .filter({ hasText: /Đang mở \d+ lớp · Khai giảng \d{2}\/\d{2}/ })
    expect(await openScheduleSummary.count()).toBeGreaterThan(0)
    await expect(openScheduleSummary.first()).toBeVisible()

    // Filter by seeded TP.HCM location -> exact 6 seeded courses (excludes the 2 Dù lượn courses)
    const locationSelect = page.locator('[data-testid="courses-filter-location"]')
    await expect(locationSelect).toBeVisible()
    await locationSelect.selectOption('tp-hcm')

    await expect(page).toHaveURL(/\/courses\/?\?dia-diem=tp-hcm$/)
    await expect(countLabel).toHaveText('6 khóa học')
    await expect(cards).toHaveCount(6)

    // Combined seeded category + location filter -> exact 1 Flycam course in Đà Nẵng
    await page.goto('/courses/?linh-vuc=flycam&dia-diem=da-nang')
    await expect(countLabel).toHaveText('1 khóa học')
    await expect(cards).toHaveCount(1)

    // Unknown/invalid query params are safely ignored by whitelist
    await page.goto('/courses/?dia-diem=khong-ton-tai&trinh-do=invalid&sap-xep=hack')
    await expect(countLabel).toHaveText(`${initialCount} khóa học`)
    await expect(cards).toHaveCount(initialCount)

    // Combination with zero matching courses shows empty state + working "Xóa bộ lọc" button (not covered by mobile bottom bar)
    await page.goto('/courses/?linh-vuc=du-luon&dia-diem=tp-hcm')
    await expect(countLabel).toHaveText('0 khóa học')
    const emptyState = page.locator('[data-testid="courses-empty-state"]')
    await expect(emptyState).toBeVisible()
    const clearBtn = emptyState.getByRole('link', { name: 'Xóa bộ lọc' })
    await expect(clearBtn).toBeVisible()
    await clearBtn.click()

    await expect(page).toHaveURL(/\/courses\/?$/)
    await expect(countLabel).toHaveText(`${initialCount} khóa học`)
    await expect(cards).toHaveCount(initialCount)

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasOverflow).toBe(false)
  })
})
