import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')
const FIXTURE_MP4_PATH = path.resolve(process.cwd(), 'tests/fixtures/hero-sample.mp4')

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

function parseUserJson(output: string): StaffAccount {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as StaffAccount
}

async function ensureSidebarOpen(page: Page, viewportWidth: number): Promise<void> {
  const navAside = page.locator('aside.nav.nav--nav-hydrated')
  await expect(navAside).toHaveCount(1, { timeout: 20_000 })
  if (viewportWidth >= 1024) {
    // AdminNavClient auto-opens the desktop sidebar after hydration settles
    await page
      .locator('aside.nav.nav--nav-open')
      .waitFor({ state: 'attached', timeout: 2_000 })
      .catch(() => {})
  }
  const isOpen = await navAside.evaluate((el) => el.classList.contains('nav--nav-open'))
  if (!isOpen) {
    const toggler = page
      .locator(
        viewportWidth <= 768
          ? 'button.app-header__mobile-nav-toggler'
          : 'button.nav-toggler:not(.app-header__mobile-nav-toggler)',
      )
      .first()
    await expect(toggler).toBeVisible({ timeout: 10_000 })
    await toggler.click()
    await expect(page.locator('aside.nav.nav--nav-open')).toHaveCount(1, { timeout: 10_000 })
  }
}

async function assertNoHorizontalOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  )
  expect(overflow, `${label} must not overflow horizontally`).toBeLessThanOrEqual(2)
}

