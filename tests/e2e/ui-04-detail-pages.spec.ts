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

test.describe('UI-04 — BAY Return Home detail pages & /content/[slug] permanent redirects', () => {
  test('Course detail (/courses/[slug]/): dark hero, keyboard collapsible curriculum, conditional certificate, sticky tuition box (desktop) vs above curriculum (390px), and consult CTA focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/courses/chung-chi-uav-hang-a/')

    // Dark hero + transparent header at top
    const hero = page.locator('[data-testid="detail-hero"]')
    await expect(hero).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('header').first()).toHaveAttribute('data-header-state', 'transparent')
    const backLink = hero.locator('[data-testid="detail-back-link"]')
    await expect(backLink).toHaveText('← Khám phá BAY')
    await expect(backLink).toHaveAttribute('href', '/courses/')
    await expect(hero.locator('[data-testid="detail-eyebrow"]')).toHaveText(
      'BAY ACADEMY / KHÓA HỌC',
    )

    // Conditional "Về chứng chỉ" appears on certificate course
    await expect(page.locator('[data-testid="course-section-certificate"]')).toBeVisible()

    // Collapsible curriculum expands/collapses via keyboard (Enter & Space)
    const firstCurriculumItem = page.locator('[data-testid="course-curriculum-item"]').first()
    await expect(firstCurriculumItem).toBeVisible()
    const summary = firstCurriculumItem.locator('summary')
    await summary.focus()
    await expect(firstCurriculumItem).toHaveAttribute('open', '')

    await page.keyboard.press('Enter')
    await expect(firstCurriculumItem).not.toHaveAttribute('open', '')

    await page.keyboard.press('Space')
    await expect(firstCurriculumItem).toHaveAttribute('open', '')

    // Desktop sticky tuition box sits to the right of curriculum and has position: sticky
    const tuitionCard = page.locator('[data-testid="course-tuition-card"]')
    await expect(tuitionCard).toBeVisible()
    await expect(tuitionCard).toContainText('Học phí tham chiếu')
    await expect(tuitionCard).toContainText('Lớp học sắp tới')

    const asidePosition = await tuitionCard.evaluate((el) => {
      const aside = el.closest('aside')
      return aside ? window.getComputedStyle(aside).position : null
    })
    expect(asidePosition).toBe('sticky')

    const curriculumSection = page.locator('[data-testid="course-section-lo-trinh"]')
    const tuitionBoxDesktop = await tuitionCard.boundingBox()
    const curriculumBoxDesktop = await curriculumSection.boundingBox()
    expect(tuitionBoxDesktop).not.toBeNull()
    expect(curriculumBoxDesktop).not.toBeNull()
    if (tuitionBoxDesktop && curriculumBoxDesktop) {
      expect(tuitionBoxDesktop.x).toBeGreaterThan(curriculumBoxDesktop.x)
    }

    // Registration form input token styling (#FFFFFF bg, #BDBDBD border)
    const inlineFormSection = page.locator('[data-testid="course-registration-section"]')
    await expect(inlineFormSection).toBeVisible()
    const firstFormInput = inlineFormSection
      .locator('input[type="text"], input[type="tel"]')
      .first()
    await expect(firstFormInput).toBeVisible()
    const inputStyles = await firstFormInput.evaluate((el) => {
      const style = window.getComputedStyle(el)
      return {
        bg: style.backgroundColor,
        borderColor: style.borderTopColor,
      }
    })
    expect(inputStyles.bg).toBe('rgb(255, 255, 255)')
    expect(inputStyles.borderColor).toBe('rgb(189, 189, 189)')

    // "Tư vấn khóa học" CTA moves keyboard focus into the registration form (honoring reduced-motion)
    const consultBtn = page.locator('[data-testid="course-consult-scroll-btn"]')
    await expect(consultBtn).toBeVisible()
    await consultBtn.click()

    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const formContainer = document.getElementById('dang-ky-khoa-hoc')
            return Boolean(formContainer && formContainer.contains(document.activeElement))
          }),
        { timeout: 5_000 },
      )
      .toBe(true)

    // Zero horizontal overflow on desktop 1440px
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false)

    // Mobile 390px: single column, tuition box appears ABOVE curriculum, zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/courses/chung-chi-uav-hang-a/')
    const tuitionBoxMobile = await page.locator('[data-testid="course-tuition-card"]').boundingBox()
    const curriculumBoxMobile = await page
      .locator('[data-testid="course-section-lo-trinh"]')
      .boundingBox()
    expect(tuitionBoxMobile).not.toBeNull()
    expect(curriculumBoxMobile).not.toBeNull()
    if (tuitionBoxMobile && curriculumBoxMobile) {
      expect(tuitionBoxMobile.y + tuitionBoxMobile.height).toBeLessThanOrEqual(
        curriculumBoxMobile.y + 8,
      )
    }
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false)

    // Non-certificate course hides "Về chứng chỉ" (never hard-coded)
    await page.goto('/courses/flycam-ready-to-fly/')
    await expect(page.locator('[data-testid="course-section-certificate"]')).toHaveCount(0)
  })

  test('Blog, Project, and Student Story detail pages render dark hero, white 1000px body, mono metadata, and 3 related cards', async ({
    page,
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))

    let token = ''
    let blogSlug = ''
    let storyId: number | null = null
    let extraStoryId: number | null = null
    let storySlug = ''

    try {
      // Discover first seeded blog post slug from /blog/
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.goto('/blog/')
      const firstBlogHref = await page
        .locator('[data-testid="blog-list-card"] a[href^="/blog/"]')
        .first()
        .getAttribute('href')
      expect(firstBlogHref).toBeTruthy()
      blogSlug = (firstBlogHref ?? '').replace(/^\/blog\//, '').replace(/\/$/, '')

      // 1) Blog detail page
      await page.goto(`/blog/${blogSlug}/`)
      await expect(page.locator('[data-testid="detail-hero"]')).toHaveAttribute(
        'data-theme',
        'dark',
      )
      await expect(page.locator('[data-testid="detail-eyebrow"]')).toHaveText(
        'BAY ACADEMY / KIẾN THỨC',
      )
      await expect(page.locator('header').first()).toHaveAttribute(
        'data-header-state',
        'transparent',
      )
      const blogBodyMetrics = await page
        .locator('article')
        .first()
        .evaluate((el) => {
          const container = el.firstElementChild as HTMLElement | null
          return {
            bg: window.getComputedStyle(el).backgroundColor,
            containerWidth: container ? container.getBoundingClientRect().width : 0,
          }
        })
      expect(blogBodyMetrics.bg).toBe('rgb(255, 255, 255)')
      expect(blogBodyMetrics.containerWidth).toBeLessThanOrEqual(1000.5)

      const blogRelated = page.locator('[data-testid="detail-related-section"]')
      await expect(blogRelated).toBeVisible()
      await expect(blogRelated).toContainText('Bài liên quan')
      const blogRelatedCount = await blogRelated.locator('[data-testid="listing-card"]').count()
      expect(blogRelatedCount).toBeGreaterThanOrEqual(1)
      expect(blogRelatedCount).toBeLessThanOrEqual(3)

      // 2) Project detail page
      await page.goto('/projects/du-an-mau-quay-fpv-le-hoi-am-nhac/')
      await expect(page.locator('[data-testid="detail-hero"]')).toHaveAttribute(
        'data-theme',
        'dark',
      )
      await expect(page.locator('[data-testid="detail-eyebrow"]')).toHaveText('BAY ACADEMY / DỰ ÁN')
      await expect(page.locator('[data-testid="detail-meta"]')).toBeVisible()
      const projectBodyMetrics = await page
        .locator('article')
        .first()
        .evaluate((el) => {
          const container = el.firstElementChild as HTMLElement | null
          return {
            bg: window.getComputedStyle(el).backgroundColor,
            containerWidth: container ? container.getBoundingClientRect().width : 0,
          }
        })
      expect(projectBodyMetrics.bg).toBe('rgb(255, 255, 255)')
      expect(projectBodyMetrics.containerWidth).toBeLessThanOrEqual(1000.5)

      const projectRelated = page.locator('[data-testid="detail-related-section"]')
      await expect(projectRelated).toBeVisible()
      await expect(projectRelated).toContainText('Bài liên quan')
      const projectRelatedCount = await projectRelated
        .locator('[data-testid="listing-card"]')
        .count()
      expect(projectRelatedCount).toBeGreaterThanOrEqual(1)
      expect(projectRelatedCount).toBeLessThanOrEqual(3)

      // 3) Student story detail page (create 2 published stories so "Bài liên quan" renders)
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const coursesRes = await request.get('/api/courses?limit=1', { headers: authHeaders })
      expect(coursesRes.ok()).toBe(true)
      const courseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(courseId).toBeDefined()

      storySlug = `e2e-ui04-story-${suffix}`
      const storyRes = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: `[E2E] Câu chuyện chi tiết ${suffix}`,
          slug: storySlug,
          studentName: 'Phạm Hoàng Quân',
          studentPhone: '0987654321',
          course: courseId,
          outcomeHeadline: 'Nhận dự án quay phim FPV thương mại sau khóa học',
          summary: 'Tóm tắt hành trình học viên luyện bay thực chiến.',
          body: makeRichText('Nội dung chi tiết quá trình luyện tập tại BAY Academy.'),
          consentConfirmed: true,
          consentNote: 'Đồng ý E2E UI-04',
          _status: 'published',
        },
      })
      expect(storyRes.ok()).toBe(true)
      storyId = ((await storyRes.json()) as { doc: { id: number } }).doc.id

      const extraStoryRes = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: `[E2E] Câu chuyện liên quan ${suffix}`,
          slug: `e2e-ui04-story-rel-${suffix}`,
          studentName: 'Trần Thu Hà',
          course: courseId,
          outcomeHeadline: 'Hoàn thành chứng chỉ UAV hạng A',
          consentConfirmed: true,
          consentNote: 'Đồng ý E2E UI-04',
          _status: 'published',
        },
      })
      expect(extraStoryRes.ok()).toBe(true)
      extraStoryId = ((await extraStoryRes.json()) as { doc: { id: number } }).doc.id

      await page.goto(`/student-stories/${storySlug}/`)
      await expect(page.locator('[data-testid="detail-hero"]')).toHaveAttribute(
        'data-theme',
        'dark',
      )
      await expect(page.locator('[data-testid="detail-eyebrow"]')).toHaveText(
        'BAY ACADEMY / CÂU CHUYỆN',
      )
      await expect(page.locator('[data-testid="detail-meta"]')).toContainText('Phạm Hoàng Quân')
      await expect(page.locator('body')).not.toContainText('0987654321')
      await expect(page.locator('[data-testid="detail-related-section"]')).toBeVisible()

      // Check 390px mobile zero overflow across blog, project, and story detail pages
      await page.setViewportSize({ width: 390, height: 844 })
      for (const route of [
        `/blog/${blogSlug}/`,
        '/projects/du-an-mau-quay-fpv-le-hoi-am-nhac/',
        `/student-stories/${storySlug}/`,
      ]) {
        await page.goto(route)
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
          ),
          `Horizontal overflow on ${route} at 390px`,
        ).toBe(false)
      }
    } finally {
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const id of [storyId, extraStoryId]) {
          if (id !== null) {
            await request
              .delete(`/api/student-stories/${id}`, { headers: authHeaders })
              .catch(() => {})
          }
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('/content/[slug] permanently redirects published posts, projects, and student stories (308), returns 404 for unknown/draft slugs, and is excluded from sitemap.xml', async ({
    request,
  }, testInfo) => {
    test.setTimeout(60_000)
    const suffix = `${testInfo.project.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const anonRequest = await playwrightRequest.newContext({
      baseURL: testInfo.project.use.baseURL,
    })

    let token = ''
    const cleanup: Array<{ endpoint: string; id: number }> = []

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const coursesRes = await request.get('/api/courses?limit=1', { headers: authHeaders })
      const courseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(courseId).toBeDefined()

      const mediaRes = await request.get('/api/media?limit=1', { headers: authHeaders })
      const mediaId = ((await mediaRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(mediaId).toBeDefined()

      const pubPostSlug = `e2e-content-post-${suffix}`
      const draftPostSlug = `e2e-content-post-draft-${suffix}`
      const pubProjectSlug = `e2e-content-proj-${suffix}`
      const draftProjectSlug = `e2e-content-proj-draft-${suffix}`
      const pubStorySlug = `e2e-content-story-${suffix}`
      const draftStorySlug = `e2e-content-story-draft-${suffix}`

      const pubPost = await request.post('/api/posts', {
        headers: authHeaders,
        data: {
          title: `[E2E] Content Post ${suffix}`,
          slug: pubPostSlug,
          excerpt: 'Bài viết kiểm thử chuyển hướng /content.',
          body: makeRichText('Nội dung bài viết.'),
          _status: 'published',
        },
      })
      expect(pubPost.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/posts',
        id: ((await pubPost.json()) as { doc: { id: number } }).doc.id,
      })

      const draftPost = await request.post('/api/posts?draft=true', {
        headers: authHeaders,
        data: {
          title: `[E2E Draft] Content Post ${suffix}`,
          slug: draftPostSlug,
          _status: 'draft',
        },
      })
      expect(draftPost.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/posts',
        id: ((await draftPost.json()) as { doc: { id: number } }).doc.id,
      })

      const pubProject = await request.post('/api/projects', {
        headers: authHeaders,
        data: {
          title: `[E2E] Content Project ${suffix}`,
          slug: pubProjectSlug,
          summary: 'Dự án kiểm thử chuyển hướng /content.',
          cover: mediaId,
          _status: 'published',
        },
      })
      expect(pubProject.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/projects',
        id: ((await pubProject.json()) as { doc: { id: number } }).doc.id,
      })

      const draftProject = await request.post('/api/projects?draft=true', {
        headers: authHeaders,
        data: {
          title: `[E2E Draft] Content Project ${suffix}`,
          slug: draftProjectSlug,
          _status: 'draft',
        },
      })
      expect(draftProject.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/projects',
        id: ((await draftProject.json()) as { doc: { id: number } }).doc.id,
      })

      const pubStory = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: `[E2E] Content Story ${suffix}`,
          slug: pubStorySlug,
          studentName: 'Lê Minh Khôi',
          course: courseId,
          outcomeHeadline: 'Tốt nghiệp khóa FPV',
          consentConfirmed: true,
          consentNote: 'Đồng ý E2E',
          _status: 'published',
        },
      })
      expect(pubStory.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/student-stories',
        id: ((await pubStory.json()) as { doc: { id: number } }).doc.id,
      })

      const draftStory = await request.post('/api/student-stories?draft=true', {
        headers: authHeaders,
        data: {
          title: `[E2E Draft] Content Story ${suffix}`,
          slug: draftStorySlug,
          studentName: 'Ẩn Danh Nháp',
          course: courseId,
          outcomeHeadline: 'Chưa công khai',
          consentConfirmed: false,
          _status: 'draft',
        },
      })
      expect(draftStory.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/student-stories',
        id: ((await draftStory.json()) as { doc: { id: number } }).doc.id,
      })

      // 1) Published items redirect permanently (308/301) in 1 hop to exact detail URL
      for (const [legacyPath, expectedDest] of [
        [`/content/${pubPostSlug}`, `/blog/${pubPostSlug}/`],
        [`/content/${pubPostSlug}/`, `/blog/${pubPostSlug}/`],
        [`/content/${pubProjectSlug}`, `/projects/${pubProjectSlug}/`],
        [`/content/${pubStorySlug}`, `/student-stories/${pubStorySlug}/`],
      ] as const) {
        const res = await anonRequest.get(legacyPath, { maxRedirects: 0 })
        expect([301, 308]).toContain(res.status())
        const location = res.headers().location ?? ''
        expect(location).toMatch(
          new RegExp(`${expectedDest.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
        )

        // Following redirect resolves cleanly with HTTP 200
        const followed = await anonRequest.get(legacyPath)
        expect(followed.status()).toBe(200)
      }

      // 2) Unknown slug & all draft slugs MUST return HTTP 404 (zero draft leakage!)
      for (const blockedPath of [
        `/content/slug-khong-ton-tai-${suffix}`,
        `/content/${draftPostSlug}`,
        `/content/${draftProjectSlug}`,
        `/content/${draftStorySlug}`,
      ]) {
        const res = await anonRequest.get(blockedPath, { maxRedirects: 0 })
        expect(res.status(), `Expected 404 for ${blockedPath}`).toBe(404)
      }

      // 3) /sitemap.xml must NEVER contain /content/
      const sitemapRes = await anonRequest.get('/sitemap.xml')
      expect(sitemapRes.status()).toBe(200)
      const sitemapXml = await sitemapRes.text()
      expect(sitemapXml).not.toContain('/content/')
    } finally {
      await anonRequest.dispose()
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const item of cleanup) {
          await request
            .delete(`${item.endpoint}/${item.id}`, { headers: authHeaders })
            .catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })
})
