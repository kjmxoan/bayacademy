import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

interface StaffAccount {
  id: number
  email: string
  password: string
}

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseHelperJson<T>(output: string): T {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as T
}

test.describe('UI-07 — Admin BAY Return Home theme (Light + Dark), /contact map iframe & Footer links', () => {
  let admin: StaffAccount | null = null
  let adminToken = ''
  let originalMapEmbedUrl = ''
  let originalMapTitle = 'Vị trí'

  test.beforeAll(async ({ request }) => {
    admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''

    const currentRes = await request.get('/api/globals/site-settings?depth=0', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    if (currentRes.ok()) {
      const current = (await currentRes.json()) as {
        map?: { mapEmbedUrl?: string | null; mapTitle?: string | null }
      }
      originalMapEmbedUrl = current.map?.mapEmbedUrl ?? ''
      originalMapTitle = current.map?.mapTitle ?? 'Vị trí'
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      await request
        .post('/api/globals/site-settings', {
          headers: { Authorization: `JWT ${adminToken}` },
          data: {
            map: {
              mapEmbedUrl: originalMapEmbedUrl,
              mapTitle: originalMapTitle,
            },
          },
        })
        .catch(() => {})
    }
    if (admin?.id) {
      runHelper(['delete', String(admin.id)])
    }
  })

  test('Admin UI applies BAY Return Home theme in both Light and Dark modes with black text on orange primary buttons', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Admin theme verification runs on desktop project',
    )
    test.setTimeout(120_000)
    expect(admin).not.toBeNull()

    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()

      // 1. Light mode check on Dashboard
      await page.goto('/admin', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })

      const lightTokens = await page.evaluate(() => {
        const html = document.documentElement
        const nav = document.querySelector('aside.nav')
        const activeNav = document.querySelector('[data-testid="nav-dashboard-home"]')
        const kpiCard = document.querySelector('.bay-kpi-section')
        return {
          theme: html.getAttribute('data-theme'),
          bodyBg: getComputedStyle(document.body).backgroundColor,
          navBg: nav ? getComputedStyle(nav).backgroundColor : null,
          activeBg: activeNav ? getComputedStyle(activeNav).backgroundColor : null,
          activeColor: activeNav ? getComputedStyle(activeNav).color : null,
          cardBg: kpiCard ? getComputedStyle(kpiCard).backgroundColor : null,
        }
      })

      expect(lightTokens.theme).toBe('light')
      expect(lightTokens.navBg).toBe('rgb(0, 0, 0)')
      expect(lightTokens.activeBg).toBe('rgb(255, 72, 0)')
      expect(lightTokens.activeColor).toBe('rgb(0, 0, 0)')
      expect(lightTokens.cardBg).toBe('rgb(255, 255, 255)')

      // Primary button on Registrations list uses orange bg + BLACK text
      await page.goto('/admin/collections/registrations', { waitUntil: 'networkidle' })
      const manualCreateBtn = page.locator('.bay-reg-btn--primary').first()
      await expect(manualCreateBtn).toBeVisible({ timeout: 20_000 })
      const regPrimaryStyles = await manualCreateBtn.evaluate((el) => {
        const cs = getComputedStyle(el)
        return { bg: cs.backgroundColor, color: cs.color }
      })
      expect(regPrimaryStyles.bg).toBe('rgb(255, 72, 0)')
      expect(regPrimaryStyles.color).toBe('rgb(0, 0, 0)')

      // Course edit form: modifying a field enables #action-save with orange bg + BLACK text
      const coursesRes = await request.get('/api/courses?limit=1&depth=0', {
        headers: { Authorization: `JWT ${adminToken}` },
      })
      const firstCourseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]
        ?.id
      expect(firstCourseId).toBeDefined()

      await page.goto(`/admin/collections/courses/${firstCourseId}`, { waitUntil: 'networkidle' })
      const titleInput = page.locator('input[name="title"]')
      await expect(titleInput).toBeVisible({ timeout: 20_000 })
      const origTitle = await titleInput.inputValue()
      await titleInput.fill(`${origTitle} `)

      const savePrimaryBtn = page.locator('#action-save')
      await expect(savePrimaryBtn).toBeEnabled({ timeout: 10_000 })
      await expect(savePrimaryBtn).toHaveCSS('background-color', 'rgb(255, 72, 0)')
      await expect(savePrimaryBtn).toHaveCSS('color', 'rgb(0, 0, 0)')
      await titleInput.fill(origTitle)

      // 2. Switch to Dark mode via Payload theme cookie and reload Dashboard + Registrations + Edit form
      await context.addCookies([
        {
          name: 'payload-theme',
          value: 'dark',
          url: testInfo.project.use.baseURL!,
        },
      ])

      await page.goto('/admin', { waitUntil: 'networkidle' })
      await expect(page.getByTestId('dashboard-greeting')).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

      const darkTokens = await page.evaluate(() => {
        const wrap = document.querySelector('.template-default__wrap')
        const card = document.querySelector('.bay-kpi-section')
        const activeNav = document.querySelector('[data-testid="nav-dashboard-home"]')
        return {
          wrapBg: wrap ? getComputedStyle(wrap).backgroundColor : null,
          cardBg: card ? getComputedStyle(card).backgroundColor : null,
          activeBg: activeNav ? getComputedStyle(activeNav).backgroundColor : null,
          activeColor: activeNav ? getComputedStyle(activeNav).color : null,
        }
      })

      expect(darkTokens.wrapBg).toBe('rgb(0, 0, 0)')
      expect(darkTokens.cardBg).toBe('rgb(17, 17, 17)')
      expect(darkTokens.activeBg).toBe('rgb(255, 72, 0)')
      expect(darkTokens.activeColor).toBe('rgb(0, 0, 0)')
    } finally {
      await context.close()
    }
  })

  test('Footer "Liên hệ" & "Khiếu nại" links work, ?type=complaint pre-selects complaint tab, and /contact map renders only for valid URL', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Runs once on desktop project to avoid SiteSettings mutation races',
    )
    test.setTimeout(90_000)

    const authHeaders = { Authorization: `JWT ${adminToken}` }

    // 1. Configure valid Google Maps embed URL in SiteSettings
    const setMapRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        map: {
          mapEmbedUrl: VALID_MAP_EMBED_URL,
          mapTitle: 'Vị trí BAY Academy',
        },
      },
    })
    expect(setMapRes.ok()).toBe(true)

    // 2. Visit homepage -> verify Footer links "Liên hệ" & "Khiếu nại"
    await page.goto('/', { waitUntil: 'networkidle' })
    const footer = page.locator('footer#footer')
    const contactLink = footer.getByTestId('footer-link-contact')
    const complaintLink = footer.getByTestId('footer-link-complaint')
    await expect(contactLink).toBeVisible()
    await expect(contactLink).toHaveText('Liên hệ')
    await expect(contactLink).toHaveAttribute('href', '/contact/')

    await expect(complaintLink).toBeVisible()
    await expect(complaintLink).toHaveText('Khiếu nại')
    await expect(complaintLink).toHaveAttribute('href', '/contact/?type=complaint')

    // 3. Click "Khiếu nại" -> lands on /contact/?type=complaint with complaint tab pre-selected + map visible
    await complaintLink.click()
    await expect(page).toHaveURL(/\/contact\/\?type=complaint/)
    await expect(page.getByTestId('contact-tab-complaint')).toHaveAttribute('aria-selected', 'true')
    await expect(page.locator('input[name="relatedRegistrationCode"]')).toBeVisible()

    const mapIframe = page.getByTestId('contact-map-iframe')
    await expect(mapIframe).toBeVisible()
    await expect(mapIframe).toHaveAttribute('src', VALID_MAP_EMBED_URL)
    await expect(mapIframe).toHaveAttribute('loading', 'lazy')
    await expect(mapIframe).toHaveAttribute('referrerpolicy', 'no-referrer-when-downgrade')
    const mapTitleAttr = await mapIframe.getAttribute('title')
    expect(mapTitleAttr?.trim().length).toBeGreaterThan(0)

    // Verify CSP frame-src header on /contact/ allows https://www.google.com
    const contactRes = await request.get('/contact/?type=complaint')
    expect(contactRes.headers()['content-security-policy']).toMatch(
      /frame-src[^;]*https:\/\/www\.google\.com/,
    )

    // Also verify /contact?type=complaint (without trailing slash) redirects 308 -> /contact/?type=complaint
    const noSlashRes = await request.get('/contact?type=complaint', { maxRedirects: 0 })
    expect(noSlashRes.status()).toBe(308)
    expect(noSlashRes.headers()['location']).toMatch(/\/contact\/\?type=complaint$/)

    // 4. Clear mapEmbedUrl in SiteSettings -> /contact/ hides map cleanly without errors
    const clearMapRes = await request.post('/api/globals/site-settings', {
      headers: authHeaders,
      data: {
        map: {
          mapEmbedUrl: '',
        },
      },
    })
    expect(clearMapRes.ok()).toBe(true)

    await page.goto('/contact/', { waitUntil: 'networkidle' })
    await expect(page.getByTestId('contact-tab-contact')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('contact-map-iframe')).toHaveCount(0)
    await expect(page.getByTestId('contact-map-card')).toHaveCount(0)
    await expect(page.getByTestId('contact-form-error')).toHaveCount(0)
  })
})
