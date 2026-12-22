import { expect, type Page } from '@playwright/test'

export type EnsureAdminSidebarOpenOptions =
  | boolean
  | {
      isMobile?: boolean
      viewportWidth?: number
    }

/**
 * Race-free helper to open Payload's admin sidebar (`<aside class="nav">`).
 *
 * `AdminNavClient` auto-opens the desktop sidebar (`innerWidth >= 1024`) inside a `useEffect`
 * only AFTER both `hydrated` (`nav--nav-hydrated`) and `shouldAnimate` (`nav--nav-animate`)
 * settle. Reading `nav--nav-open` right after `nav--nav-hydrated` can race with that effect
 * and cause a click on `button.nav-toggler` to collapse the sidebar right after it auto-opens.
 */
export async function ensureAdminSidebarOpen(
  page: Page,
  options?: EnsureAdminSidebarOpenOptions,
): Promise<void> {
  const viewportWidth =
    (typeof options === 'object' ? options.viewportWidth : undefined) ??
    page.viewportSize()?.width ??
    (options === true ? 390 : 1280)
  const mobile =
    typeof options === 'boolean' ? options : (options?.isMobile ?? viewportWidth <= 768)
  const desktop = viewportWidth >= 1024

  const navAside = page.locator('aside.nav.nav--nav-hydrated')
  await expect(navAside).toHaveCount(1, { timeout: 20_000 })

  // Wait for Payload's NavProvider `shouldAnimate` tick so AdminNavClient's desktop
  // auto-open effect has fired before we inspect `nav--nav-open` or click the toggler.
  await page
    .locator('aside.nav.nav--nav-hydrated.nav--nav-animate')
    .waitFor({ state: 'attached', timeout: 5_000 })
    .catch(() => {})

  if (desktop) {
    await page
      .locator('aside.nav.nav--nav-open')
      .waitFor({ state: 'attached', timeout: 3_000 })
      .catch(() => {})
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    const isOpen = await navAside.evaluate((el) => el.classList.contains('nav--nav-open'))
    if (isOpen) {
      return
    }
    const toggler = page
      .locator(
        mobile
          ? 'button.app-header__mobile-nav-toggler'
          : 'button.nav-toggler:not(.app-header__mobile-nav-toggler)',
      )
      .first()
    await expect(toggler).toBeVisible({ timeout: 10_000 })
    await toggler.click()

    const opened = await page
      .locator('aside.nav.nav--nav-open')
      .waitFor({ state: 'attached', timeout: 5_000 })
      .then(() => true)
      .catch(() => false)
    if (opened) {
      return
    }
  }

  await expect(page.locator('aside.nav.nav--nav-open')).toHaveCount(1, { timeout: 10_000 })
}
