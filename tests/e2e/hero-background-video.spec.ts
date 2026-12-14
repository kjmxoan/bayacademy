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

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseUserJson(output: string): { id: number; email: string; password: string } {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as { id: number; email: string; password: string }
}

test.describe('UX-04 — Hero Background Autoplay Video', () => {
  let adminUser: { id: number; email: string; password: string }
  let adminToken = ''
  let showreelPlacementItemId: number | null = null
  const uploadedVideoIds: number[] = []

  test.beforeAll(async ({ request }) => {
    adminUser = parseUserJson(runHelper(['create-role', 'admin']))
    const loginRes = await request.post('/api/users/login', {
      data: { email: adminUser.email, password: adminUser.password },
    })
    expect(loginRes.status()).toBe(200)
    adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
    expect(adminToken).toBeTruthy()

    // Locate seeded home.showreel placement item
    const slotsRes = await request.get('/api/slots?where[key][equals]=home.showreel&limit=1', {
      headers: { Authorization: `JWT ${adminToken}` },
    })
    expect(slotsRes.status()).toBe(200)
    const slotsJson = (await slotsRes.json()) as { docs?: Array<{ id?: number }> }
    const showreelSlotId = slotsJson.docs?.[0]?.id
    expect(showreelSlotId).toBeTruthy()

    const itemsRes = await request.get(
      `/api/placement-items?where[slot][equals]=${showreelSlotId}&limit=1&depth=0`,
      {
        headers: { Authorization: `JWT ${adminToken}` },
      },
    )
    expect(itemsRes.status()).toBe(200)
    const itemsJson = (await itemsRes.json()) as { docs?: Array<{ id?: number }> }
    showreelPlacementItemId = itemsJson.docs?.[0]?.id ?? null
    expect(showreelPlacementItemId).toBeTruthy()

    // Ensure baseline starts with NO background video configured
    const clearRes = await request.patch(`/api/placement-items/${showreelPlacementItemId}`, {
      headers: { Authorization: `JWT ${adminToken}` },
      data: { backgroundVideo: null, backgroundVideoMobile: null },
    })
    expect(clearRes.status()).toBe(200)
  })

  test.afterAll(async ({ request }) => {
    if (adminToken) {
      if (showreelPlacementItemId) {
        await request
          .patch(`/api/placement-items/${showreelPlacementItemId}`, {
            headers: { Authorization: `JWT ${adminToken}` },
            data: { backgroundVideo: null, backgroundVideoMobile: null },
          })
          .catch(() => {})
      }
      for (const id of uploadedVideoIds) {
        await request
          .delete(`/api/background-videos/${id}`, {
            headers: { Authorization: `JWT ${adminToken}` },
          })
          .catch(() => {})
      }
    }
    if (adminUser?.id) {
      runHelper(['delete', String(adminUser.id)])
    }
  })

  test('renders static poster when unconfigured, defers video src until after load when configured, selects mobile variant <768px, and stays paused on prefers-reduced-motion', async ({
    page,
    request,
  }) => {
    const heroMedia = page.getByTestId('hero-showreel-media')

    // 1. No video configured -> hero matches static poster behavior (zero <video> elements)
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/')
    await expect(heroMedia).toHaveAttribute('data-showreel-autoplay', 'paused')
    await expect(heroMedia.locator('video')).toHaveCount(0)
    await expect(heroMedia.locator('img').first()).toBeVisible()

    // 2. Upload desktop + mobile MP4 fixtures to background-videos and attach to home.showreel
    const sampleMp4 = fs.readFileSync(FIXTURE_MP4_PATH)

    const uploadDesktop = await request.post('/api/background-videos', {
      headers: { Authorization: `JWT ${adminToken}` },
      multipart: {
        _payload: JSON.stringify({
          title: 'E2E Hero Desktop',
          alt: 'Video nền FPV máy tính cho Hero trang chủ',
        }),
        file: {
          name: 'e2e-hero-desktop.mp4',
          mimeType: 'video/mp4',
          buffer: sampleMp4,
        },
      },
    })
    expect(uploadDesktop.status()).toBe(201)
    const desktopJson = (await uploadDesktop.json()) as {
      doc?: { id?: number; url?: string }
    }
    const desktopId = desktopJson.doc?.id
    const desktopUrl = desktopJson.doc?.url ?? ''
    expect(desktopId).toBeTruthy()
    expect(desktopUrl).toMatch(/\/api\/background-videos\/file\/e2e-hero-desktop-[0-9a-f]{8}\.mp4$/)
    uploadedVideoIds.push(desktopId!)

    const uploadMobile = await request.post('/api/background-videos', {
      headers: { Authorization: `JWT ${adminToken}` },
      multipart: {
        _payload: JSON.stringify({
          title: 'E2E Hero Mobile',
          alt: 'Video nền FPV di động cho Hero trang chủ',
        }),
        file: {
          name: 'e2e-hero-mobile.mp4',
          mimeType: 'video/mp4',
          buffer: sampleMp4,
        },
      },
    })
    expect(uploadMobile.status()).toBe(201)
    const mobileJson = (await uploadMobile.json()) as {
      doc?: { id?: number; url?: string }
    }
    const mobileId = mobileJson.doc?.id
    const mobileUrl = mobileJson.doc?.url ?? ''
    expect(mobileId).toBeTruthy()
    expect(mobileUrl).toMatch(/\/api\/background-videos\/file\/e2e-hero-mobile-[0-9a-f]{8}\.mp4$/)
    uploadedVideoIds.push(mobileId!)

    // Verify public HTTP Range 206 + immutable Cache-Control directly over HTTP
    const rangeRes = await request.get(desktopUrl, {
      headers: { Range: 'bytes=0-511' },
    })
    expect(rangeRes.status()).toBe(206)
    expect(rangeRes.headers()['content-type']).toBe('video/mp4')
    expect(rangeRes.headers()['content-range']).toBe(`bytes 0-511/${sampleMp4.byteLength}`)
    expect(rangeRes.headers()['cache-control']).toContain('immutable')

    const attachRes = await request.patch(`/api/placement-items/${showreelPlacementItemId}`, {
      headers: { Authorization: `JWT ${adminToken}` },
      data: {
        backgroundVideo: desktopId,
        backgroundVideoMobile: mobileId,
      },
    })
    expect(attachRes.status()).toBe(200)

    // Verify SSR HTML does NOT embed video src (protects poster LCP before page load)
    const ssrRes = await request.get('/')
    expect(ssrRes.status()).toBe(200)
    const ssrHtml = await ssrRes.text()
    expect(ssrHtml).not.toContain('<video')

    // 3. Desktop visit: video renders with poster, preload="none", muted, playsInline, loop, and assigns src ONLY after page load
    let pageLoaded = false
    const mp4RequestsBeforeLoad: string[] = []
    const mp4RequestsAfterLoad: string[] = []

    const onLoad = () => {
      pageLoaded = true
    }
    const onRequest = (req: { url: () => string }) => {
      const url = req.url()
      if (url.includes('/api/background-videos/file/')) {
        if (pageLoaded) {
          mp4RequestsAfterLoad.push(url)
        } else {
          mp4RequestsBeforeLoad.push(url)
        }
      }
    }
    page.on('load', onLoad)
    page.on('request', onRequest)

    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/', { waitUntil: 'load' })

    const video = page.getByTestId('hero-background-video')
    await expect(video).toBeVisible()
    await expect(video).toHaveAttribute('preload', 'none')
    await expect(video).toHaveAttribute('poster', /.+/)
    await expect(video).toHaveAttribute('data-video-src-ready', 'true')
    await expect(video).toHaveAttribute('src', desktopUrl)

    const videoState = await video.evaluate((el) => {
      const v = el as HTMLVideoElement
      return {
        muted: v.muted,
        loop: v.loop,
        playsInline: v.playsInline,
      }
    })
    expect(videoState.muted).toBe(true)
    expect(videoState.loop).toBe(true)
    expect(videoState.playsInline).toBe(true)
    expect(mp4RequestsBeforeLoad).toEqual([])
    expect(mp4RequestsAfterLoad.length).toBeGreaterThanOrEqual(1)

    // "Showreel" label and "Xem showreel" trigger continue working cleanly
    await expect(page.getByRole('button', { name: /Xem showreel/i })).toBeVisible()

    // Scroll hero out of viewport -> IntersectionObserver pauses playback
    await page.evaluate(() => window.scrollTo(0, 2400))
    await expect
      .poll(async () => video.evaluate((el) => (el as HTMLVideoElement).paused))
      .toBe(true)

    page.off('load', onLoad)
    page.off('request', onRequest)

    // 4. Mobile viewport (< 768px) selects mobile video variant
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/', { waitUntil: 'load' })
    const mobileHeroVideo = page.getByTestId('hero-background-video')
    await expect(mobileHeroVideo).toHaveAttribute('data-video-src-ready', 'true')
    await expect(mobileHeroVideo).toHaveAttribute('src', mobileUrl)

    // 5. prefers-reduced-motion: reduce -> NO video element and ZERO video requests
    const reducedMotionVideoRequests: string[] = []
    const onReducedReq = (req: { url: () => string }) => {
      if (req.url().includes('/api/background-videos/file/')) {
        reducedMotionVideoRequests.push(req.url())
      }
    }
    page.on('request', onReducedReq)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/', { waitUntil: 'networkidle' })

    await expect(heroMedia).toHaveAttribute('data-showreel-autoplay', 'paused')
    await expect(heroMedia.locator('video')).toHaveCount(0)
    await expect(heroMedia.locator('img').first()).toBeVisible()
    expect(reducedMotionVideoRequests).toEqual([])
    page.off('request', onReducedReq)
  })
})
