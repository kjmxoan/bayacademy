import { expect, test } from '@playwright/test'

test.describe('E3-06 — Public layout (Header, Mobile Drawer, Dark Footer, TrustStrip, Floating Contacts)', () => {
  test('renders seeded header, dark TrustStrip, dark footer, and floating Zalo/Call on 1440px desktop', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/')

    const header = page.locator('header').first()
    await expect(header).toBeVisible()
    await expect(header.getByText('BAY Academy')).toBeVisible()
    await expect(header.getByRole('link', { name: 'Khóa học' })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Dự án thực tế' })).toBeVisible()
    await expect(header.getByRole('link', { name: 'Cộng đồng' })).toBeVisible()
    // Store flag is OFF by default -> BAY Store must NOT render
    await expect(header.getByRole('link', { name: 'BAY Store' })).toHaveCount(0)
    await expect(header.getByText('0900 000 000')).toBeVisible()
    await expect(header.getByRole('link', { name: 'Đăng ký tư vấn' })).toBeVisible()

    // TrustStrip rendered in dark theme from site-settings.trustStats
    const trustStrip = page.locator('[data-testid="trust-strip"]')
    await expect(trustStrip).toBeVisible()
    await expect(trustStrip).toHaveAttribute('data-theme', 'dark')
    await expect(trustStrip.getByText('1.200+')).toBeVisible()
    await expect(trustStrip.getByText('350+')).toBeVisible()

    // Footer rendered in dark theme from seeded navigation + site-settings
    const footer = page.locator('footer').first()
    await expect(footer).toBeVisible()
    await expect(footer).toHaveAttribute('data-theme', 'dark')
    await expect(footer.getByRole('heading', { name: 'Khóa học' })).toBeVisible()
    await expect(footer.getByRole('heading', { name: 'Thông tin' })).toBeVisible()
    // BR-FLG-01 / AC-NAV-02: Store flag is OFF -> BAY Store must NOT render in footer either
    await expect(footer.getByRole('link', { name: 'BAY Store' })).toHaveCount(0)
    await expect(footer).not.toContainText('BAY Store')
    await expect(footer.getByText('0900 000 000')).toBeVisible()
    await expect(footer.getByText('lienhe@bayacademy.com.vn')).toBeVisible()

    // Floating Zalo & Call buttons (UX-09: collapsed into a single toggle FAB on desktop)
    const floating = page.locator('[data-testid="floating-contacts"]')
    await expect(floating).toBeVisible()
    const floatingToggle = floating.locator('[data-testid="floating-contacts-toggle"]')
    await expect(floatingToggle).toBeVisible()
    await floatingToggle.click()
    await expect(floating.getByRole('link', { name: /Zalo/i })).toHaveAttribute(
      'href',
      'https://zalo.me/0900000000',
    )
    await expect(floating.getByRole('link', { name: /Gọi/i })).toHaveAttribute(
      'href',
      'tel:0900000000',
    )

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })

  test('renders mobile header drawer, dark footer, and floating contacts without overflow on 375px viewport', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/')

    const menuButton = page.getByRole('button', { name: 'Mở menu điều hướng' })
    await expect(menuButton).toBeVisible()

    // Open mobile drawer and verify seeded 2-level nav items + hotline + CTA
    await menuButton.click()
    const drawer = page.getByRole('dialog', { name: 'Menu điều hướng di động' })
    await expect(drawer).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Khóa học' })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Chứng chỉ UAV' })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'Dự án thực tế' })).toBeVisible()
    await expect(drawer.getByRole('link', { name: 'BAY Store' })).toHaveCount(0)
    await expect(drawer.getByRole('link', { name: 'Đăng ký tư vấn' })).toBeVisible()

    // Close drawer
    await drawer.getByRole('button', { name: 'Đóng menu điều hướng' }).click()
    await expect(drawer).toBeHidden()

    // Footer & floating contacts still visible cleanly on 375px
    const footer = page.locator('footer').first()
    await expect(footer).toHaveAttribute('data-theme', 'dark')
    await expect(footer.getByRole('link', { name: 'BAY Store' })).toHaveCount(0)
    await expect(footer).not.toContainText('BAY Store')
    await expect(page.locator('[data-testid="floating-contacts"]')).toBeVisible()

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })
})
