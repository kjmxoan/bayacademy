import { describe, expect, it } from 'vitest'

import {
  ABOUT_INTRO_PAGE_SLUGS,
  buildAboutTeamResult,
  mapAboutPersonCard,
  resolveAboutIntroPage,
} from '@/lib/about-props'
import { getRevalidationTargets } from '@/lib/cache'
import {
  buildCommunityListResult,
  COMMUNITY_PAGE_SIZE,
  COMMUNITY_TERM_OPTIONS,
} from '@/lib/community-props'
import {
  buildCoursesTermSelectOptions,
  filterAndSortCourseCatalogCards,
  mapCourseCatalogCard,
  resolveCourseCatalogFilter,
} from '@/lib/courses-list-props'
import {
  buildListingCanonicalUrl,
  buildListingHref,
  buildListingPagination,
  matchesVietnameseSearch,
  normalizeVietnameseSearchText,
  paginateListingItems,
  parseListingPageParam,
  sanitizeListingSearchQuery,
  shouldNoindexListingPage,
} from '@/lib/listing-query'
import { isCacheablePublicIndexPath } from '@/lib/public-cache-headers'
import { buildCanonicalUrl, buildPublicPageMetadata, type SiteSeoSettings } from '@/lib/seo'
import { buildSitemapEntries } from '@/lib/sitemap'
import { parseVnDateTime } from '@/lib/time'

const SITE_URL = 'https://bayacademy.com.vn'

const SAMPLE_SITE_SEO: SiteSeoSettings = {
  siteName: 'BAY Academy',
  defaultDescription: 'Học viện đào tạo bay UAV, Flycam, FPV và Dù lượn thực chiến tại Việt Nam.',
  defaultOgImage: null,
  logo: null,
  contact: {
    hotline: null,
    email: null,
    address: null,
    sameAs: [],
  },
}