test.describe('UX-08 — Visual Homepage Editor (/admin/trang-chu)', () => {
  let admin: StaffAccount | null = null
  let editor: StaffAccount | null = null
  let consultant: StaffAccount | null = null
  let adminToken = ''
  let projectsSlotId: number | null = null
  let heroPlacementItemId: number | null = null
  let showreelPlacementItemId: number | null = null
  const uploadedVideoIds: number[] = []

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    editor = parseUserJson(runHelper(['create-role', 'editor']))
    consultant = parseUserJson(runHelper(['create-role', 'consultant']))

    const loginRes = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(loginRes.ok()).toBe(true)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    const headers = { Authorization: `JWT ${adminToken}` }

    const slotsRes = await request.get('/api/slots?limit=50&depth=0', { headers })
    expect(slotsRes.ok()).toBe(true)
    const slots = ((await slotsRes.json()) as { docs: Array<{ id: number; key: string }> }).docs

    const heroSlot = slots.find((s) => s.key === 'home.hero')
    const showreelSlot = slots.find((s) => s.key === 'home.showreel')
    const projectsSlot = slots.find((s) => s.key === 'home.projects')
    projectsSlotId = projectsSlot?.id ?? null

    if (projectsSlotId) {
      await request.patch(`/api/slots/${projectsSlotId}`, {
        headers,
        data: { enabled: true },
      })
    }

    if (heroSlot) {
      const res = await request.get(
        `/api/placement-items?where[slot][equals]=${heroSlot.id}&limit=1&depth=0`,
        { headers },
      )
      heroPlacementItemId =
        ((await res.json()) as { docs?: Array<{ id: number }> }).docs?.[0]?.id ?? null
      if (heroPlacementItemId) {
        await request.patch(`/api/placement-items/${heroPlacementItemId}`, {
          headers,
          data: { backgroundVideo: null, backgroundVideoMobile: null },
        })
      }
    }

    if (showreelSlot) {
      const res = await request.get(
        `/api/placement-items?where[slot][equals]=${showreelSlot.id}&limit=1&depth=0`,
        { headers },
      )
      showreelPlacementItemId =
        ((await res.json()) as { docs?: Array<{ id: number }> }).docs?.[0]?.id ?? null
      if (showreelPlacementItemId) {
        await request.patch(`/api/placement-items/${showreelPlacementItemId}`, {
          headers,
          data: { backgroundVideo: null, backgroundVideoMobile: null },
        })
      }
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      const headers = { Authorization: `JWT ${adminToken}` }
      if (projectsSlotId) {
        await request
          .patch(`/api/slots/${projectsSlotId}`, { headers, data: { enabled: true } })
          .catch(() => {})
      }
      if (heroPlacementItemId) {
        await request
          .patch(`/api/placement-items/${heroPlacementItemId}`, {
            headers,
            data: { backgroundVideo: null, backgroundVideoMobile: null },
          })
          .catch(() => {})
      }
      for (const vid of uploadedVideoIds) {
        await request.delete(`/api/background-videos/${vid}`, { headers }).catch(() => {})
      }
    }

    for (const staff of [consultant, editor, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('Admin toggles Dự án off/on, attaches background video to Đầu trang, verifies live homepage updates, and checks 1440px & 768px layout', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Viewport matrix runs under desktop project')
    test.setTimeout(120_000)

    expect(admin).not.toBeNull()
    const headers = { Authorization: `JWT ${adminToken}` }

    // Upload a valid MP4 background video fixture for selection on Đầu trang
    const sampleMp4 = fs.readFileSync(FIXTURE_MP4_PATH)
    const uploadRes = await request.post('/api/background-videos', {
      headers,
      multipart: {
        _payload: JSON.stringify({
          title: 'UX-08 Video Đầu Trang',
          alt: 'Video nền FPV cho Đầu trang chủ',
        }),
        file: {
          name: 'ux08-hero-desktop.mp4',
          mimeType: 'video/mp4',
          buffer: sampleMp4,
        },
      },
    })
    expect(uploadRes.status()).toBe(201)
    const uploadedDoc = ((await uploadRes.json()) as { doc?: { id?: number; url?: string } }).doc
    const uploadedVideoId = uploadedDoc?.id
    const uploadedVideoUrl = uploadedDoc?.url ?? ''
    expect(uploadedVideoId).toBeTruthy()
    uploadedVideoIds.push(uploadedVideoId!)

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
      await page.goto('/admin/trang-chu')

      await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Trang chủ')

      // Verify nav link is visible in Nội dung website and highlighted active
      await ensureSidebarOpen(page, 1440)
      const navLink = page.getByTestId('nav-homepage-editor-link')
      await expect(navLink).toBeVisible()
      await expect(navLink).toContainText('Trang chủ')

      // Verify cards appear in exact web order with Vietnamese names
      const cardKeys = await page
        .locator('[data-home-block-key]')
        .evaluateAll((els) => els.map((el) => el.getAttribute('data-home-block-key')))
      expect(cardKeys.slice(0, 2)).toEqual(['home.hero', 'home.showreel'])
      expect(cardKeys.indexOf('home.courses')).toBeLessThan(cardKeys.indexOf('home.schedule'))
      expect(cardKeys.indexOf('home.schedule')).toBeLessThan(cardKeys.indexOf('home.projects'))
      expect(cardKeys.indexOf('home.projects')).toBeLessThan(cardKeys.indexOf('home.community'))

      const heroCard = page.getByTestId('home-block-card-home.hero')
      await expect(heroCard).toContainText('Đầu trang')
      await expect(heroCard).toContainText('MP4 tối đa 15MB, dài tối đa 35 giây')
      await expect(heroCard).toContainText('Đang dùng hình động mặc định')

      // Verify "Xem trên web" anchor links exist
      await expect(page.getByTestId('home-block-preview-home.projects')).toHaveAttribute(
        'href',
        '/#projects',
      )

      // Open "Sửa nội dung" drawer on Đầu trang and verify PlacementDrawerClient is reused inside
      await page.getByTestId('home-block-edit-home.hero').click()
      const drawer = page.getByTestId('homepage-editor-drawer')
      await expect(drawer).toBeVisible({ timeout: 10_000 })
      await expect(drawer.getByTestId('placement-drawer')).toBeVisible({ timeout: 10_000 })
      await page.getByTestId('homepage-editor-drawer-close').click()
      await expect(drawer).toHaveCount(0)

      // 1. Toggle "Dự án" OFF -> verify homepage hides [data-slot-key="home.projects"]
      const projectsToggle = page.getByTestId('home-block-toggle-home.projects')
      await expect(projectsToggle).toHaveAttribute('aria-checked', 'true')
      await projectsToggle.click()
      await expect(projectsToggle).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 })

      const publicPage = await context.newPage()
      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(publicPage.locator('section[data-slot-key="home.projects"]')).toHaveCount(0)

      // Toggle "Dự án" back ON -> verify homepage shows [data-slot-key="home.projects"]
      await projectsToggle.click()
      await expect(projectsToggle).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })

      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(publicPage.locator('section[data-slot-key="home.projects"]')).toHaveCount(1)

      // 2. Attach desktop background video to "Đầu trang" -> verify public homepage renders <video>
      const heroDesktopVideoSelect = page.getByTestId('hero-desktop-video-select-home.hero')
      await heroDesktopVideoSelect.selectOption(String(uploadedVideoId))
      await page.getByTestId('hero-media-save-home.hero').click()

      await expect(heroCard).toContainText('UX-08 Video Đầu Trang', { timeout: 15_000 })
      await expect(heroCard).not.toContainText('Đang dùng hình động mặc định')

      await publicPage.emulateMedia({ reducedMotion: 'no-preference' })
      await publicPage.setViewportSize({ width: 1280, height: 800 })
      await publicPage.goto('/', { waitUntil: 'load' })
      const heroVideo = publicPage.getByTestId('hero-background-video')
      await expect(heroVideo).toBeVisible({ timeout: 15_000 })
      await expect(heroVideo).toHaveAttribute('data-video-src-ready', 'true', { timeout: 15_000 })
      await expect(heroVideo).toHaveAttribute('src', uploadedVideoUrl)

      // Detach video back to default and confirm fallback label restores
      await heroDesktopVideoSelect.selectOption('')
      await page.getByTestId('hero-media-save-home.hero').click()
      await expect(heroCard).toContainText('Đang dùng hình động mặc định', { timeout: 15_000 })

      // 3. Responsive check at 1440px and 768px (zero horizontal overflow)
      await assertNoHorizontalOverflow(page, 'Homepage Editor 1440px')
      await page.setViewportSize({ width: 768, height: 1024 })
      await page.waitForTimeout(300)
      await assertNoHorizontalOverflow(page, 'Homepage Editor 768px')
      await expect(page.getByTestId('homepage-editor')).toBeVisible()

      await publicPage.close()
    } finally {
      await context.close()
    }
  })

  test('Editor can open /admin/trang-chu and see Trang chủ link in sidebar', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Role access runs once under desktop project')
    test.setTimeout(60_000)

    expect(editor).not.toBeNull()
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: editor!.email, password: editor!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin')
      await ensureSidebarOpen(page, 1440)
      await expect(page.getByTestId('nav-homepage-editor-link')).toBeVisible()

      await page.getByTestId('nav-homepage-editor-link').click()
      await expect(page).toHaveURL(/\/admin\/trang-chu/, { timeout: 15_000 })
      await expect(page.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('home-block-card-home.hero')).toBeVisible()
    } finally {
      await context.close()
    }
  })

  test('Consultant does NOT see Trang chủ in menu and is blocked (403) when navigating directly to /admin/trang-chu', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Role access runs once under desktop project')
    test.setTimeout(60_000)

    expect(consultant).not.toBeNull()
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: consultant!.email, password: consultant!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const page = await context.newPage()
      await page.goto('/admin')
      await ensureSidebarOpen(page, 1440)
      await expect(page.getByTestId('nav-homepage-editor-link')).toHaveCount(0)

      await page.goto('/admin/trang-chu')
      await expect(page.getByTestId('homepage-editor-forbidden')).toBeVisible({ timeout: 20_000 })
      await expect(page.getByTestId('homepage-editor-forbidden')).toContainText('403')
      await expect(page.getByTestId('homepage-editor')).toHaveCount(0)
    } finally {
      await context.close()
    }
  })
})
