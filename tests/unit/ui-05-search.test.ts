import { describe, expect, it, vi } from 'vitest'

import {
  handleSearchSuggestRequest,
  SEARCH_SUGGEST_RATE_LIMIT_MAX,
} from '@/lib/search-suggest-handler'
import { SlidingWindowRateLimiter } from '@/domain/registration/rate-limit'
import { CACHE_TAGS, getRevalidationTargets } from '@/lib/cache'
import { mapStoryToCommunityItem } from '@/lib/community-props'
import {
  buildSearchHref,
  buildSearchResult,
  buildSearchSuggestions,
  executeSiteSearch,
  extractPopularSearchKeywords,
  sanitizeSearchQuery,
  SEARCH_MAX_QUERY_LENGTH,
  SEARCH_PAGE_SIZE,
  SEARCH_SUGGEST_MAX_RESULTS,
} from '@/lib/search-props'
import { buildCanonicalUrl } from '@/lib/seo'
import { buildSitemapEntries } from '@/lib/sitemap'

const SITE_URL = 'https://bayacademy.com.vn'

const SAMPLE_COURSES = [
  {
    id: 1,
    _status: 'published',
    title: 'Chứng chỉ điều khiển UAV Hạng A',
    slug: 'chung-chi-uav-hang-a',
    summary: 'Khóa học cấp chứng chỉ bay UAV cơ bản tại BAY Academy.',
    terms: [{ id: 10, name: 'Chứng chỉ UAV', slug: 'chung-chi-uav', visible: true }],
    updatedAt: '2026-12-10T08:00:00.000Z',
  },
  {
    id: 2,
    _status: 'draft',
    title: 'Khóa học UAV nháp nội bộ',
    slug: 'khoa-hoc-uav-nhap',
    summary: 'Không được hiển thị trên tìm kiếm.',
    updatedAt: '2026-12-12T08:00:00.000Z',
  },
]

const SAMPLE_POSTS = [
  {
    id: 11,
    _status: 'published',
    title: 'Luật bay UAV 2026 và vùng cấm bay',
    slug: 'luat-bay-uav-2026',
    excerpt: 'Tổng hợp quy định xin phép bay UAV tại Việt Nam.',
    publishedAt: '2026-12-11T08:00:00.000Z',
  },
  {
    id: 12,
    _status: 'draft',
    title: 'Bài viết UAV nháp',
    slug: 'bai-viet-uav-nhap',
    excerpt: 'Bản nháp không công khai.',
    publishedAt: '2026-12-12T08:00:00.000Z',
  },
]

const SAMPLE_PROJECTS = [
  {
    id: 21,
    _status: 'published',
    title: 'Khảo sát địa hình UAV tại Đà Nẵng',
    slug: 'khao-sat-uav-da-nang',
    summary: 'Ứng dụng UAV bay tự động lập bản đồ hạ tầng.',
    clientName: 'Công ty Hạ tầng Miền Trung',
    projectDate: '2026-12-09T00:00:00.000Z',
  },
  {
    id: 22,
    _status: 'draft',
    title: 'Dự án UAV nháp',
    slug: 'du-an-uav-nhap',
    summary: 'Dự án nháp không công khai.',
    projectDate: '2026-12-12T00:00:00.000Z',
  },
]

const SAMPLE_STORIES = [
  {
    id: 31,
    _status: 'published',
    consentConfirmed: true,
    consentNote: 'Ghi chú nội bộ Zalo 07/12/2026',
    title: 'Anh Minh hoàn thành chứng chỉ UAV và nhận job khảo sát',
    slug: 'anh-minh-uav',
    studentName: 'Nguyễn Minh',
    studentPhone: '0912345678',
    outcomeHeadline: 'Nhận dự án khảo sát UAV sau 4 tuần',
    summary: 'Chia sẻ thực tế từ học viên khóa UAV.',
    course: {
      id: 1,
      slug: 'chung-chi-uav-hang-a',
      title: 'Chứng chỉ UAV Hạng A',
      _status: 'published',
    },
    publishedAt: '2026-12-10T10:00:00.000Z',
  },
  {
    id: 32,
    _status: 'published',
    consentConfirmed: false,
    title: 'Câu chuyện UAV chưa có đồng ý công khai',
    slug: 'cau-chuyen-uav-chua-dong-y',
    studentName: 'Lê Ẩn Danh',
    studentPhone: '0988777666',
    outcomeHeadline: 'Chưa xác nhận',
    publishedAt: '2026-12-12T10:00:00.000Z',
  },
  {
    id: 33,
    _status: 'draft',
    consentConfirmed: true,
    title: 'Câu chuyện UAV bản nháp',
    slug: 'cau-chuyen-uav-nhap',
    studentName: 'Trần Nháp',
    outcomeHeadline: 'Nháp',
    publishedAt: '2026-12-12T10:00:00.000Z',
  },
]