describe('UI-03 — Shared listing query, Vietnamese search, canonical URLs, /community and /about logic', () => {
  describe('Vietnamese accent-insensitive search & pagination URL helpers', () => {
    it('normalizes Vietnamese accents, đ/Đ, case, and whitespace consistently', () => {
      expect(normalizeVietnameseSearchText('  Đào tạo Dù Lượn & Chứng Chỉ UAV  ')).toBe(
        'dao tao du luon & chung chi uav',
      )
      expect(normalizeVietnameseSearchText('Người mới bắt đầu')).toBe('nguoi moi bat dau')

      expect(matchesVietnameseSearch(['Dù lượn Paramotor'], 'du luon')).toBe(true)
      expect(matchesVietnameseSearch(['Chứng chỉ UAV Hạng A'], 'CHUNG CHI A')).toBe(true)
      expect(matchesVietnameseSearch(['Đội ngũ giảng viên BAY'], 'doi ngu bay')).toBe(true)
      expect(matchesVietnameseSearch(['Flycam Ready to Fly'], 'paramotor')).toBe(false)
      expect(matchesVietnameseSearch(['Flycam Ready to Fly'], '')).toBe(true)
    })

    it('sanitizes q, bounds page, paginates safely, and preserves q & term while omitting page=1', () => {
      expect(sanitizeListingSearchQuery('   bay   fpv  ')).toBe('bay fpv')
      expect(sanitizeListingSearchQuery(['  uav ', 'other'])).toBe('uav')
      expect(sanitizeListingSearchQuery('   ')).toBeNull()
      expect(sanitizeListingSearchQuery('a'.repeat(150))?.length).toBe(100)

      expect(parseListingPageParam(undefined)).toBe(1)
      expect(parseListingPageParam('0')).toBe(1)
      expect(parseListingPageParam('-2')).toBe(1)
      expect(parseListingPageParam('abc')).toBe(1)
      expect(parseListingPageParam('2')).toBe(2)

      const paged = paginateListingItems([1, 2, 3, 4, 5, 6, 7], { page: 2, pageSize: 3 })
      expect(paged).toEqual({
        items: [4, 5, 6],
        totalItems: 7,
        currentPage: 2,
        totalPages: 3,
      })

      const clamped = paginateListingItems([1, 2], { page: 9, pageSize: 6 })
      expect(clamped.currentPage).toBe(1)
      expect(clamped.totalPages).toBe(1)

      const empty = paginateListingItems([], { page: 2, pageSize: 6 })
      expect(empty).toEqual({ items: [], totalItems: 0, currentPage: 1, totalPages: 1 })

      expect(
        buildListingHref({
          pathname: '/community',
          q: 'bay uav',
          term: 'kien-thuc',
          page: 1,
        }),
      ).toBe('/community/?term=kien-thuc&q=bay+uav')

      expect(
        buildListingHref({
          pathname: '/community/',
          q: 'bay uav',
          term: 'kien-thuc',
          page: 2,
        }),
      ).toBe('/community/?term=kien-thuc&q=bay+uav&page=2')

      const pagination = buildListingPagination({
        pathname: '/community/',
        currentPage: 2,
        totalPages: 3,
        q: 'fpv',
        term: 'ket-noi',
      })
      expect(pagination).toEqual({
        currentPage: 2,
        totalPages: 3,
        prevHref: '/community/?term=ket-noi&q=fpv',
        nextHref: '/community/?term=ket-noi&q=fpv&page=3',
      })
    })

    it('builds listing canonical keeping valid ?term, omitting ?page=1, keeping ?page>1, and stripping q/tracking params', () => {
      expect(
        buildListingCanonicalUrl({
          pathname: '/courses/',
          term: null,
          page: 1,
          siteUrl: SITE_URL,
        }),
      ).toBe('https://bayacademy.com.vn/courses/')

      expect(
        buildListingCanonicalUrl({
          pathname: '/courses/',
          term: 'flycam',
          page: 1,
          siteUrl: SITE_URL,
        }),
      ).toBe('https://bayacademy.com.vn/courses/?term=flycam')

      expect(
        buildListingCanonicalUrl({
          pathname: '/community/',
          term: 'kien-thuc',
          page: 2,
          siteUrl: SITE_URL,
        }),
      ).toBe('https://bayacademy.com.vn/community/?term=kien-thuc&page=2')

      expect(
        buildListingCanonicalUrl({
          pathname: '/community/',
          term: 'INVALID!!',
          page: 1,
          siteUrl: SITE_URL,
        }),
      ).toBe('https://bayacademy.com.vn/community/')

      // buildPublicPageMetadata honors explicit canonicalUrl override
      const meta = buildPublicPageMetadata({
        pageTitle: 'Cộng đồng',
        pathname: '/community/',
        canonicalUrl: buildListingCanonicalUrl({
          pathname: '/community/',
          term: 'con-nguoi',
          page: 1,
          siteUrl: SITE_URL,
        }),
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: SITE_URL,
        env: { SITE_ENV: 'production' },
      })
      expect(meta.alternates?.canonical).toBe('https://bayacademy.com.vn/community/?term=con-nguoi')

      // noindex policy: clean index & clean ?term= stay indexable; ?q=, ?utm_source=, ?page=1, facets are noindex
      expect(
        shouldNoindexListingPage({
          searchParams: {},
          validTermSlug: null,
        }),
      ).toBe(false)
      expect(
        shouldNoindexListingPage({
          searchParams: { term: 'kien-thuc' },
          validTermSlug: 'kien-thuc',
        }),
      ).toBe(false)
      expect(
        shouldNoindexListingPage({
          searchParams: { term: 'kien-thuc', page: '2' },
          validTermSlug: 'kien-thuc',
        }),
      ).toBe(false)
      expect(
        shouldNoindexListingPage({
          searchParams: { term: 'kien-thuc', page: '1' },
          validTermSlug: 'kien-thuc',
        }),
      ).toBe(true)
      expect(
        shouldNoindexListingPage({
          searchParams: { q: 'flycam' },
          validTermSlug: null,
        }),
      ).toBe(true)
      expect(
        shouldNoindexListingPage({
          searchParams: { utm_source: 'fb', fbclid: '123' },
          validTermSlug: null,
        }),
      ).toBe(true)
    })
  })

  describe('/courses/ ?term= & Vietnamese ?q= support', () => {
    const vocabularies = [{ id: 1, key: 'linh-vuc', name: 'Lĩnh vực đào tạo' }]
    const terms = [
      {
        id: 10,
        vocabularyId: 1,
        name: 'Chứng chỉ UAV',
        slug: 'chung-chi-uav',
        parentId: null,
        order: 1,
        visible: true,
      },
      {
        id: 20,
        vocabularyId: 1,
        name: 'Flycam',
        slug: 'flycam',
        parentId: null,
        order: 2,
        visible: true,
      },
      {
        id: 21,
        vocabularyId: 1,
        name: 'Cinematic',
        slug: 'flycam-cinematic',
        parentId: 20,
        order: 1,
        visible: true,
      },
      {
        id: 30,
        vocabularyId: 1,
        name: 'Nhóm ẩn',
        slug: 'nhom-an',
        parentId: null,
        order: 3,
        visible: false,
      },
    ]

    it('accepts ?term=<slug> alongside ?linh-vuc=<slug>, generates CMS select options, and filters accent-insensitively by q', () => {
      const viaTerm = resolveCourseCatalogFilter({
        searchParams: { term: 'flycam' },
        vocabularies,
        terms,
      })
      expect(viaTerm.hasFilter).toBe(true)
      expect(viaTerm.activeTerm?.slug).toBe('flycam')
      expect(viaTerm.activeTermParamKey).toBe('term')
      expect(viaTerm.matchingTermIds).toEqual([20, 21])

      const options = buildCoursesTermSelectOptions({
        vocabularies,
        terms,
      })
      expect(options.map((o) => o.value)).toEqual(['chung-chi-uav', 'flycam', 'flycam-cinematic'])
      expect(options.some((o) => o.value === 'nhom-an')).toBe(false)

      const now = parseVnDateTime('2027-01-10', '09:00:00')
      const cardA = mapCourseCatalogCard({
        course: {
          id: 1,
          title: 'Dù lượn Paramotor',
          slug: 'du-luon-paramotor',
          summary: 'Đào tạo bay dù lượn có động cơ an toàn.',
        },
        classes: [],
        now,
      })!
      const cardB = mapCourseCatalogCard({
        course: {
          id: 2,
          title: 'Chứng chỉ UAV Hạng A',
          slug: 'chung-chi-uav-hang-a',
          summary: 'Luyện thi chứng chỉ bay hợp pháp.',
        },
        classes: [],
        now,
      })!

      const searched = filterAndSortCourseCatalogCards([cardA, cardB], {
        locationId: null,
        level: null,
        sort: 'noi-bat',
        query: 'du luon',
      })
      expect(searched.map((c) => c.slug)).toEqual(['du-luon-paramotor'])
    })
  })

  describe('/community/ aggregator (published-only, 3 groups, newest-first, detail links)', () => {
    const samplePosts = [
      {
        id: 1,
        _status: 'published',
        title: 'Luật bay UAV 2026 cần biết',
        slug: 'luat-bay-uav-2026',
        excerpt: 'Tổng hợp quy định xin phép bay tại Việt Nam.',
        publishedAt: '2026-12-08T08:00:00.000Z',
      },
      {
        id: 2,
        _status: 'draft',
        title: 'Bài viết nháp không được hiện',
        slug: 'bai-viet-nhap',
        excerpt: 'Nội dung nháp.',
        publishedAt: '2026-12-12T08:00:00.000Z',
      },
    ]

    const sampleStories = [
      {
        id: 10,
        _status: 'published',
        consentConfirmed: true,
        title: 'Anh Minh làm chủ FPV quay sự kiện',
        slug: 'anh-minh-fpv',
        studentName: 'Nguyễn Minh',
        studentPhone: '0912345678',
        outcomeHeadline: 'Nhận dự án thương mại sau 6 tuần',
        summary: 'Từ người mới tới phi công FPV chuyên nghiệp.',
        course: { id: 100, slug: 'fpv-cinematic', title: 'FPV Cinematic', _status: 'published' },
        publishedAt: '2026-12-10T09:00:00.000Z',
      },
      {
        id: 11,
        _status: 'published',
        consentConfirmed: false,
        title: 'Câu chuyện chưa đồng ý công khai',
        slug: 'chua-dong-y',
        studentName: 'Lê Ẩn',
        outcomeHeadline: 'Ẩn',
        course: { id: 100, slug: 'fpv-cinematic', title: 'FPV Cinematic', _status: 'published' },
        publishedAt: '2026-12-11T09:00:00.000Z',
      },
      {
        id: 12,
        _status: 'draft',
        consentConfirmed: true,
        title: 'Câu chuyện nháp',
        slug: 'cau-chuyen-nhap',
        studentName: 'Trần Nháp',
        outcomeHeadline: 'Nháp',
        course: { id: 100, slug: 'fpv-cinematic', title: 'FPV Cinematic', _status: 'published' },
        publishedAt: '2026-12-12T09:00:00.000Z',
      },
    ]

    const sampleProjects = [
      {
        id: 20,
        _status: 'published',
        title: 'Quay Flycam Lễ hội ánh sáng Đà Nẵng',
        slug: 'flycam-le-hoi-da-nang',
        summary: 'Ekip BAY triển khai 3 tổ bay song song.',
        clientName: 'Sở Du Lịch',
        projectDate: '2026-12-09T00:00:00.000Z',
      },
      {
        id: 21,
        _status: 'draft',
        title: 'Dự án nháp nội bộ',
        slug: 'du-an-nhap',
        summary: 'Không được hiển thị.',
        projectDate: '2026-12-12T00:00:00.000Z',
      },
    ]

    it('exposes exactly 3 groups (kien-thuc, con-nguoi, ket-noi), hides drafts/unconsented stories/PII, and sorts newest first', () => {
      expect(COMMUNITY_PAGE_SIZE).toBe(6)
      expect(COMMUNITY_TERM_OPTIONS.map((t) => t.value)).toEqual([
        'kien-thuc',
        'con-nguoi',
        'ket-noi',
      ])

      const all = buildCommunityListResult({
        posts: samplePosts,
        stories: sampleStories,
        projects: sampleProjects,
        searchParams: {},
      })

      expect(all.totalItems).toBe(3)
      // Newest first: Dec 10 (story) -> Dec 09 (project) -> Dec 08 (post)
      expect(all.items.map((item) => item.termSlug)).toEqual(['con-nguoi', 'ket-noi', 'kien-thuc'])
      expect(all.items.map((item) => item.href)).toEqual([
        '/courses/fpv-cinematic/#cau-chuyen-hoc-vien',
        '/projects/flycam-le-hoi-da-nang/',
        '/blog/luat-bay-uav-2026/',
      ])

      // Zero drafts, zero unconsented stories, zero phone PII
      const serialized = JSON.stringify(all.items)
      expect(serialized).not.toContain('Bài viết nháp')
      expect(serialized).not.toContain('Câu chuyện nháp')
      expect(serialized).not.toContain('chưa đồng ý')
      expect(serialized).not.toContain('Dự án nháp')
      expect(serialized).not.toContain('0912345678')
    })

    it('filters cleanly by ?term=kien-thuc|con-nguoi|ket-noi and accent-insensitive ?q=', () => {
      const kienThuc = buildCommunityListResult({
        posts: samplePosts,
        stories: sampleStories,
        projects: sampleProjects,
        searchParams: { term: 'kien-thuc' },
      })
      expect(kienThuc.activeTermSlug).toBe('kien-thuc')
      expect(kienThuc.items).toHaveLength(1)
      expect(kienThuc.items[0]?.href).toBe('/blog/luat-bay-uav-2026/')

      const conNguoi = buildCommunityListResult({
        posts: samplePosts,
        stories: sampleStories,
        projects: sampleProjects,
        searchParams: { term: 'con-nguoi' },
      })
      expect(conNguoi.activeTermSlug).toBe('con-nguoi')
      expect(conNguoi.items).toHaveLength(1)
      expect(conNguoi.items[0]?.categoryLabel).toBe('Con người')

      const ketNoi = buildCommunityListResult({
        posts: samplePosts,
        stories: sampleStories,
        projects: sampleProjects,
        searchParams: { term: 'ket-noi' },
      })
      expect(ketNoi.activeTermSlug).toBe('ket-noi')
      expect(ketNoi.items).toHaveLength(1)
      expect(ketNoi.items[0]?.categoryLabel).toBe('Kết nối')

      const accentSearch = buildCommunityListResult({
        posts: samplePosts,
        stories: sampleStories,
        projects: sampleProjects,
        searchParams: { q: 'da nang' },
      })
      expect(accentSearch.items).toHaveLength(1)
      expect(accentSearch.items[0]?.title).toContain('Đà Nẵng')
    })
  })

  describe('/about/ intro page resolution & published People grid', () => {
    it('resolves published intro page by slug priority (ve-bay > gioi-thieu > about) and returns null when missing or draft', () => {
      expect(ABOUT_INTRO_PAGE_SLUGS).toEqual(['ve-bay', 'gioi-thieu', 'about'])

      expect(resolveAboutIntroPage([])).toBeNull()
      expect(
        resolveAboutIntroPage([
          { id: 1, slug: 've-bay', title: 'Về BAY nháp', _status: 'draft' },
          { id: 2, slug: 'chinh-sach-bao-mat', title: 'Chính sách', _status: 'published' },
        ]),
      ).toBeNull()

      const picked = resolveAboutIntroPage([
        { id: 2, slug: 'gioi-thieu', title: 'Giới thiệu chung', _status: 'published' },
        {
          id: 3,
          slug: 've-bay',
          title: 'Về BAY Academy',
          summary: 'Tầm nhìn đào tạo',
          _status: 'published',
        },
      ])
      expect(picked?.slug).toBe('ve-bay')
      expect(picked?.title).toBe('Về BAY Academy')
    })

    it('maps published People only, excludes drafts, and supports accent-insensitive search', () => {
      expect(
        mapAboutPersonCard({
          id: 1,
          _status: 'draft',
          name: 'Giảng viên Nháp',
          roleTitle: 'Draft',
          kind: ['instructor'],
        }),
      ).toBeNull()

      const result = buildAboutTeamResult({
        people: [
          {
            id: 1,
            _status: 'published',
            name: 'Nguyễn Văn Quân',
            roleTitle: 'Giảng viên trưởng UAV',
            kind: ['instructor', 'pilot'],
          },
          {
            id: 2,
            _status: 'published',
            name: 'Trần Hải Đăng',
            roleTitle: 'Chuyên gia FPV',
            kind: ['expert'],
          },
          {
            id: 3,
            _status: 'draft',
            name: 'Lê Bản Nháp',
            roleTitle: 'Không hiển thị',
            kind: ['staff'],
          },
        ],
        searchParams: { q: 'giang vien uav' },
      })

      expect(result.totalItems).toBe(1)
      expect(result.items[0]?.name).toBe('Nguyễn Văn Quân')
      expect(result.items[0]?.roleTitle).toBe('Giảng viên trưởng UAV')
      expect(result.items[0]?.kindLabels).toEqual(['Giảng viên', 'Phi công'])
    })
  })

  describe('Sitemap, CDN index cache allowlist, and cache revalidation for /community/ and /about/', () => {
    it('includes /community/ and /about/ in sitemap, index cache allowlist, and revalidation targets', () => {
      const entries = buildSitemapEntries({
        siteUrl: SITE_URL,
        courses: [],
        classes: [],
        projects: [],
        posts: [],
        services: [],
        pages: [],
      })
      const urls = entries.map((e) => e.url)
      expect(urls).toContain(buildCanonicalUrl('/community/', SITE_URL))
      expect(urls).toContain(buildCanonicalUrl('/about/', SITE_URL))

      expect(isCacheablePublicIndexPath('/community/')).toBe(true)
      expect(isCacheablePublicIndexPath('/about/')).toBe(true)

      expect(getRevalidationTargets('posts').paths).toContainEqual({ path: '/community' })
      expect(getRevalidationTargets('projects').paths).toContainEqual({ path: '/community' })
      expect(getRevalidationTargets('student-stories').paths).toContainEqual({ path: '/community' })
      expect(getRevalidationTargets('pages').paths).toContainEqual({ path: '/about' })
      expect(getRevalidationTargets('people').paths).toContainEqual({ path: '/about' })
    })
  })
})
