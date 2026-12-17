import { execFileSync } from 'node:child_process'
import path from 'node:path'

import { expect, test } from '@playwright/test'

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
    .map((lineText) => lineText.trim())
    .find((lineText) => lineText.startsWith(marker))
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

test.describe('UI-03 — Shared ListingPage, /courses, /community, and /about', () => {
  test('/courses/ uses shared dark hero + light filter bar, keeps ?q= & ?term= on reload, handles accent-insensitive search, empty state, and canonical', async ({
    page,
  }) => {
    await page.goto('/courses/', { waitUntil: 'load' })

    // Dark hero enables transparent header at top
    await expect(page.getByTestId('listing-hero')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('header')).toHaveAttribute('data-header-state', 'transparent')
    await expect(page.getByTestId('listing-eyebrow')).toHaveClass(/bay-mono-tag/)
    await expect(page.getByTestId('listing-content')).toHaveAttribute('data-surface-tone', 'light')

    // Submit GET search with unaccented Vietnamese query + category term
    await page.getByTestId('listing-search-input').fill('du luon')
    await page.getByTestId('listing-term-select').selectOption('du-luon')
    await page.getByTestId('listing-search-submit').click()

    await expect(page).toHaveURL(/\/courses\/\?term=du-luon&q=du\+luon/)
    await expect(page.getByTestId('courses-grid')).toContainText('Dù lượn')
    await expect(page.getByTestId('listing-clear-filters')).toBeVisible()

    // Reloading preserves both q and term inputs and filtered results
    await page.reload({ waitUntil: 'load' })
    await expect(page.getByTestId('listing-search-input')).toHaveValue('du luon')
    await expect(page.getByTestId('listing-term-select')).toHaveValue('du-luon')
    await expect(page.getByTestId('courses-grid')).toContainText('Dù lượn')

    // Canonical keeps ?term=flycam and drops ?page=1
    await page.goto('/courses/?term=flycam&page=1', { waitUntil: 'load' })
    const canonical = await page.locator('head link[rel="canonical"]').getAttribute('href')
    expect(canonical).toMatch(/\/courses\/\?term=flycam$/)
    expect(canonical).not.toContain('page=1')

    // Empty state on unmatched query + clear filter resets cleanly
    await page.goto('/courses/?q=khong-co-khoa-hoc-nao-nhu-vay-999', { waitUntil: 'load' })
    await expect(page.getByTestId('courses-empty-state')).toBeVisible()
    await page.getByTestId('courses-empty-state').getByRole('link').click()
    await expect(page).toHaveURL(/\/courses\/?$/)
    expect(
      await page.locator('[data-testid="course-catalog-card"]').count(),
    ).toBeGreaterThanOrEqual(8)
  })

  test('/community/ aggregates published posts/stories/projects, filters 3 groups, paginates keeping q & term, opens detail pages, and hides drafts', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'CMS draft mutation + multi-page pagination check runs once on desktop project',
    )
    test.setTimeout(90_000)

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let token = ''
    const createdPostIds: number[] = []
    let draftProjectId: number | null = null
    let draftStoryId: number | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      // Fetch an existing published course + media for draft story / project creation
      const coursesRes = await request.get(
        '/api/courses?limit=1&where[_status][equals]=published',
        {
          headers: authHeaders,
        },
      )
      const mediaRes = await request.get('/api/media?limit=1', { headers: authHeaders })
      const firstCourseId = ((await coursesRes.json()) as { docs: Array<{ id: number }> }).docs[0]
        ?.id
      const firstMediaId = ((await mediaRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(firstCourseId).toBeTruthy()
      expect(firstMediaId).toBeTruthy()

      // Create 7 published posts sharing unique keyword to guarantee 2-page pagination with ?term=kien-thuc&q=...
      const paginationToken = `ui03tok${suffix.replace(/[^a-z0-9]/gi, '')}`
      for (let i = 0; i < 7; i += 1) {
        const res = await request.post('/api/posts', {
          headers: authHeaders,
          data: {
            title: `[E2E] Kiến thức phân trang ${i + 1} ${paginationToken}`,
            slug: `e2e-comm-post-${i}-${suffix}`,
            excerpt: `Bài viết kiểm thử phân trang cộng đồng ${paginationToken}.`,
            body: makeRichText(`Nội dung bài viết ${i + 1}.`),
            publishedAt: new Date(Date.now() - i * 60_000).toISOString(),
            _status: 'published',
          },
        })
        expect(res.ok()).toBe(true)
        createdPostIds.push(((await res.json()) as { doc: { id: number } }).doc.id)
      }

      // Create 1 draft post, 1 draft project, 1 draft story -> NONE may leak on /community/
      const draftPostTitle = `[E2E Draft] Bài nháp cộng đồng ${suffix}`
      const draftProjectTitle = `[E2E Draft] Dự án nháp cộng đồng ${suffix}`
      const draftStoryTitle = `[E2E Draft] Câu chuyện nháp cộng đồng ${suffix}`

      const draftPostRes = await request.post('/api/posts?draft=true', {
        headers: authHeaders,
        data: {
          title: draftPostTitle,
          slug: `e2e-comm-draft-post-${suffix}`,
          excerpt: 'Bản nháp không được hiện.',
          _status: 'draft',
        },
      })
      expect(draftPostRes.ok()).toBe(true)
      createdPostIds.push(((await draftPostRes.json()) as { doc: { id: number } }).doc.id)

      const draftProjRes = await request.post('/api/projects?draft=true', {
        headers: authHeaders,
        data: {
          title: draftProjectTitle,
          slug: `e2e-comm-draft-proj-${suffix}`,
          cover: firstMediaId,
          summary: 'Dự án nháp không được hiện.',
          _status: 'draft',
        },
      })
      expect(draftProjRes.ok()).toBe(true)
      draftProjectId = ((await draftProjRes.json()) as { doc: { id: number } }).doc.id

      const draftStoryRes = await request.post('/api/student-stories?draft=true', {
        headers: authHeaders,
        data: {
          title: draftStoryTitle,
          slug: `e2e-comm-draft-story-${suffix}`,
          studentName: 'Học viên Nháp',
          course: firstCourseId,
          outcomeHeadline: 'Chưa xuất bản',
          consentConfirmed: false,
          _status: 'draft',
        },
      })
      expect(draftStoryRes.ok()).toBe(true)
      draftStoryId = ((await draftStoryRes.json()) as { doc: { id: number } }).doc.id

      // 1. Base /community/ renders dark hero, light grid, zero draft leaks
      await page.goto('/community/', { waitUntil: 'load' })
      await expect(page.getByTestId('listing-hero')).toHaveAttribute('data-theme', 'dark')
      await expect(page.locator('header')).toHaveAttribute('data-header-state', 'transparent')
      await expect(page.getByTestId('community-grid')).toBeVisible()
      await expect(page.locator('body')).not.toContainText(draftPostTitle)
      await expect(page.locator('body')).not.toContainText(draftProjectTitle)
      await expect(page.locator('body')).not.toContainText(draftStoryTitle)

      // 2. Filter all 3 groups accurately & confirm cards open valid existing detail pages
      for (const [termSlug, expectedLabel, hrefPrefix] of [
        ['kien-thuc', 'KIẾN THỨC', '/blog/'],
        ['con-nguoi', 'CON NGƯỜI', '/student-stories/'],
        ['ket-noi', 'KẾT NỐI', '/projects/'],
      ] as const) {
        await page.goto(`/community/?term=${termSlug}`, { waitUntil: 'load' })
        const cards = page.getByTestId('community-grid').getByTestId('listing-card')
        const count = await cards.count()
        expect(count, `Expected published items in /community/?term=${termSlug}`).toBeGreaterThan(0)

        const categoryLabels = await cards.getByTestId('listing-card-category').allInnerTexts()
        for (const label of categoryLabels) {
          expect(label.trim().toUpperCase()).toBe(expectedLabel)
        }

        const firstHref = await cards.first().locator('a').first().getAttribute('href')
        expect(firstHref).toBeTruthy()
        expect(firstHref!.startsWith(hrefPrefix)).toBe(true)
        const detailPath = firstHref!.split('#')[0]!
        const detailRes = await request.get(detailPath)
        expect(detailRes.status(), `Detail route ${detailPath} must return 200`).toBe(200)

        // Canonical preserves ?term= and drops ?page=1
        await page.goto(`/community/?term=${termSlug}&page=1`, { waitUntil: 'load' })
        const canonical = await page.locator('head link[rel="canonical"]').getAttribute('href')
        expect(canonical).toMatch(new RegExp(`/community/\\?term=${termSlug}$`))
        expect(canonical).not.toContain('page=1')
      }

      // 3. Filter with ?term=kien-thuc + ?q=<paginationToken>, verify reload & pagination preserve both
      await page.goto('/community/', { waitUntil: 'load' })
      await page.getByTestId('listing-search-input').fill(paginationToken)
      await page.getByTestId('listing-term-select').selectOption('kien-thuc')
      await page.getByTestId('listing-search-submit').click()

      await expect(page).toHaveURL(new RegExp(`/community/\\?term=kien-thuc&q=${paginationToken}$`))
      await expect(page.getByTestId('listing-page-indicator')).toHaveText('Trang 1/2')
      await expect(page.getByTestId('community-grid').getByTestId('listing-card')).toHaveCount(6)

      await page.getByTestId('listing-page-next').click()
      await expect(page).toHaveURL(
        new RegExp(`/community/\\?term=kien-thuc&q=${paginationToken}&page=2$`),
      )
      await expect(page.getByTestId('listing-page-indicator')).toHaveText('Trang 2/2')
      await expect(page.getByTestId('community-grid').getByTestId('listing-card')).toHaveCount(1)

      await page.getByTestId('listing-page-prev').click()
      await expect(page).toHaveURL(new RegExp(`/community/\\?term=kien-thuc&q=${paginationToken}$`))
      await expect(page.getByTestId('listing-page-indicator')).toHaveText('Trang 1/2')

      // 4. Empty state + clear filter
      await page.goto('/community/?term=ket-noi&q=khong-ton-tai-xyz-999', { waitUntil: 'load' })
      await expect(page.getByTestId('community-empty-state')).toBeVisible()
      await page.getByTestId('community-empty-state').getByRole('link', { name: 'Xóa lọc' }).click()
      await expect(page).toHaveURL(/\/community\/?$/)

      // 5. Drafts remain excluded even when explicitly searched
      await page.goto(`/community/?q=${encodeURIComponent(suffix)}`, { waitUntil: 'load' })
      await expect(page.locator('body')).not.toContainText(draftPostTitle)
      await expect(page.locator('body')).not.toContainText(draftProjectTitle)
      await expect(page.locator('body')).not.toContainText(draftStoryTitle)
    } finally {
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        for (const id of createdPostIds) {
          await request.delete(`/api/posts/${id}`, { headers: authHeaders }).catch(() => {})
        }
        if (draftProjectId !== null) {
          await request
            .delete(`/api/projects/${draftProjectId}`, { headers: authHeaders })
            .catch(() => {})
        }
        if (draftStoryId !== null) {
          await request
            .delete(`/api/student-stories/${draftStoryId}`, { headers: authHeaders })
            .catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('/about/ hides intro when missing or draft, shows intro when published, displays published People only (no category select), and both routes appear in sitemap', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'CMS page/person draft mutations run once on desktop project',
    )
    test.setTimeout(90_000)

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    let token = ''
    let createdAboutPageId: number | null = null
    let draftPersonId: number | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      // Create draft Person -> MUST NOT appear on /about/
      const draftPersonName = `[E2E Draft] Nhân sự Nháp ${suffix}`
      const draftPersonRes = await request.post('/api/people?draft=true', {
        headers: authHeaders,
        data: {
          name: draftPersonName,
          slug: `e2e-draft-person-${suffix}`,
          roleTitle: 'Vai trò nháp',
          kind: ['staff'],
          _status: 'draft',
        },
      })
      expect(draftPersonRes.ok()).toBe(true)
      draftPersonId = ((await draftPersonRes.json()) as { doc: { id: number } }).doc.id

      // 1. Default seeded state has NO published ve-bay/gioi-thieu/about page -> intro section hidden, no category select, published People shown
      await page.goto('/about/', { waitUntil: 'load' })
      await expect(page.getByTestId('listing-hero')).toHaveAttribute('data-theme', 'dark')
      await expect(page.locator('header')).toHaveAttribute('data-header-state', 'transparent')
      await expect(page.locator('select[name="term"]')).toHaveCount(0)
      await expect(page.getByTestId('about-intro-section')).toHaveCount(0)
      expect(await page.getByTestId('about-person-card').count()).toBeGreaterThanOrEqual(4)
      await expect(page.locator('body')).not.toContainText(draftPersonName)

      // 2. Create DRAFT "ve-bay" page -> intro section MUST STAY HIDDEN
      const draftIntroBodyText = `Nội dung giới thiệu nháp ${suffix}`
      const draftPageRes = await request.post('/api/pages?draft=true', {
        headers: authHeaders,
        data: {
          title: 'Về BAY Academy',
          slug: 've-bay',
          summary: 'Tóm tắt bản nháp',
          body: makeRichText(draftIntroBodyText),
          _status: 'draft',
        },
      })
      expect(draftPageRes.ok()).toBe(true)
      createdAboutPageId = ((await draftPageRes.json()) as { doc: { id: number } }).doc.id

      await page.goto('/about/', { waitUntil: 'load' })
      await expect(page.getByTestId('about-intro-section')).toHaveCount(0)
      await expect(page.locator('body')).not.toContainText(draftIntroBodyText)

      // 3. Publish "ve-bay" page -> intro section renders cleanly on /about/
      const publishedIntroBodyText = `Hành trình xây dựng chuẩn đào tạo UAV tại BAY ${suffix}`
      const publishRes = await request.patch(`/api/pages/${createdAboutPageId}`, {
        headers: authHeaders,
        data: {
          title: 'Về BAY Academy',
          summary: 'Đào tạo phi công UAV bài bản tại Việt Nam.',
          body: makeRichText(publishedIntroBodyText),
          _status: 'published',
        },
      })
      expect(publishRes.ok()).toBe(true)

      await page.goto('/about/', { waitUntil: 'load' })
      const introSection = page.getByTestId('about-intro-section')
      await expect(introSection).toBeVisible()
      await expect(introSection).toContainText(publishedIntroBodyText)

      // 4. Sitemap includes both /community/ and /about/
      const sitemapRes = await request.get('/sitemap.xml')
      expect(sitemapRes.status()).toBe(200)
      const sitemapXml = await sitemapRes.text()
      expect(sitemapXml).toContain('/community/</loc>')
      expect(sitemapXml).toContain('/about/</loc>')
    } finally {
      if (token) {
        const authHeaders = { Authorization: `JWT ${token}` }
        if (createdAboutPageId !== null) {
          await request
            .delete(`/api/pages/${createdAboutPageId}`, { headers: authHeaders })
            .catch(() => {})
        }
        if (draftPersonId !== null) {
          await request
            .delete(`/api/people/${draftPersonId}`, { headers: authHeaders })
            .catch(() => {})
        }
      }
      runHelper(['delete', String(admin.id)])
    }
  })

  test('/courses/, /community/, and /about/ have zero horizontal overflow at 1440px and 390px', async ({
    page,
  }, testInfo) => {
    const viewports =
      testInfo.project.name === 'mobile'
        ? [{ width: 390, height: 844 }]
        : [
            { width: 1440, height: 900 },
            { width: 390, height: 844 },
          ]

    for (const vp of viewports) {
      await page.setViewportSize(vp)
      for (const route of ['/courses/', '/community/', '/about/']) {
        const res = await page.goto(route, { waitUntil: 'domcontentloaded' })
        expect(res?.status(), `${route} at ${vp.width}px must return 200`).toBe(200)
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        )
        expect(overflow, `${route} at ${vp.width}px must not overflow horizontally`).toBe(false)
      }
    }
  })
})
