import { expect, test } from '@playwright/test'

test.describe('Public shell smoke', () => {
  test('renders home page without horizontal overflow and displays public header and main heading', async ({
    page,
  }) => {
    await page.goto('/')

    await expect(page).toHaveTitle(/BAY Academy/)
    await expect(page.locator('header').first()).toBeVisible()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasHorizontalOverflow).toBe(false)
  })
})
