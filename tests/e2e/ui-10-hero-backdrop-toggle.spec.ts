import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { expect, test } from '@playwright/test'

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

test.describe('UI-10 — Hero backdrop media toggle (Admin /admin/trang-chu + public Hero)', () => {
  let admin: StaffAccount | null = null
  let consultant: StaffAccount | null = null
  let adminToken = ''
  let consultantToken = ''
  let heroSlotId: number | null = null
  let heroPlacementItemId: number | null = null
  let initialShowBackdropMedia = true
  let uploadedVideoId: number | null = null

  test.beforeAll(async ({ request }) => {
    admin = parseUserJson(runHelper(['create-role', 'admin']))
    consultant = parseUserJson(runHelper(['create-role', 'consultant']))

    const adminLogin = await request.post('/api/users/login', {
      data: { email: admin.email, password: admin.password },
    })
    expect(adminLogin.ok()).toBe(true)
    adminToken = ((await adminLogin.json()) as { token?: string }).token ?? ''

    const consultantLogin = await request.post('/api/users/login', {
      data: { email: consultant.email, password: consultant.password },
    })
    expect(consultantLogin.ok()).toBe(true)
    consultantToken = ((await consultantLogin.json()) as { token?: string }).token ?? ''

    const headers = { Authorization: `JWT ${adminToken}` }
    const slotsRes = await request.get('/api/slots?where[key][equals]=home.hero&limit=1&depth=0', {
      headers,
    })
    expect(slotsRes.ok()).toBe(true)
    const heroSlot = (
      (await slotsRes.json()) as { docs?: Array<{ id: number; showBackdropMedia?: boolean }> }
    ).docs?.[0]
    expect(heroSlot).toBeDefined()
    heroSlotId = heroSlot!.id
    initialShowBackdropMedia = heroSlot!.showBackdropMedia !== false

    // Ensure starting state is ON (true)
    await request.patch(`/api/slots/${heroSlotId}`, {
      headers,
      data: { showBackdropMedia: true },
    })

    // Attach a sample background video to home.hero so we verify hiding BOTH poster <img> AND <video>
    const itemRes = await request.get(
      `/api/placement-items?where[slot][equals]=${heroSlotId}&limit=1&depth=0`,
      { headers },
    )
    heroPlacementItemId =
      ((await itemRes.json()) as { docs?: Array<{ id: number }> }).docs?.[0]?.id ?? null

    if (heroPlacementItemId) {
      const sampleMp4 = fs.readFileSync(FIXTURE_MP4_PATH)
      const uploadRes = await request.post('/api/background-videos', {
        headers,
        multipart: {
          _payload: JSON.stringify({
            title: 'UI-10 Hero Backdrop Video',
            alt: 'Video nền FPV cho kiểm thử UI-10',
          }),
          file: {
            name: 'ui10-hero-backdrop.mp4',
            mimeType: 'video/mp4',
            buffer: sampleMp4,
          },
        },
      })
      expect(uploadRes.status()).toBe(201)
      uploadedVideoId = ((await uploadRes.json()) as { doc?: { id?: number } }).doc?.id ?? null
      expect(uploadedVideoId).toBeTruthy()

      const patchItem = await request.patch(`/api/placement-items/${heroPlacementItemId}`, {
        headers,
        data: { backgroundVideo: uploadedVideoId, backgroundVideoMobile: null },
      })
      expect(patchItem.ok()).toBe(true)
    }
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      const headers = { Authorization: `JWT ${adminToken}` }
      if (heroSlotId !== null) {
        await request
          .patch(`/api/slots/${heroSlotId}`, {
            headers,
            data: { showBackdropMedia: initialShowBackdropMedia },
          })
          .catch(() => {})
      }
      if (heroPlacementItemId !== null) {
        await request
          .patch(`/api/placement-items/${heroPlacementItemId}`, {
            headers,
            data: { backgroundVideo: null, backgroundVideoMobile: null },
          })
          .catch(() => {})
      }
      if (uploadedVideoId !== null) {
        await request
          .delete(`/api/background-videos/${uploadedVideoId}`, { headers })
          .catch(() => {})
      }
    }

    for (const staff of [consultant, admin]) {
      if (staff?.id) {
        runHelper(['delete', String(staff.id)])
      }
    }
  })

  test('toggling "Hiện ảnh/video nền ở Hero" OFF in /admin/trang-chu removes hero <img> and <video>, keeps full-brightness HeroFpvHorizon, leaves other blocks untouched, and enforces RBAC', async ({
    browser,
    request,
  }, testInfo) => {
    test.skip(testInfo.project.name === 'mobile', 'Admin + Hero toggle flow runs under desktop')
    test.setTimeout(90_000)

    expect(admin).not.toBeNull()
    expect(heroSlotId).not.toBeNull()

    // 1. RBAC: anonymous and consultant cannot mutate home.hero.showBackdropMedia via API
    const anonPatch = await request.patch(`/api/slots/${heroSlotId}`, {
      data: { showBackdropMedia: false },
    })
    expect([401, 403]).toContain(anonPatch.status())

    const consultantPatch = await request.patch(`/api/slots/${heroSlotId}`, {
      headers: { Authorization: `JWT ${consultantToken}` },
      data: { showBackdropMedia: false },
    })
    expect(consultantPatch.status()).toBe(403)

    // 2. Admin signs in and opens /admin/trang-chu
    const context = await browser.newContext({
      baseURL: testInfo.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
    })

    try {
      const loginRes = await context.request.post('/api/users/login', {
        data: { email: admin!.email, password: admin!.password },
      })
      expect(loginRes.ok()).toBe(true)

      const adminPage = await context.newPage()
      await adminPage.goto('/admin/trang-chu')
      await expect(adminPage.getByTestId('homepage-editor')).toBeVisible({ timeout: 20_000 })

      const heroCard = adminPage.getByTestId('home-block-card-home.hero')
      await expect(heroCard).toContainText('Hiện ảnh/video nền ở Hero')

      const backdropToggle = heroCard.getByTestId('hero-backdrop-media-toggle')
      await expect(backdropToggle).toBeVisible()
      await expect(backdropToggle).toHaveAttribute('aria-checked', 'true')

      // Showreel card must NOT render the Hero-only toggle
      await expect(
        adminPage
          .getByTestId('home-block-card-home.showreel')
          .getByTestId('hero-backdrop-media-toggle'),
      ).toHaveCount(0)

      // 3. Public homepage with toggle ON: renders backdrop media (poster + video) & hasBackdropMedia=true
      const publicPage = await context.newPage()
      await publicPage.emulateMedia({ reducedMotion: 'no-preference' })
      await publicPage.setViewportSize({ width: 1440, height: 900 })
      await publicPage.goto('/', { waitUntil: 'load' })

      const hero = publicPage.locator('section#hero')
      await expect(hero.getByTestId('hero-fpv-horizon')).toHaveAttribute(
        'data-has-backdrop-media',
        'true',
      )
      await expect(hero.getByTestId('hero-showreel-media')).toHaveCount(1)
      await expect(hero.locator('[data-testid="hero-showreel-media"] img')).toHaveCount(1)
      await expect(hero.locator('[data-testid="hero-showreel-media"] video')).toHaveCount(1)

      // 4. Flip toggle OFF in /admin/trang-chu -> Hero removes <img>, <video>, and hero-showreel-media
      await backdropToggle.click()
      await expect(backdropToggle).toHaveAttribute('aria-checked', 'false', { timeout: 15_000 })
      await expect(heroCard).toContainText('Đang ẩn ảnh/video nền')

      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(hero.getByTestId('hero-fpv-horizon')).toBeVisible()
      await expect(hero.getByTestId('hero-fpv-horizon')).toHaveAttribute(
        'data-has-backdrop-media',
        'false',
      )
      await expect(hero.getByTestId('hero-fpv-horizon-canvas')).toBeVisible({ timeout: 10_000 })
      await expect(hero.getByTestId('hero-showreel-media')).toHaveCount(0)
      await expect(hero.locator('img')).toHaveCount(0)
      await expect(hero.locator('video')).toHaveCount(0)

      // Hero copy & primary CTA remain intact; other homepage blocks still render images
      await expect(hero.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(hero.locator('a.bay-btn-primary').first()).toBeVisible()
      const otherSectionImages = await publicPage.locator('main > section:not(#hero) img').count()
      expect(otherSectionImages).toBeGreaterThan(0)

      // 5. Flip toggle back ON -> backdrop media returns cleanly
      await backdropToggle.click()
      await expect(backdropToggle).toHaveAttribute('aria-checked', 'true', { timeout: 15_000 })

      await publicPage.goto('/', { waitUntil: 'load' })
      await expect(hero.getByTestId('hero-fpv-horizon')).toHaveAttribute(
        'data-has-backdrop-media',
        'true',
      )
      await expect(hero.getByTestId('hero-showreel-media')).toHaveCount(1)
      await expect(hero.locator('[data-testid="hero-showreel-media"] img')).toHaveCount(1)

      await publicPage.close()
      await adminPage.close()
    } finally {
      await context.close()
    }
  })
})
