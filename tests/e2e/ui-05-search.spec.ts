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

test.describe('UI-05 — Site-wide search (/search), Header SearchOverlay, Suggest API, & Student Stories sitemap/links', () => {
  test('Header SearchOverlay: opens via desktop pill & mobile icon, locks scroll, supports keyboard suggestions/Enter/Escape and restores focus', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Both 1440px desktop and 390px mobile overlay flows are verified explicitly in one deterministic run',
    )

    // 1. Desktop 1440px
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'load' })

    const desktopTrigger = page.getByTestId('header-search-trigger')
    await expect(desktopTrigger).toBeVisible()

    // Open via keyboard (focus + Enter)
    await desktopTrigger.focus()
    await page.keyboard.press('Enter')

    const overlay = page.getByTestId('search-overlay')
    const overlayInput = page.getByTestId('search-overlay-input')
    await expect(overlay).toBeVisible()
    await expect(overlay).toHaveAttribute('role', 'dialog')
    await expect(overlay).toHaveAttribute('aria-modal', 'true')
    await expect(overlayInput).toBeFocused()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden')

    const overlayBg = await overlay.evaluate((el) => window.getComputedStyle(el).backgroundColor)
    expect(overlayBg).toBe('rgb(0, 0, 0)')

    // Escape closes overlay, unlocks scroll, and restores focus to desktop trigger
    await page.keyboard.press('Escape')
    await expect(overlay).toBeHidden()
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('')
    await expect(desktopTrigger).toBeFocused()

    // Re-open, type >= 2 chars -> live suggestions appear (<= 6), ArrowDown highlights first, Enter opens it
    await desktopTrigger.click()
    await expect(overlayInput).toBeFocused()
    await overlayInput.fill('uav')

    const suggestionOptions = page.locator(
      '[data-testid="search-overlay-suggestions"] [role="option"]',
    )
    await expect(suggestionOptions.first()).toBeVisible({ timeout: 5_000 })
    const suggestionCount = await suggestionOptions.count()
    expect(suggestionCount).toBeGreaterThanOrEqual(1)
    expect(suggestionCount).toBeLessThanOrEqual(6)

    await page.keyboard.press('ArrowDown')
    await expect(overlayInput).toHaveAttribute('aria-activedescendant', 'search-suggestion-0')
    await expect(suggestionOptions.first()).toHaveAttribute('aria-selected', 'true')

    // Clear selection by typing a fresh query and pressing Enter -> routes straight to /search/?q=flycam
    await overlayInput.fill('flycam')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/search\/\?q=flycam$/)
    await expect(overlay).toBeHidden()
    await expect(page.getByTestId('search-page-input')).toHaveValue('flycam')

    // 2. Mobile 390px: magnifying glass icon opens the same full-screen black overlay, zero overflow, Escape restores focus
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/', { waitUntil: 'load' })

    const mobileBtn = page.getByTestId('mobile-search-btn')
    await expect(mobileBtn).toBeVisible()
    await mobileBtn.click()

    await expect(overlay).toBeVisible()
    await expect(overlayInput).toBeFocused()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      ),
    ).toBe(false)

    await page.keyboard.press('Escape')
    await expect(overlay).toBeHidden()
    await expect(mobileBtn).toBeFocused()
  })

  test('/search/ empty/no-result/long-query states, noindex, published-only type tabs + pagination, suggest API privacy/rate-limit, /community story links & sitemap', async ({
    page,
    request,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'CMS fixture mutations, API rate-limit test, and sitemap assertions run once on desktop project',
    )
    test.setTimeout(90_000)

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const searchToken = `ui05tok${suffix.replace(/[^a-z0-9]/gi, '')}`
    const admin = parseUserJson(runHelper(['create-role', 'admin']))
    const anonRequest = await playwrightRequest.newContext({
      baseURL: testInfo.project.use.baseURL,
    })

    let token = ''
    const cleanup: Array<{ endpoint: string; id: number }> = []

    try {
      // 1. Empty /search/: dark hero, transparent header, noindex meta + X-Robots-Tag, popular CMS course chips
      await page.setViewportSize({ width: 1440, height: 900 })
      const emptyRes = await page.goto('/search/', { waitUntil: 'load' })
      expect(emptyRes?.status()).toBe(200)
      expect(emptyRes?.headers()['x-robots-tag'] ?? '').toContain('noindex')
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i)
      await expect(page.getByTestId('search-hero')).toHaveAttribute('data-theme', 'dark')
      await expect(page.locator('header').first()).toHaveAttribute(
        'data-header-state',
        'transparent',
      )
      await expect(page.getByTestId('search-empty-query')).toBeVisible()
      const popularChips = page.getByTestId('search-popular-chip')
      expect(await popularChips.count()).toBeGreaterThanOrEqual(1)

      // Over-length query (> 100 chars) is safely clamped and returns 200
      const overlong = 'a'.repeat(150)
      const longRes = await page.goto(`/search/?q=${overlong}`, { waitUntil: 'load' })
      expect(longRes?.status()).toBe(200)
      const inputVal = await page.getByTestId('search-page-input').inputValue()
      expect(inputVal.length).toBeLessThanOrEqual(100)
      await expect(page.getByTestId('search-no-results')).toBeVisible()
      await expect(page.getByTestId('search-empty-courses-cta')).toHaveAttribute(
        'href',
        '/courses/',
      )

      // 2. Create published + draft fixtures across all 4 content types sharing `searchToken`
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      token = ((await loginRes.json()) as { token?: string }).token ?? ''
      const authHeaders = { Authorization: `JWT ${token}` }

      const mediaRes = await request.get('/api/media?limit=1', { headers: authHeaders })
      const mediaId = ((await mediaRes.json()) as { docs: Array<{ id: number }> }).docs[0]?.id
      expect(mediaId).toBeDefined()

      // Published + Draft Course
      const pubCourseSlug = `e2e-ui05-course-${suffix}`
      const pubCourseRes = await request.post('/api/courses', {
        headers: authHeaders,
        data: {
          title: `[E2E] Khóa tìm kiếm ${searchToken}`,
          slug: pubCourseSlug,
          summary: `Khóa học kiểm thử tìm kiếm ${searchToken}.`,
          _status: 'published',
        },
      })
      expect(pubCourseRes.ok()).toBe(true)
      const pubCourseId = ((await pubCourseRes.json()) as { doc: { id: number } }).doc.id
      cleanup.push({ endpoint: '/api/courses', id: pubCourseId })

      const draftCourseTitle = `[E2E Draft] Khóa nháp ${searchToken}`
      const draftCourseRes = await request.post('/api/courses?draft=true', {
        headers: authHeaders,
        data: {
          title: draftCourseTitle,
          slug: `e2e-ui05-course-draft-${suffix}`,
          _status: 'draft',
        },
      })
      expect(draftCourseRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/courses',
        id: ((await draftCourseRes.json()) as { doc: { id: number } }).doc.id,
      })

      // 7 Published Posts (guarantees 2 pages under ?type=bai-viet) + 1 Draft Post
      for (let i = 0; i < 7; i += 1) {
        const res = await request.post('/api/posts', {
          headers: authHeaders,
          data: {
            title: `[E2E] Bài viết tìm kiếm ${i + 1} ${searchToken}`,
            slug: `e2e-ui05-post-${i}-${suffix}`,
            excerpt: `Tóm tắt bài viết ${searchToken}.`,
            body: makeRichText(`Nội dung bài viết ${i + 1} ${searchToken}.`),
            publishedAt: new Date(Date.now() - i * 60_000).toISOString(),
            _status: 'published',
          },
        })
        expect(res.ok()).toBe(true)
        cleanup.push({
          endpoint: '/api/posts',
          id: ((await res.json()) as { doc: { id: number } }).doc.id,
        })
      }

      const draftPostTitle = `[E2E Draft] Bài viết nháp ${searchToken}`
      const draftPostRes = await request.post('/api/posts?draft=true', {
        headers: authHeaders,
        data: {
          title: draftPostTitle,
          slug: `e2e-ui05-post-draft-${suffix}`,
          _status: 'draft',
        },
      })
      expect(draftPostRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/posts',
        id: ((await draftPostRes.json()) as { doc: { id: number } }).doc.id,
      })

      // Published + Draft Project
      const pubProjectRes = await request.post('/api/projects', {
        headers: authHeaders,
        data: {
          title: `[E2E] Dự án tìm kiếm ${searchToken}`,
          slug: `e2e-ui05-project-${suffix}`,
          summary: `Dự án kiểm thử ${searchToken}.`,
          cover: mediaId,
          _status: 'published',
        },
      })
      expect(pubProjectRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/projects',
        id: ((await pubProjectRes.json()) as { doc: { id: number } }).doc.id,
      })

      const draftProjectTitle = `[E2E Draft] Dự án nháp ${searchToken}`
      const draftProjectRes = await request.post('/api/projects?draft=true', {
        headers: authHeaders,
        data: {
          title: draftProjectTitle,
          slug: `e2e-ui05-project-draft-${suffix}`,
          cover: mediaId,
          _status: 'draft',
        },
      })
      expect(draftProjectRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/projects',
        id: ((await draftProjectRes.json()) as { doc: { id: number } }).doc.id,
      })

      // Published & Consented Student Story + Unconsented Draft Student Story
      const pubStorySlug = `e2e-ui05-story-${suffix}`
      const pubStoryTitle = `[E2E] Câu chuyện tìm kiếm ${searchToken}`
      const pubStoryRes = await request.post('/api/student-stories', {
        headers: authHeaders,
        data: {
          title: pubStoryTitle,
          slug: pubStorySlug,
          studentName: 'Nguyễn Thanh Hải',
          studentPhone: '0911222333',
          course: pubCourseId,
          outcomeHeadline: `Nhận dự án bay thương mại ${searchToken}`,
          summary: `Hành trình học viên ${searchToken}.`,
          consentConfirmed: true,
          consentNote: 'Ghi chú nội bộ UI05 không được lộ',
          _status: 'published',
        },
      })
      expect(pubStoryRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/student-stories',
        id: ((await pubStoryRes.json()) as { doc: { id: number } }).doc.id,
      })

      const unconsentedStoryTitle = `[E2E Draft] Câu chuyện chưa đồng ý ${searchToken}`
      const unconsentedStorySlug = `e2e-ui05-story-unconsented-${suffix}`
      const unconsentedStoryRes = await request.post('/api/student-stories?draft=true', {
        headers: authHeaders,
        data: {
          title: unconsentedStoryTitle,
          slug: unconsentedStorySlug,
          studentName: 'Học viên chưa đồng ý',
          studentPhone: '0977888999',
          course: pubCourseId,
          outcomeHeadline: 'Chưa xác nhận',
          consentConfirmed: false,
          _status: 'draft',
        },
      })
      expect(unconsentedStoryRes.ok()).toBe(true)
      cleanup.push({
        endpoint: '/api/student-stories',
        id: ((await unconsentedStoryRes.json()) as { doc: { id: number } }).doc.id,
      })

      // 3. Verify /search/?q=<searchToken> counts, published-only, zero drafts/unconsented/PII
      await page.goto(`/search/?q=${searchToken}`, { waitUntil: 'load' })
      await expect(page.getByTestId('search-tab-all')).toContainText('(10)')
      await expect(page.getByTestId('search-tab-khoa-hoc')).toContainText('(1)')
      await expect(page.getByTestId('search-tab-bai-viet')).toContainText('(7)')
      await expect(page.getByTestId('search-tab-du-an')).toContainText('(1)')
      await expect(page.getByTestId('search-tab-cau-chuyen')).toContainText('(1)')

      await expect(page.locator('body')).not.toContainText(draftCourseTitle)
      await expect(page.locator('body')).not.toContainText(draftPostTitle)
      await expect(page.locator('body')).not.toContainText(draftProjectTitle)
      await expect(page.locator('body')).not.toContainText(unconsentedStoryTitle)
      await expect(page.locator('body')).not.toContainText('0911222333')
      await expect(page.locator('body')).not.toContainText('Ghi chú nội bộ UI05')

      // 4. Filter by ?type=cau-chuyen -> links directly to /student-stories/<pubStorySlug>/
      await page.getByTestId('search-tab-cau-chuyen').click()
      await expect(page).toHaveURL(new RegExp(`/search/\\?q=${searchToken}&type=cau-chuyen$`))
      const storyCard = page.getByTestId('search-results-grid').getByTestId('listing-card')
      await expect(storyCard).toHaveCount(1)
      await expect(storyCard.locator('a').first()).toHaveAttribute(
        'href',
        `/student-stories/${pubStorySlug}/`,
      )

      // 5. Filter by ?type=bai-viet -> pagination preserves BOTH q and type
      await page.getByTestId('search-tab-bai-viet').click()
      await expect(page).toHaveURL(new RegExp(`/search/\\?q=${searchToken}&type=bai-viet$`))
      await expect(page.getByTestId('search-page-indicator')).toHaveText('Trang 1/2')
      await expect(page.getByTestId('search-results-grid').getByTestId('listing-card')).toHaveCount(
        6,
      )

      await page.getByTestId('search-page-next').click()
      await expect(page).toHaveURL(new RegExp(`/search/\\?q=${searchToken}&type=bai-viet&page=2$`))
      await expect(page.getByTestId('search-page-indicator')).toHaveText('Trang 2/2')
      await expect(page.getByTestId('search-results-grid').getByTestId('listing-card')).toHaveCount(
        1,
      )

      await page.getByTestId('search-page-prev').click()
      await expect(page).toHaveURL(new RegExp(`/search/\\?q=${searchToken}&type=bai-viet$`))

      // 6. /community/?term=con-nguoi story card opens /student-stories/<slug>/ directly (HTTP 200)
      await page.goto(`/community/?term=con-nguoi&q=${searchToken}`, { waitUntil: 'load' })
      const communityStoryCard = page.getByTestId('community-grid').getByTestId('listing-card')
      await expect(communityStoryCard).toHaveCount(1)
      const communityStoryLink = communityStoryCard.locator('a').first()
      await expect(communityStoryLink).toHaveAttribute('href', `/student-stories/${pubStorySlug}/`)
      await communityStoryLink.click()
      await expect(page).toHaveURL(new RegExp(`/student-stories/${pubStorySlug}/$`))
      await expect(page.getByRole('heading', { level: 1 })).toContainText(pubStoryTitle)

      // 7. /api/search/suggest returns strictly public fields, hides drafts/unconsented, and rate limits per IP
      const suggestRes = await anonRequest.get(`/api/search/suggest?q=${searchToken}`, {
        headers: { 'x-forwarded-for': '198.51.100.50' },
      })
      expect(suggestRes.status()).toBe(200)
      const suggestPayload = (await suggestRes.json()) as {
        query: string
        suggestions: Array<Record<string, unknown>>
      }
      expect(suggestPayload.suggestions.length).toBeGreaterThanOrEqual(1)
      expect(suggestPayload.suggestions.length).toBeLessThanOrEqual(6)
      for (const item of suggestPayload.suggestions) {
        expect(Object.keys(item).sort()).toEqual(['href', 'title', 'type', 'typeLabel'])
      }
      const serializedSuggest = JSON.stringify(suggestPayload)
      expect(serializedSuggest).not.toContain('Draft')
      expect(serializedSuggest).not.toContain('chưa đồng ý')
      expect(serializedSuggest).not.toContain('0911222333')
      expect(serializedSuggest).not.toContain('Ghi chú nội bộ')

      // Rate limit enforcement for a dedicated test IP (30 allowed -> 31st returns 429)
      const rateLimitIp = `198.51.100.${Math.floor(100 + Math.random() * 140)}`
      let lastStatus = 200
      let retryAfterHeader: string | null = null
      for (let i = 0; i < 31; i += 1) {
        const res = await anonRequest.get('/api/search/suggest?q=uav', {
          headers: { 'x-forwarded-for': rateLimitIp },
        })
        lastStatus = res.status()
        retryAfterHeader = res.headers()['retry-after'] ?? null
      }
      expect(lastStatus).toBe(429)
      expect(retryAfterHeader).toBeTruthy()

      // Different IP still succeeds
      const freshIpRes = await anonRequest.get('/api/search/suggest?q=uav', {
        headers: { 'x-forwarded-for': '198.51.100.250' },
      })
      expect(freshIpRes.status()).toBe(200)

      // 8. /sitemap.xml includes published consented student story, excludes unconsented story and /search/
      const sitemapRes = await anonRequest.get('/sitemap.xml')
      expect(sitemapRes.status()).toBe(200)
      const sitemapXml = await sitemapRes.text()
      expect(sitemapXml).toContain(`/student-stories/${pubStorySlug}/</loc>`)
      expect(sitemapXml).not.toContain(unconsentedStorySlug)
      expect(sitemapXml).not.toContain('/search/')

      // 9. Zero horizontal overflow at 390px on /search/ with results
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(`/search/?q=${searchToken}`, { waitUntil: 'load' })
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      ).toBe(false)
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
