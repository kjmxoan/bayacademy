import { expect, test } from '@playwright/test'

test.describe('Public shell smoke', () => {
  test('renders home page without horizontal overflow and links to admin', async ({ page }) => {
    await page.goto('/')

    await expect(page).toHaveTitle(/BAY Academy/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Mở trang quản trị' })).toHaveAttribute(
      'href',
      '/admin',
    )

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })
})
