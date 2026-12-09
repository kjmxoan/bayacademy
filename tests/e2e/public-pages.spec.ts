import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, request as playwrightRequest, test } from '@playwright/test'

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')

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

function makeRichText(text: string) {
  return {
    root: {
      type: 'root',
      version: 1,
      direction: 'ltr',
      format: '',
      indent: 0,
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr',
          format: '',
          indent: 0,
          textFormat: 0,
          textStyle: '',
          children: [
            {
              type: 'text',
              version: 1,
              text,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
            },
          ],
        },
      ],
    },
  }
}

test.describe('E4-05 & E4-06 — Course student stories, public pages, filters, pagination, preview, and zero 404 homepage links', () => {
  test('E4-06 homepage link audit: every internal link rendered on homepage returns non-404 (HTTP 200)', async ({
    page,
    request,
  }) => {
    test.setTimeout(60_000)
    await page.goto('/')

    const internalLinks = await page.evaluate(() => {
      const anchors = Array.from(document.querySelectorAll('a[href]'))
      const unique = new Set<string>()
      for (const anchor of anchors) {
        const href = anchor.getAttribute('href')?.trim() ?? ''
        if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/admin')) {
          continue
        }
        const withoutHash = href.split('#')[0] || '/'
        // Skip transient E2E records created/deleted concurrently by sibling browser projects locally
        if (withoutHash.includes('e2e-')) {
          continue
        }
        unique.add(withoutHash)
      }
      return Array.from(unique)
    })

    expect(internalLinks.length).toBeGreaterThanOrEqual(8)
    expect(internalLinks.some((href) => href === '/courses' || href === '/courses/')).toBe(true)
    expect(internalLinks.some((href) => href === '/projects' || href === '/projects/')).toBe(true)
    expect(internalLinks.some((href) => href === '/blog' || href === '/blog/')).toBe(true)
    expect(internalLinks.some((href) => href.startsWith('/p/'))).toBe(true)

    const failures: Array<{ href: string; status: number }> = []
    for (const href of internalLinks) {
      const res = await request.get(href)
      if (res.status() === 404 || res.status() >= 400) {
        failures.push({ href, status: res.status() })
      }
    }

    expect(failures, `Homepage internal links failed: ${JSON.stringify(failures)}`).toEqual([])
  })

  test('E4-05 (AC-STY-02): shows published course stories with click-to-play video facade, hides draft/other-course stories and empty slot, and revalidates on edit', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))

    let token = ''
    let courseAId: number | null = null
    let courseBId: number | null = null
    let courseEmptyId: number | null = null
    const storyIds: number[] = []

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const slugA = `e2e-sty-course-a-${suffix}`
      const slugB = `e2e-sty-course-b-${suffix}`
      const slugEmpty = `e2e-sty-course-empty-${suffix}`

      const resA = await request.post('/api/courses', {
        headers: authHeaders,
        data: { title: `[E2E] Khóa A ${suffix}`, slug: slugA, _status: 'published' },
      })
      const resB = await request.post('/api/courses', {
        headers: authHeaders,
        data: { title: `[E2E] Khóa B ${suffix}`, slug: slugB, _status: 'published' },
      })
      const resEmpty = await request.post('/api/courses', {
        headers: authHeaders,
        data: { title: `[E2E] Khóa Trống ${suffix}`, slug: slugEmpty, _status: 'published' },
      })
      expect(resA.ok() && resB.ok() && resEmpty.ok()).toBe(true)
      courseAId = ((await resA.json()) as { doc: { id: number } }).doc.id
      courseBId = ((await resB.json()) as { doc: { id: number } }).doc.id
      courseEmptyId = ((await resEmpty.json()) as { doc: { id: number } }).doc.id

      const publishedStoryATitle = `[E2E] Câu chuyện học viên A ${suffix}`
      const draftStoryATitle = `[E2E] Câu chuyện nháp A ${suffix}`
      const publishedStoryBTitle = `[E2E] Câu chuyện học viên B ${suffix}`

      const storyARes = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: publishedStoryATitle,
          slug: `e2e-story-a-${suffix}`,
          studentName: 'Nguyễn Minh A',
          course: courseAId,
          outcomeHeadline: 'Nhận dự án FPV thương mại sau 6 tuần',
          summary: 'Hành trình từ chưa từng cầm tay điều khiển tới quay sự kiện.',
          consentConfirmed: true,
          consentNote: 'Đồng ý qua Zalo cho kiểm thử E2E.',
          videos: [
            {
              provider: 'youtube',
              url: 'https://youtu.be/M7lc1UVf-VE',
              title: 'Video sản phẩm học viên Minh A',
              featured: true,
            },
          ],
          _status: 'published',
        },
      })
      const storyDraftRes = await request.post('/api/student-stories?draft=true', {
        headers: authHeaders,
        data: {
          title: draftStoryATitle,
          slug: `e2e-story-a-draft-${suffix}`,
          studentName: 'Lê Nháp A',
          course: courseAId,
          outcomeHeadline: 'Chưa xuất bản',
          consentConfirmed: false,
          _status: 'draft',
        },
      })
      const storyBRes = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: publishedStoryBTitle,
          slug: `e2e-story-b-${suffix}`,
          studentName: 'Trần Lan B',
          course: courseBId,
          outcomeHeadline: 'Nhận job Flycam du lịch',
          consentConfirmed: true,
          consentNote: 'Đồng ý qua email cho kiểm thử E2E.',
          _status: 'published',
        },
      })
      expect(storyARes.ok() && storyDraftRes.ok() && storyBRes.ok()).toBe(true)
      const storyAId = ((await storyARes.json()) as { doc: { id: number } }).doc.id
      storyIds.push(
        storyAId,
        ((await storyDraftRes.json()) as { doc: { id: number } }).doc.id,
        ((await storyBRes.json()) as { doc: { id: number } }).doc.id,
      )

      // Course A: shows ONLY published story A, NOT draft story A and NOT story B
      await page.goto(`/courses/${slugA}/`)
      const storiesSection = page.locator('section[data-slot-key="course.stories"]')
      await expect(storiesSection).toBeVisible()
      await expect(storiesSection).toContainText('Học viên khóa này đang làm gì')
      await expect(storiesSection.locator('[data-testid="course-story-card"]')).toHaveCount(1)
      await expect(storiesSection).toContainText(publishedStoryATitle)
      await expect(storiesSection).not.toContainText(draftStoryATitle)
      await expect(storiesSection).not.toContainText(publishedStoryBTitle)

      // BR-VID-02: zero YouTube iframes before click; mounts youtube-nocookie on play click
      const storyFacade = storiesSection
        .locator('[data-testid="video-facade"][data-video-provider="youtube"]')
        .first()
      await expect(storiesSection.locator('iframe')).toHaveCount(0)
      await expect(storyFacade).toHaveAttribute('data-video-state', 'poster')
      await storyFacade.getByRole('button', { name: /Phát video:/ }).click()
      await expect(storyFacade).toHaveAttribute('data-video-state', 'playing')
      const iframe = storyFacade.locator('iframe')
      await expect(iframe).toHaveCount(1)
      await expect(iframe).toHaveAttribute('src', /youtube-nocookie\.com\/embed\/M7lc1UVf-VE/)

      // Revalidation: editing story A updates /courses/{slugA}/ on next visit
      const updatedStoryTitle = `[E2E] Câu chuyện học viên A Đã Sửa ${suffix}`
      const patchStoryRes = await request.patch(`/api/student-stories/${storyAId}`, {
        headers: authHeaders,
        data: { title: updatedStoryTitle, _status: 'published' },
      })
      expect(patchStoryRes.ok()).toBe(true)

      await page.goto(`/courses/${slugA}/`, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('section[data-slot-key="course.stories"]')).toContainText(
        updatedStoryTitle,
      )

      // Course without stories: hides the entire course.stories section
      await page.goto(`/courses/${slugEmpty}/`, { waitUntil: 'domcontentloaded' })
      await expect(page.locator('section[data-slot-key="course.stories"]')).toHaveCount(0)
    } finally {
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const id of storyIds) {
          await request
            .delete(`/api/student-stories/${id}`, { headers: authHeaders })
            .catch(() => {})
        }
        for (const id of [courseAId, courseBId, courseEmptyId]) {
          if (id !== null) {
            await request.delete(`/api/courses/${id}`, { headers: authHeaders }).catch(() => {})
          }
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('E4-06 /courses/: filters by parent term including all child terms (BR-TAX-03), narrows by child term, and uses 1-column mobile layout', async ({
    page,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'mobile'

    // All courses
    await page.goto('/courses/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Chương trình đào tạo')
    const allCards = page.locator('[data-testid="course-catalog-card"]')
    expect(await allCards.count()).toBeGreaterThanOrEqual(8)

    // Zero horizontal overflow & 1-column grid on mobile (375px)
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    )
    expect(hasOverflow).toBe(false)

    if (isMobile) {
      const box0 = await allCards.nth(0).boundingBox()
      const box1 = await allCards.nth(1).boundingBox()
      expect(box0).not.toBeNull()
      expect(box1).not.toBeNull()
      if (box0 && box1) {
        // 1 column: second card sits below first card with matching left x
        expect(Math.abs(box0.x - box1.x)).toBeLessThanOrEqual(2)
        expect(box1.y).toBeGreaterThan(box0.y + box0.height - 4)
      }
    }

    // Filter by parent term via CMS vocabulary key (?linh-vuc=flycam) -> includes both child terms
    await page.goto('/courses/?linh-vuc=flycam')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Flycam')
    await expect(page.locator('[data-testid="courses-grid"]')).toContainText('Flycam Ready to Fly')
    await expect(page.locator('[data-testid="courses-grid"]')).toContainText('Flycam Cinematic')
    await expect(page.locator('[data-testid="courses-grid"]')).not.toContainText('Paramotor')

    // Sub-filter bar exposes child terms and narrows to selected child term only
    const subFilterNav = page.locator('[data-testid="course-subfilter-nav"]')
    await expect(subFilterNav).toBeVisible()
    await subFilterNav.getByRole('link', { name: 'Cinematic', exact: true }).click()
    await expect(page).toHaveURL(/\/courses\/?\?linh-vuc=flycam-cinematic/)
    await expect(page.locator('[data-testid="courses-grid"]')).toContainText('Flycam Cinematic')
    await expect(page.locator('[data-testid="courses-grid"]')).not.toContainText(
      'Flycam Ready to Fly',
    )

    // Tracking/unknown keys and invalid slugs are ignored safely (200 OK, unfiltered list)
    const noisyRes = await page.goto(
      '/courses/?utm_source=fb&fbclid=abc&nhom=flycam&linh-vuc=INVALID_SLUG!!',
    )
    expect(noisyRes?.status()).toBe(200)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Chương trình đào tạo')
    expect(
      await page.locator('[data-testid="course-catalog-card"]').count(),
    ).toBeGreaterThanOrEqual(8)
  })

  test('E4-06 /blog/, /blog/{slug}/, /p/{slug}/, and /service/{slug}/: renders content, pagination, video facade, SEO, 404, and admin draft preview', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const anonRequest = await playwrightRequest.newContext({
      baseURL: testInfo.project.use.baseURL,
    })

    let token = ''
    const createdPostIds: number[] = []
    let draftPageId: number | null = null
    let publishedServiceId: number | null = null
    let draftServiceId: number | null = null

    try {
      // Missing routes return real HTTP 404
      expect((await anonRequest.get('/blog/bai-viet-khong-ton-tai-404/')).status()).toBe(404)
      expect((await anonRequest.get('/p/trang-khong-ton-tai-404/')).status()).toBe(404)
      expect((await anonRequest.get('/service/dich-vu-khong-ton-tai-404/')).status()).toBe(404)

      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      // Create 4 published posts (with 3 seeded posts = 7+ total > BLOG_PAGE_SIZE=6 -> 2+ pages) + 1 draft post
      const videoPostSlug = `e2e-post-video-${suffix}`
      const videoPostTitle = `[E2E] Bài viết có video ${suffix}`
      for (let i = 0; i < 4; i += 1) {
        const isVideoPost = i === 0
        const postRes = await request.post('/api/posts', {
          headers: authHeaders,
          data: {
            title: isVideoPost ? videoPostTitle : `[E2E] Bài viết phân trang ${i} ${suffix}`,
            slug: isVideoPost ? videoPostSlug : `e2e-post-page-${i}-${suffix}`,
            excerpt: `Tóm tắt bài viết kiểm thử ${i}.`,
            body: makeRichText(`Nội dung chi tiết bài viết kiểm thử số ${i}.`),
            publishedAt: new Date(Date.now() - i * 60_000).toISOString(),
            ...(isVideoPost
              ? {
                  videos: [
                    {
                      provider: 'youtube',
                      url: 'https://youtu.be/dQw4w9WgXcQ',
                      title: 'Video minh họa bài viết E2E',
                      featured: true,
                    },
                  ],
                }
              : {}),
            _status: 'published',
          },
        })
        expect(postRes.ok()).toBe(true)
        createdPostIds.push(((await postRes.json()) as { doc: { id: number } }).doc.id)
      }

      const draftPostSlug = `e2e-post-draft-${suffix}`
      const draftPostTitle = `[E2E Draft] Bài viết nháp ${suffix}`
      const draftPostRes = await request.post('/api/posts?draft=true', {
        headers: authHeaders,
        data: {
          title: draftPostTitle,
          slug: draftPostSlug,
          excerpt: 'Bài viết nháp kiểm thử preview.',
          body: makeRichText('Nội dung bản nháp bài viết.'),
          _status: 'draft',
        },
      })
      expect(draftPostRes.ok()).toBe(true)
      createdPostIds.push(((await draftPostRes.json()) as { doc: { id: number } }).doc.id)

      // Create draft page + published & draft services
      const draftPageSlug = `e2e-page-draft-${suffix}`
      const draftPageTitle = `[E2E Draft] Trang nháp ${suffix}`
      const draftPageRes = await request.post('/api/pages?draft=true', {
        headers: authHeaders,
        data: {
          title: draftPageTitle,
          slug: draftPageSlug,
          summary: 'Tóm tắt trang nháp.',
          body: makeRichText('Nội dung trang nháp chỉ xem qua preview.'),
          _status: 'draft',
        },
      })
      expect(draftPageRes.ok()).toBe(true)
      draftPageId = ((await draftPageRes.json()) as { doc: { id: number } }).doc.id

      const pubServiceSlug = `e2e-service-pub-${suffix}`
      const pubServiceTitle = `[E2E] Dịch vụ xin giấy phép bay ${suffix}`
      const pubServiceRes = await request.post('/api/services', {
        headers: authHeaders,
        data: {
          title: pubServiceTitle,
          slug: pubServiceSlug,
          summary: 'Hỗ trợ trọn gói thủ tục xin phép bay UAV.',
          priceNote: 'Từ 3.500.000 ₫ / hồ sơ',
          ctaType: 'contact',
          body: makeRichText('Quy trình chuẩn bị hồ sơ và nộp cấp phép bay.'),
          _status: 'published',
        },
      })
      expect(pubServiceRes.ok()).toBe(true)
      publishedServiceId = ((await pubServiceRes.json()) as { doc: { id: number } }).doc.id

      const draftServiceSlug = `e2e-service-draft-${suffix}`
      const draftServiceTitle = `[E2E Draft] Dịch vụ nháp ${suffix}`
      const draftServiceRes = await request.post('/api/services?draft=true', {
        headers: authHeaders,
        data: {
          title: draftServiceTitle,
          slug: draftServiceSlug,
          summary: 'Dịch vụ đang soạn nháp.',
          ctaType: 'form',
          _status: 'draft',
        },
      })
      expect(draftServiceRes.ok()).toBe(true)
      draftServiceId = ((await draftServiceRes.json()) as { doc: { id: number } }).doc.id

      // 1) /blog/ pagination works and invalid/tracking params fall back safely (200 OK, page 1)
      const noisyBlogRes = await page.goto('/blog/?utm_source=a&fbclid=b&page=999&trash=1')
      expect(noisyBlogRes?.status()).toBe(200)
      await expect(page.locator('[data-testid="blog-list-card"]')).toHaveCount(6, {
        timeout: 10_000,
      })
      await page.goto('/blog/')
      await expect(page.locator('[data-testid="blog-list-card"]')).toHaveCount(6, {
        timeout: 10_000,
      })
      const pagination = page.locator('[data-testid="blog-pagination"]')
      await expect(pagination).toBeVisible()
      const page2Link = pagination.getByRole('link', { name: '2', exact: true })
      await page2Link.click()
      await expect(page).toHaveURL(/\/blog\/?\?page=2/)
      await expect(pagination.getByRole('link', { name: '2', exact: true })).toHaveAttribute(
        'aria-current',
        'page',
      )
      await expect
        .poll(() => page.locator('[data-testid="blog-list-card"]').count(), { timeout: 10_000 })
        .toBeGreaterThanOrEqual(1)

      // 2) /blog/{slug}/ renders rich text, MediaPlaceholder (no cover), VideoFacade click-to-play, and SEO metadata
      await page.goto(`/blog/${videoPostSlug}/`)
      await expect(page.getByRole('heading', { level: 1 })).toContainText(videoPostTitle)
      await expect(page.locator('[data-testid="media-placeholder"]').first()).toBeVisible()
      await expect(page.locator('[data-testid="blog-detail-body"]')).toContainText(
        'Nội dung chi tiết bài viết kiểm thử số 0.',
      )
      const blogVideoSection = page.locator('[data-testid="blog-videos-section"]')
      await expect(blogVideoSection).toBeVisible()
      await expect(blogVideoSection.locator('iframe')).toHaveCount(0)
      const blogFacade = blogVideoSection
        .locator('[data-testid="video-facade"][data-video-provider="youtube"]')
        .first()
      await expect(blogFacade).toHaveAttribute('data-video-state', 'poster')
      await blogFacade.getByRole('button', { name: /Phát video:/ }).click()
      await expect(blogFacade).toHaveAttribute('data-video-state', 'playing')
      await expect(blogFacade.locator('iframe')).toHaveAttribute(
        'src',
        /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ/,
      )
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`/blog/${videoPostSlug}/$`),
      )
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
        'content',
        new RegExp(videoPostTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      )

      // 3) /p/{slug}/ seeded published page renders with SEO metadata
      await page.goto('/p/vi-sao-chon-bay-thuc-hanh-moi-buoi/', { waitUntil: 'domcontentloaded' })
      await expect(page.getByRole('heading', { level: 1 })).toContainText('Bay thật mỗi buổi')
      await expect(page.locator('[data-testid="static-page-body"]')).toBeVisible()
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        /\/p\/vi-sao-chon-bay-thuc-hanh-moi-buoi\/$/,
      )

      // 4) /service/{slug}/ published service renders priceNote, rich text, orange CTA, and SEO metadata
      await page.goto(`/service/${pubServiceSlug}/`)
      await expect(page.getByRole('heading', { level: 1 })).toContainText(pubServiceTitle)
      await expect(page.locator('[data-testid="service-price-note"]')).toHaveText(
        'Từ 3.500.000 ₫ / hồ sơ',
      )
      await expect(page.locator('[data-testid="service-cta-actions"]')).toContainText(
        'Liên hệ tư vấn qua Zalo',
      )
      await expect(page.locator('[data-testid="service-detail-body"]')).toContainText(
        'Quy trình chuẩn bị hồ sơ',
      )
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`/service/${pubServiceSlug}/$`),
      )

      // 5) Drafts return real 404 for guests & /api/preview returns 403 for guests
      expect((await anonRequest.get(`/blog/${draftPostSlug}/`)).status()).toBe(404)
      expect((await anonRequest.get(`/p/${draftPageSlug}/`)).status()).toBe(404)
      expect((await anonRequest.get(`/service/${draftServiceSlug}/`)).status()).toBe(404)

      for (const [col, slug] of [
        ['posts', draftPostSlug],
        ['pages', draftPageSlug],
        ['services', draftServiceSlug],
      ] as const) {
        const guestPreview = await anonRequest.get(`/api/preview?collection=${col}&slug=${slug}`, {
          maxRedirects: 0,
        })
        expect(guestPreview.status()).toBe(403)
      }

      // 6) Authenticated admin can preview draft posts, pages, and services via /api/preview
      const browserLogin = await page.request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(browserLogin.ok()).toBe(true)

      // Wait for networkidle on each preview navigation so any background Next.js <Link> prefetch
      // (including DraftPreviewBanner's /api/preview/exit link in production mode) settles before
      // the next /api/preview redirect sets __prerender_bypass.
      const openDraftPreview = async (
        collection: 'posts' | 'pages' | 'services',
        slug: string,
        expectedUrl: RegExp,
        expectedTitle: string,
      ) => {
        await expect
          .poll(
            async () => {
              const res = await page.goto(`/api/preview?collection=${collection}&slug=${slug}`, {
                waitUntil: 'networkidle',
              })
              return res?.status() ?? 0
            },
            { timeout: 15_000, intervals: [200, 500, 1000] },
          )
          .toBe(200)
        await expect(page).toHaveURL(expectedUrl)
        await expect(page.locator('[data-testid="draft-preview-banner"]')).toBeVisible({
          timeout: 10_000,
        })
        await expect(page.getByRole('heading', { level: 1 })).toContainText(expectedTitle)
      }

      await openDraftPreview(
        'posts',
        draftPostSlug,
        new RegExp(`/blog/${draftPostSlug}/?$`),
        draftPostTitle,
      )
      await openDraftPreview(
        'pages',
        draftPageSlug,
        new RegExp(`/p/${draftPageSlug}/?$`),
        draftPageTitle,
      )
      await openDraftPreview(
        'services',
        draftServiceSlug,
        new RegExp(`/service/${draftServiceSlug}/?$`),
        draftServiceTitle,
      )

      // Exit preview -> draft pages return 404 again
      const exitRes = await page.request.get(
        `/api/preview/exit?redirect=${encodeURIComponent(`/blog/${draftPostSlug}/`)}`,
        { maxRedirects: 0 },
      )
      expect(exitRes.status()).toBe(307)
      await expect
        .poll(async () => (await page.request.get(`/blog/${draftPostSlug}/`)).status(), {
          timeout: 10_000,
        })
        .toBe(404)
    } finally {
      await anonRequest.dispose()
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const id of createdPostIds) {
          await request.delete(`/api/posts/${id}`, { headers: authHeaders }).catch(() => {})
        }
        if (draftPageId !== null) {
          await request
            .delete(`/api/pages/${draftPageId}`, { headers: authHeaders })
            .catch(() => {})
        }
        for (const id of [publishedServiceId, draftServiceId]) {
          if (id !== null) {
            await request.delete(`/api/services/${id}`, { headers: authHeaders }).catch(() => {})
          }
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })
})
