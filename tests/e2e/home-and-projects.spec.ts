import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

function runEditorHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseEditorJson(output: string): { id: number; email: string; password: string } {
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

test.describe('E3-03 / E3-04 / E3-07 — Homepage blocks, empty slot hiding, revalidation, and /projects', () => {
  for (const viewport of [
    { label: '1440px desktop', width: 1440, height: 900 },
    { label: '375px mobile', width: 375, height: 812 },
  ] as const) {
    test(`renders dynamic homepage blocks in slot order, hides empty slots (AC-PLC-04), and defers video iframes (AC-VID-03) on ${viewport.label}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: viewport.width, height: viewport.height })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/')

      // Zero horizontal page overflow
      const hasHorizontalOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(hasHorizontalOverflow).toBe(false)

      // Verify rendered slot sections follow configured order
      const renderedSlotKeys = await page
        .locator('section[data-slot-key]')
        .evaluateAll((elements) => elements.map((el) => el.getAttribute('data-slot-key')))

      expect(renderedSlotKeys).toEqual([
        'home.hero',
        'home.hot_trend',
        'home.courses',
        'home.schedule',
        'home.projects',
        'home.student_stories',
        'home.why_bay',
        'home.community',
      ])

      // Point 1 (BR-FLG-01 / AC-NAV-01): BAY Store must be hidden in both header and footer when store flag is off
      await expect(
        page.locator('header').first().getByRole('link', { name: 'BAY Store' }),
      ).toHaveCount(0)
      await expect(
        page.locator('footer').first().getByRole('link', { name: 'BAY Store' }),
      ).toHaveCount(0)
      await expect(page.locator('footer').first()).not.toContainText('BAY Store')

      // AC-PLC-04: empty/disabled slot (home.store) must NOT render any section in HTML
      await expect(page.locator('section[data-slot-key="home.store"]')).toHaveCount(0)

      // Hero honors prefers-reduced-motion (stays paused on poster)
      const heroMedia = page.locator('[data-testid="hero-showreel-media"]')
      await expect(heroMedia).toHaveAttribute('data-showreel-autoplay', 'paused')
      await expect(heroMedia.locator('video')).toHaveCount(0)

      // Point 2: HotTrend & Community cards render non-empty Vietnamese type badges with opaque background
      const hotTrend = page.locator('section[data-slot-key="home.hot_trend"]')
      await expect(hotTrend.getByText('Khóa học', { exact: true }).first()).toBeVisible()
      await expect(hotTrend.getByText('Bài viết', { exact: true }).first()).toBeVisible()
      await expect(hotTrend.getByText('Dự án', { exact: true }).first()).toBeVisible()

      const community = page.locator('section[data-slot-key="home.community"]')
      await expect(community.getByText('Bài viết', { exact: true }).first()).toBeVisible()

      for (const section of [hotTrend, community]) {
        const badgeChecks = await section
          .locator('[data-testid="card-type-badge"]')
          .evaluateAll((elements) =>
            elements.map((el) => ({
              text: el.textContent?.trim() ?? '',
              bg: window.getComputedStyle(el).backgroundColor,
            })),
          )
        expect(badgeChecks.length).toBeGreaterThan(0)
        for (const badge of badgeChecks) {
          expect(badge.text.length).toBeGreaterThan(0)
          expect(badge.bg).not.toBe('rgba(0, 0, 0, 0)')
          expect(badge.bg).not.toBe('transparent')
        }
      }

      // CourseGrid displays dynamic taxonomy groups with "Từ ..." prices and status badges
      // Exclude any stray `[E2E]` courses so unrelated E2E fixtures never break seeded group count checks.
      const courseGrid = page.locator('section[data-slot-key="home.courses"]')
      const seededCourseGroups = courseGrid
        .locator('[data-testid="course-group-card"]')
        .filter({ hasNotText: '[E2E]' })
      await expect(seededCourseGroups).toHaveCount(4)
      await expect(courseGrid.getByText(/Từ [\d.]+\s₫/).first()).toBeVisible()

      // ScheduleList renders upcoming classes with concise schedule notes (with hover title) and CTAs
      const schedule = page.locator('section[data-slot-key="home.schedule"]')
      const firstScheduleNote = schedule.locator('[data-testid="schedule-note"]').first()
      await expect(firstScheduleNote).toHaveAttribute('title', /.+/)
      const registerLink = schedule.getByRole('link', { name: 'Đăng ký', exact: true }).first()
      await expect(registerLink).toBeVisible()
      await expect(registerLink).toHaveAttribute('href', /^\/courses\/[a-z0-9-]+\/?$/)

      const waitlistLink = schedule
        .getByRole('link', { name: 'Đăng ký đợt sau', exact: true })
        .first()
      await expect(waitlistLink).toBeVisible()
      await expect(waitlistLink).toHaveAttribute('href', /^\/courses\/[a-z0-9-]+\/?$/)

      // Point 6: ProjectFeatureGrid renders in dark theme with 1 large featured + 2 compact secondary cards
      const projectsSection = page.locator('section[data-slot-key="home.projects"]')
      await expect(projectsSection).toHaveAttribute('data-theme', 'dark')
      await expect(projectsSection.locator('[data-testid="project-featured-card"]')).toHaveCount(1)
      await expect(projectsSection.locator('[data-testid="project-secondary-card"]')).toHaveCount(2)

      // Point 5: WhyBay renders 4 value pillars (icon, index, title, short summary), NOT instructor cards
      const whyBay = page.locator('section[data-slot-key="home.why_bay"]')
      const whyBayCards = whyBay.locator('[data-testid="why-bay-card"]')
      await expect(whyBayCards).toHaveCount(4)
      await expect(whyBay.locator('img')).toHaveCount(0)
      await expect(whyBay.locator('svg')).toHaveCount(4)
      await expect(whyBay.getByText('Bay thật mỗi buổi')).toBeVisible()
      await expect(whyBay.getByText('Giảng viên đang hành nghề')).toBeVisible()
      await expect(whyBay.getByText('Thiết bị được cấp')).toBeVisible()
      await expect(whyBay.getByText('Hỗ trợ pháp lý và việc làm')).toBeVisible()

      // AC-VID-03: ZERO YouTube/Vimeo iframes exist in initial DOM
      await expect(page.locator('iframe')).toHaveCount(0)

      // Clicking play on a YouTube project façade mounts youtube-nocookie iframe
      const youtubeFacade = projectsSection
        .locator('[data-testid="video-facade"][data-video-provider="youtube"]')
        .first()
      await expect(youtubeFacade).toHaveAttribute('data-video-state', 'poster')
      await youtubeFacade.getByRole('button', { name: /Phát video:/ }).click()
      await expect(youtubeFacade).toHaveAttribute('data-video-state', 'playing')
      const iframe = youtubeFacade.locator('iframe')
      await expect(iframe).toHaveCount(1)
      await expect(iframe).toHaveAttribute(
        'src',
        /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1/,
      )
      await expect(iframe).toHaveAttribute('loading', 'lazy')
    })
  }

  test('AC-VID-03: /projects/ lists projects with taxonomy filter and /projects/{slug}/ renders SEO metadata and façade click-to-play', async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/projects/')

    await expect(page).toHaveTitle(/Dự án thực tế/)
    await expect(page.getByRole('heading', { level: 1, name: 'Dự án thực tế' })).toBeVisible()
    await expect(page.locator('[data-testid="project-list-card"]')).toHaveCount(3)
    await expect(page.locator('iframe')).toHaveCount(0)

    // Filter dynamically by seeded taxonomy term
    await page.getByRole('link', { name: 'Cinematic', exact: true }).click()
    await expect(page).toHaveURL(/\/projects\/?\?loai-job=cinematic/)
    await expect(page.locator('[data-testid="project-list-card"]')).toHaveCount(1)

    // Navigate to project detail page
    const detailLink = page
      .locator('[data-testid="project-list-card"]')
      .first()
      .getByRole('link', { name: /Chi tiết/ })
    await detailLink.click()

    await expect(page).toHaveURL(/\/projects\/du-an-mau-quay-fpv-le-hoi-am-nhac\/?$/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
      'Quay FPV xuyên sân khấu Lễ hội Âm nhạc Hà Nội',
    )

    // Basic SEO metadata checks
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href')
    expect(canonical).toMatch(/\/projects\/du-an-mau-quay-fpv-le-hoi-am-nhac\/$/)
    const metaDesc = await page.locator('meta[name="description"]').getAttribute('content')
    expect(metaDesc?.trim().length).toBeGreaterThan(10)
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content')
    expect(ogTitle).toBeTruthy()

    // AC-VID-03: zero iframe before click, youtube-nocookie iframe after click
    await expect(page.locator('iframe')).toHaveCount(0)
    const detailFacade = page.locator('[data-testid="video-facade"]').first()
    await detailFacade.getByRole('button', { name: /Phát video:/ }).click()
    const iframe = detailFacade.locator('iframe')
    await expect(iframe).toHaveCount(1)
    await expect(iframe).toHaveAttribute(
      'src',
      /^https:\/\/www\.youtube-nocookie\.com\/embed\/[A-Za-z0-9_-]{11}\?autoplay=1/,
    )

    // Related course CTA links to /courses/{slug}/
    const courseCta = page.getByRole('link', { name: 'Đăng ký', exact: true }).first()
    await expect(courseCta).toHaveAttribute('href', /^\/courses\/[a-z0-9-]+\/?$/)

    // Non-existent project slug returns 404
    const missingRes = await request.get('/projects/du-an-khong-ton-tai-404/')
    expect(missingRes.status()).toBe(404)
  })

  test('AC-PLC-07: editing a course pinned in Hot Trend immediately reflects the updated title on next homepage load', async ({
    page,
    request,
  }, testInfo) => {
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const editor = parseEditorJson(runEditorHelper(['create']))

    let createdCourseId: number | null = null
    let createdPlacementId: number | null = null
    let token = ''

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: editor.email, password: editor.password },
      })
      expect(loginRes.ok()).toBe(true)
      const loginBody = (await loginRes.json()) as { token?: string }
      token = loginBody.token ?? ''
      expect(token.length).toBeGreaterThan(0)

      const authHeaders = { Authorization: `JWT ${token}` }

      const slotRes = await request.get('/api/slots?where[key][equals]=home.hot_trend&limit=1', {
        headers: authHeaders,
      })
      expect(slotRes.ok()).toBe(true)
      const slotData = (await slotRes.json()) as { docs: Array<{ id: number }> }
      const hotTrendSlotId = slotData.docs[0]?.id
      expect(hotTrendSlotId).toBeDefined()

      // Warm homepage cache before creating/updating
      await page.goto('/')

      const initialTitle = `[E2E] Khóa Hot Trend ban đầu ${suffix}`
      const createCourseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: initialTitle,
          slug: `e2e-hot-trend-${suffix}`,
          summary: 'Khóa tạm phục vụ kiểm thử AC-PLC-07.',
          acceptsWaitlist: true,
          _status: 'published',
        },
      })
      expect(createCourseRes.ok()).toBe(true)
      const createdCourseBody = (await createCourseRes.json()) as { doc: { id: number } }
      createdCourseId = createdCourseBody.doc.id

      const createPlacementRes = await request.post('/api/placement-items', {
        headers: authHeaders,
        data: {
          slot: hotTrendSlotId,
          content: { relationTo: 'courses', value: createdCourseId },
          order: -100,
          note: `E2E AC-PLC-07 ${suffix}`,
        },
      })
      expect(createPlacementRes.ok()).toBe(true)
      const createdPlacementBody = (await createPlacementRes.json()) as { doc: { id: number } }
      createdPlacementId = createdPlacementBody.doc.id

      // Verify initial pinned course appears on homepage
      await page.goto('/')
      await expect(
        page.locator('section[data-slot-key="home.hot_trend"]').getByText(initialTitle),
      ).toBeVisible()

      // AC-PLC-07: Editor edits the course title -> homepage immediately reflects updated title on next load
      const updatedTitle = `[E2E] Khóa Hot Trend đã sửa ${suffix}`
      const patchCourseRes = await request.patch(`/api/courses/${createdCourseId}`, {
        headers: authHeaders,
        data: { title: updatedTitle, _status: 'published' },
      })
      expect(patchCourseRes.ok()).toBe(true)

      await page.goto('/')
      await expect(
        page.locator('section[data-slot-key="home.hot_trend"]').getByText(updatedTitle),
      ).toBeVisible()
    } finally {
      const authHeaders = token ? { Authorization: `JWT ${token}` } : undefined
      if (createdPlacementId !== null && authHeaders) {
        await request
          .delete(`/api/placement-items/${createdPlacementId}`, { headers: authHeaders })
          .catch(() => {})
      }
      if (createdCourseId !== null) {
        runEditorHelper(['delete-course', String(createdCourseId)])
      }
      runEditorHelper(['delete', String(editor.id)])
    }
  })
})