describe('UI-05 — Site-wide search, suggest API, rate limiting, student-story links & sitemap', () => {
  describe('Query sanitization & empty-query DB short-circuit', () => {
    it('trims whitespace, enforces 100-char max length, and returns null for empty queries', () => {
      expect(SEARCH_MAX_QUERY_LENGTH).toBe(100)
      expect(sanitizeSearchQuery('')).toBeNull()
      expect(sanitizeSearchQuery('    \t\n  ')).toBeNull()
      expect(sanitizeSearchQuery(undefined)).toBeNull()
      expect(sanitizeSearchQuery('  chung   chi   uav  ')).toBe('chung chi uav')
      expect(sanitizeSearchQuery('x'.repeat(180))?.length).toBe(100)
    })

    it('never queries content DB collections when query is empty or whitespace-only', async () => {
      const loadContentDataset = vi.fn(async () => ({
        courses: SAMPLE_COURSES,
        posts: SAMPLE_POSTS,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
      }))
      const loadPopularKeywords = vi.fn(async () => ['Chứng chỉ UAV', 'Flycam', 'FPV'])

      const emptyRes = await executeSiteSearch({
        searchParams: { q: '   ' },
        loadContentDataset,
        loadPopularKeywords,
      })

      expect(emptyRes.query).toBeNull()
      expect(emptyRes.items).toEqual([])
      expect(emptyRes.popularKeywords).toEqual(['Chứng chỉ UAV', 'Flycam', 'FPV'])
      expect(loadContentDataset).toHaveBeenCalledTimes(0)
      expect(loadPopularKeywords).toHaveBeenCalledTimes(1)

      const matchedRes = await executeSiteSearch({
        searchParams: { q: 'uav' },
        loadContentDataset,
        loadPopularKeywords,
      })
      expect(loadContentDataset).toHaveBeenCalledTimes(1)
      expect(matchedRes.totalMatchingAll).toBe(4)
    })

    it('extracts popular search keywords dynamically from visible CMS course group terms only', () => {
      const keywords = extractPopularSearchKeywords({
        vocabularies: [
          { id: 1, key: 'linh-vuc', appliesTo: ['courses'], visible: true },
          { id: 2, key: 'loai-job', appliesTo: ['projects'], visible: true },
        ],
        terms: [
          { id: 10, vocabulary: 1, name: 'Chứng chỉ UAV', parent: null, order: 1, visible: true },
          { id: 11, vocabulary: 1, name: 'Hạng A', parent: 10, order: 1, visible: true },
          { id: 12, vocabulary: 1, name: 'Flycam', parent: null, order: 2, visible: true },
          { id: 13, vocabulary: 1, name: 'Nhóm ẩn', parent: null, order: 3, visible: false },
          { id: 20, vocabulary: 2, name: 'Cinematic Dự Án', parent: null, order: 1, visible: true },
        ],
      })

      expect(keywords).toEqual(['Chứng chỉ UAV', 'Flycam'])
    })
  })

  describe('buildSearchResult (published-only, accent-insensitive, type tabs, pagination)', () => {
    it('returns published courses, posts, projects, and consented stories only without PII leaks', () => {
      const result = buildSearchResult({
        courses: SAMPLE_COURSES,
        posts: SAMPLE_POSTS,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        searchParams: { q: 'chung chi uav' },
      })

      // Accent-insensitive Vietnamese search matches course + consented story
      expect(result.totalMatchingAll).toBe(2)
      expect(result.counts).toEqual({
        all: 2,
        'khoa-hoc': 1,
        'bai-viet': 0,
        'du-an': 0,
        'cau-chuyen': 1,
      })

      const allUav = buildSearchResult({
        courses: SAMPLE_COURSES,
        posts: SAMPLE_POSTS,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        searchParams: { q: 'UAV' },
      })

      expect(allUav.totalMatchingAll).toBe(4)
      expect(allUav.counts).toEqual({
        all: 4,
        'khoa-hoc': 1,
        'bai-viet': 1,
        'du-an': 1,
        'cau-chuyen': 1,
      })

      const storyItem = allUav.items.find((item) => item.contentType === 'cau-chuyen')
      expect(storyItem?.href).toBe('/student-stories/anh-minh-uav/')

      const serialized = JSON.stringify(allUav)
      expect(serialized).not.toContain('nháp')
      expect(serialized).not.toContain('chưa có đồng ý')
      expect(serialized).not.toContain('0912345678')
      expect(serialized).not.toContain('0988777666')
      expect(serialized).not.toContain('Ghi chú nội bộ')
    })

    it('filters by ?type= and preserves both q and type across pagination links', () => {
      const manyPosts = Array.from({ length: SEARCH_PAGE_SIZE + 2 }, (_, idx) => ({
        id: 100 + idx,
        _status: 'published',
        title: `Hướng dẫn bay FPV phần ${idx + 1}`,
        slug: `huong-dan-fpv-${idx + 1}`,
        excerpt: 'Bài viết kỹ thuật FPV.',
        publishedAt: new Date(Date.UTC(2026, 11, 1 + idx)).toISOString(),
      }))

      const page1 = buildSearchResult({
        courses: SAMPLE_COURSES,
        posts: manyPosts,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        searchParams: { q: 'fpv', type: 'bai-viet', page: '1' },
      })

      expect(page1.activeType).toBe('bai-viet')
      expect(page1.items).toHaveLength(SEARCH_PAGE_SIZE)
      expect(page1.pagination.currentPage).toBe(1)
      expect(page1.pagination.totalPages).toBe(2)
      expect(page1.pagination.prevHref).toBeNull()
      expect(page1.pagination.nextHref).toBe('/search/?q=fpv&type=bai-viet&page=2')

      const page2 = buildSearchResult({
        courses: SAMPLE_COURSES,
        posts: manyPosts,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        searchParams: { q: 'fpv', type: 'bai-viet', page: '2' },
      })

      expect(page2.items).toHaveLength(2)
      expect(page2.pagination.prevHref).toBe('/search/?q=fpv&type=bai-viet')
      expect(page2.pagination.nextHref).toBeNull()

      expect(buildSearchHref({ q: 'bay', type: 'khoa-hoc', page: 1 })).toBe(
        '/search/?q=bay&type=khoa-hoc',
      )
      expect(buildSearchHref({ q: 'bay', type: null, page: 2 })).toBe('/search/?q=bay&page=2')
    })
  })

  describe('Suggest API (/api/search/suggest) — public fields only, min 2 chars, max 6, rate limiting', () => {
    it('returns max 6 suggestions with strictly public fields and never leaks drafts/unconsented/PII', () => {
      const manyCourses = Array.from({ length: 10 }, (_, idx) => ({
        id: 200 + idx,
        _status: 'published',
        title: `Khóa học bay drone nâng cao ${idx + 1}`,
        slug: `drone-nang-cao-${idx + 1}`,
        summary: 'Đào tạo thực hành drone.',
      }))

      expect(
        buildSearchSuggestions({
          courses: manyCourses,
          posts: [],
          projects: [],
          stories: SAMPLE_STORIES,
          rawQuery: 'a',
        }),
      ).toEqual([])

      const suggestions = buildSearchSuggestions({
        courses: manyCourses,
        posts: SAMPLE_POSTS,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        rawQuery: 'drone',
      })
      expect(suggestions).toHaveLength(SEARCH_SUGGEST_MAX_RESULTS)
      for (const item of suggestions) {
        expect(Object.keys(item).sort()).toEqual(['href', 'title', 'type', 'typeLabel'])
      }

      const uavSuggestions = buildSearchSuggestions({
        courses: SAMPLE_COURSES,
        posts: SAMPLE_POSTS,
        projects: SAMPLE_PROJECTS,
        stories: SAMPLE_STORIES,
        rawQuery: 'uav',
      })
      expect(uavSuggestions).toHaveLength(4)
      expect(uavSuggestions.some((s) => s.href === '/student-stories/anh-minh-uav/')).toBe(true)
      const serialized = JSON.stringify(uavSuggestions)
      expect(serialized).not.toContain('chưa có đồng ý')
      expect(serialized).not.toContain('0912345678')
      expect(serialized).not.toContain('nháp')
    })

    it('enforces per-IP sliding-window rate limiting (HTTP 429) and skips DB lookup on short queries', async () => {
      const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 60_000 })
      const loadSuggestions = vi.fn(async () => [
        {
          title: 'Chứng chỉ UAV Hạng A',
          type: 'khoa-hoc' as const,
          typeLabel: 'Khóa học',
          href: '/courses/chung-chi-uav-hang-a/',
        },
      ])

      expect(SEARCH_SUGGEST_RATE_LIMIT_MAX).toBeGreaterThanOrEqual(20)

      // Short query (< 2 chars) returns [] without calling DB loader
      const shortRes = await handleSearchSuggestRequest({
        requestUrl: 'http://localhost:3000/api/search/suggest?q=a',
        headers: new Headers({ 'x-forwarded-for': '203.0.113.10' }),
        rateLimiter: limiter,
        loadSuggestions,
      })
      expect(shortRes.status).toBe(200)
      expect(await shortRes.json()).toEqual({ query: 'a', suggestions: [] })
      expect(loadSuggestions).toHaveBeenCalledTimes(0)

      // 2nd request from same IP succeeds
      const okRes = await handleSearchSuggestRequest({
        requestUrl: 'http://localhost:3000/api/search/suggest?q=uav',
        headers: new Headers({ 'x-forwarded-for': '203.0.113.10' }),
        rateLimiter: limiter,
        loadSuggestions,
      })
      expect(okRes.status).toBe(200)
      expect(okRes.headers.get('cache-control')).toContain('no-store')
      expect(okRes.headers.get('x-robots-tag')).toContain('noindex')
      expect(loadSuggestions).toHaveBeenCalledTimes(1)

      // 3rd request from same IP hits rate limit (429)
      const limitedRes = await handleSearchSuggestRequest({
        requestUrl: 'http://localhost:3000/api/search/suggest?q=uav',
        headers: new Headers({ 'x-forwarded-for': '203.0.113.10' }),
        rateLimiter: limiter,
        loadSuggestions,
      })
      expect(limitedRes.status).toBe(429)
      expect(limitedRes.headers.get('retry-after')).toBeTruthy()
      expect(loadSuggestions).toHaveBeenCalledTimes(1)

      // Different IP is still allowed
      const otherIpRes = await handleSearchSuggestRequest({
        requestUrl: 'http://localhost:3000/api/search/suggest?q=uav',
        headers: new Headers({ 'x-forwarded-for': '203.0.113.11' }),
        rateLimiter: limiter,
        loadSuggestions,
      })
      expect(otherIpRes.status).toBe(200)
    })
  })

  describe('Student stories links (/community/), sitemap inclusion, and cache revalidation', () => {
    it('links /community/ student story cards directly to /student-stories/<slug>/', () => {
      const card = mapStoryToCommunityItem(SAMPLE_STORIES[0]!)
      expect(card).not.toBeNull()
      expect(card?.href).toBe('/student-stories/anh-minh-uav/')
      expect(mapStoryToCommunityItem(SAMPLE_STORIES[1]!)).toBeNull()
      expect(mapStoryToCommunityItem(SAMPLE_STORIES[2]!)).toBeNull()
    })

    it('includes published consent-confirmed student stories in sitemap, excludes drafts/unconsented and /search/', () => {
      const entries = buildSitemapEntries({
        siteUrl: SITE_URL,
        courses: [],
        classes: [],
        projects: [],
        posts: [],
        studentStories: [
          {
            slug: 'anh-minh-uav',
            _status: 'published',
            consentConfirmed: true,
            updatedAt: '2026-12-10T10:00:00.000Z',
          },
          {
            slug: 'chua-dong-y',
            _status: 'published',
            consentConfirmed: false,
            updatedAt: '2026-12-11T10:00:00.000Z',
          },
          {
            slug: 'nhap-story',
            _status: 'draft',
            consentConfirmed: true,
            updatedAt: '2026-12-12T10:00:00.000Z',
          },
        ],
        services: [],
        pages: [],
      })

      const urls = entries.map((entry) => entry.url)
      expect(urls).toContain(buildCanonicalUrl('/student-stories/anh-minh-uav/', SITE_URL))
      expect(urls).not.toContain(buildCanonicalUrl('/student-stories/chua-dong-y/', SITE_URL))
      expect(urls).not.toContain(buildCanonicalUrl('/student-stories/nhap-story/', SITE_URL))
      expect(urls.some((u) => u.includes('/search/'))).toBe(false)
      expect(urls.some((u) => u.includes('/content/'))).toBe(false)
    })

    it('revalidates /community, /sitemap.xml, and /student-stories/[slug] when student-stories change', () => {
      const targets = getRevalidationTargets('student-stories', { slug: 'anh-minh-uav' })
      expect(targets.tags).toContain(CACHE_TAGS.studentStories)
      expect(targets.tags).toContain(CACHE_TAGS.sitemap)
      expect(targets.paths).toContainEqual({ path: '/community' })
      expect(targets.paths).toContainEqual({ path: '/sitemap.xml' })
      expect(targets.paths).toContainEqual({ path: '/student-stories/[slug]', type: 'page' })
      expect(targets.paths).toContainEqual({ path: '/student-stories/anh-minh-uav' })
    })
  })
})
