import { describe, expect, it } from 'vitest'

import {
  BLOG_PAGE_SIZE,
  buildBlogPagination,
  buildBlogPostSeoMetadata,
  mapBlogCardProps,
  mapBlogDetailProps,
  parseBlogPageParam,
  serializeBlogListCacheKey,
} from '@/lib/blog-props'
import { getRevalidationTargets } from '@/lib/cache'
import {
  buildServiceSeoMetadata,
  buildStaticPageSeoMetadata,
  mapServiceDetailProps,
  mapStaticPageDetailProps,
} from '@/lib/content-pages-props'
import { mapCourseCatalogCard, resolveCourseCatalogFilter } from '@/lib/courses-list-props'
import {
  MAX_LIST_PAGE,
  parseValidPageParam,
  sanitizeFilterQueryParams,
  serializeFilterQuery,
} from '@/lib/list-query'
import {
  buildAdminPreviewUrl,
  buildPreviewDestinationPath,
  isPreviewableCollection,
} from '@/lib/preview'
import { parseVnDateTime } from '@/lib/time'

const NOW = parseVnDateTime('2026-12-10', '10:00:00')

describe('E4-05 & E4-06 — Public pages props, taxonomy descendant filtering, pagination, preview, and revalidation', () => {
  describe('/courses/ taxonomy filtering (BR-TAX-03) and course catalog cards', () => {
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
        id: 11,
        vocabularyId: 1,
        name: 'Hạng A',
        slug: 'hang-a',
        parentId: 10,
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
        name: 'Ready to Fly',
        slug: 'flycam-ready-to-fly',
        parentId: 20,
        order: 1,
        visible: true,
      },
      {
        id: 22,
        vocabularyId: 1,
        name: 'Cinematic',
        slug: 'flycam-cinematic',
        parentId: 20,
        order: 2,
        visible: true,
      },
      {
        id: 23,
        vocabularyId: 1,
        name: 'Nhóm ẩn',
        slug: 'flycam-an',
        parentId: 20,
        order: 3,
        visible: false,
      },
    ]

    it('resolves parent term filter including all visible descendants via valid vocabulary key only', () => {
      const byVocabKey = resolveCourseCatalogFilter({
        searchParams: { 'linh-vuc': 'flycam' },
        vocabularies,
        terms,
      })
      expect(byVocabKey.hasFilter).toBe(true)
      expect(byVocabKey.activeTerm?.slug).toBe('flycam')
      expect(byVocabKey.matchingTermIds).toEqual([20, 21, 22])
      expect(byVocabKey.childFilters.map((c) => c.slug)).toEqual([
        'flycam-ready-to-fly',
        'flycam-cinematic',
      ])
    })

    it('ignores unknown query keys and invalid slugs so page falls back cleanly as unfiltered', () => {
      const unknownKey = resolveCourseCatalogFilter({
        searchParams: { nhom: 'flycam', utm_source: 'fb', fbclid: '123' },
        vocabularies,
        terms,
      })
      expect(unknownKey.hasFilter).toBe(false)
      expect(unknownKey.activeTerm).toBeNull()
      expect(unknownKey.matchingTermIds).toEqual([])

      const invalidSlug = resolveCourseCatalogFilter({
        searchParams: { 'linh-vuc': 'FLYCAM_INVALID!!' },
        vocabularies,
        terms,
      })
      expect(invalidSlug.hasFilter).toBe(false)
      expect(invalidSlug.activeTerm).toBeNull()
      expect(invalidSlug.matchingTermIds).toEqual([])
    })

    it('narrows to only the selected child term while preserving sibling subfilters and parent active state', () => {
      const childFilter = resolveCourseCatalogFilter({
        searchParams: { 'linh-vuc': 'flycam-cinematic' },
        vocabularies,
        terms,
      })
      expect(childFilter.hasFilter).toBe(true)
      expect(childFilter.activeTerm?.slug).toBe('flycam-cinematic')
      expect(childFilter.matchingTermIds).toEqual([22])
      expect(childFilter.rootFilters.find((r) => r.slug === 'flycam')?.hasActiveDescendant).toBe(
        true,
      )
      expect(childFilter.childFilters.find((c) => c.slug === 'flycam-cinematic')?.active).toBe(true)
    })

    it('returns empty matchingTermIds for valid-slug unknown or hidden terms under a real vocabulary key', () => {
      const hidden = resolveCourseCatalogFilter({
        searchParams: { 'linh-vuc': 'flycam-an' },
        vocabularies,
        terms,
      })
      expect(hidden.hasFilter).toBe(true)
      expect(hidden.matchingTermIds).toEqual([])

      const unknownValidSlug = resolveCourseCatalogFilter({
        searchParams: { 'linh-vuc': 'khong-ton-tai' },
        vocabularies,
        terms,
      })
      expect(unknownValidSlug.hasFilter).toBe(true)
      expect(unknownValidSlug.matchingTermIds).toEqual([])
    })

    it('sanitizes cache keys: strips utm/fbclid/gclid/unknown keys, rejects invalid slugs, caps 1 value per key, and bounds page to 1-100', () => {
      const allowedVocabularyKeys = ['linh-vuc', 'trinh-do']

      // ?utm_source=a&fbclid=b produces the exact same cache key as no params
      const emptyKey = serializeFilterQuery({ searchParams: {}, allowedVocabularyKeys })
      const trackingKey = serializeFilterQuery({
        searchParams: { utm_source: 'a', fbclid: 'b', gclid: 'c', utm_campaign: 'tet' },
        allowedVocabularyKeys,
      })
      expect(trackingKey).toBe(emptyKey)

      // Unknown keys are stripped completely
      const unknownKey = serializeFilterQuery({
        searchParams: { nhom: 'flycam', random: 'abc', foo: 'bar' },
        allowedVocabularyKeys,
      })
      expect(unknownKey).toBe(emptyKey)

      // Invalid slugs are rejected and produce the same key as unfiltered
      const badSlugsKey = serializeFilterQuery({
        searchParams: {
          'linh-vuc': '../etc/passwd',
          'trinh-do': 'UPPER_CASE_BAD',
        },
        allowedVocabularyKeys,
      })
      expect(badSlugsKey).toBe(emptyKey)

      // Valid vocabulary key with multi-value array keeps at most 1 valid slug
      const sanitizedMulti = sanitizeFilterQueryParams({
        searchParams: {
          'linh-vuc': ['flycam', 'fpv'],
          utm_source: 'google',
          trash: '123',
        },
        allowedVocabularyKeys,
      })
      expect(sanitizedMulti).toEqual({ 'linh-vuc': 'flycam' })
      expect(
        serializeFilterQuery({
          searchParams: { 'linh-vuc': ['flycam', 'fpv'], fbclid: 'xyz' },
          allowedVocabularyKeys,
        }),
      ).toBe(
        serializeFilterQuery({
          searchParams: { 'linh-vuc': 'flycam' },
          allowedVocabularyKeys,
        }),
      )

      // Valid page bounded to integer 1..100 when allowPage=true; page=1 and invalid pages collapse to empty
      expect(MAX_LIST_PAGE).toBe(100)
      expect(parseValidPageParam('1')).toBe(1)
      expect(parseValidPageParam('100')).toBe(100)
      expect(parseValidPageParam('0')).toBeNull()
      expect(parseValidPageParam('-5')).toBeNull()
      expect(parseValidPageParam('101')).toBeNull()
      expect(parseValidPageParam('99999')).toBeNull()
      expect(parseValidPageParam('2abc')).toBeNull()
      expect(parseValidPageParam('1.5')).toBeNull()

      const page1Key = serializeFilterQuery({
        searchParams: { page: '1', utm_source: 'a' },
        allowedVocabularyKeys,
        allowPage: true,
      })
      const invalidPageKey = serializeFilterQuery({
        searchParams: { page: '101', fbclid: 'b' },
        allowedVocabularyKeys,
        allowPage: true,
      })
      const noPageKey = serializeFilterQuery({
        searchParams: {},
        allowedVocabularyKeys,
        allowPage: true,
      })
      expect(page1Key).toBe(noPageKey)
      expect(invalidPageKey).toBe(noPageKey)

      expect(
        sanitizeFilterQueryParams({
          searchParams: { 'linh-vuc': 'flycam', page: '3', gclid: 'abc' },
          allowedVocabularyKeys,
          allowPage: true,
        }),
      ).toEqual({ 'linh-vuc': 'flycam', page: '3' })
    })

    it('maps course catalog card with AC-CRS-01 min class price and computed class badge', () => {
      const card = mapCourseCatalogCard({
        course: {
          id: 5,
          title: 'Flycam Cinematic',
          slug: 'flycam-cinematic',
          summary: 'Quay dựng Flycam chuyên nghiệp.',
          learningMode: 'offline',
          referencePriceVnd: 8_000_000,
          acceptsWaitlist: true,
          terms: [
            { id: 22, name: 'Cinematic', slug: 'flycam-cinematic', visible: true },
            { id: 23, name: 'Nhóm ẩn', slug: 'flycam-an', visible: false },
          ],
        },
        classes: [
          {
            id: 1,
            courseId: 5,
            _status: 'published',
            startDate: '2026-12-25T00:00:00+07:00',
            capacity: 10,
            priceVnd: 7_200_000,
            seatsTaken: 0,
          },
          {
            id: 2,
            courseId: 5,
            _status: 'published',
            startDate: '2027-01-10T00:00:00+07:00',
            capacity: 10,
            priceVnd: 8_500_000,
            seatsTaken: 0,
          },
        ],
        now: NOW,
        vocabularyKey: 'linh-vuc',
      })

      expect(card).not.toBeNull()
      expect(card?.hasDisplayedClasses).toBe(true)
      expect(card?.priceLabel).toBe('Từ 7.200.000 ₫')
      expect(card?.badge).toEqual({ label: 'Còn chỗ', tone: 'success' })
      expect(card?.terms.map((t) => t.name)).toEqual(['Cinematic'])
      expect(card?.href).toBe('/courses/flycam-cinematic/')

      // E4-03: course with no displayed classes + acceptsWaitlist=true shows "Đăng ký sớm" instead of "Từ ..."
      const earlyCard = mapCourseCatalogCard({
        course: {
          id: 6,
          title: 'Dù lượn Paramotor',
          slug: 'du-luon-paramotor',
          referencePriceVnd: 24_000_000,
          acceptsWaitlist: true,
        },
        classes: [
          {
            id: 99,
            courseId: 6,
            _status: 'draft',
            startDate: '2026-12-25T00:00:00+07:00',
            capacity: 6,
            priceVnd: 24_000_000,
          },
        ],
        now: NOW,
        vocabularyKey: 'linh-vuc',
      })
      expect(earlyCard?.hasDisplayedClasses).toBe(false)
      expect(earlyCard?.acceptsWaitlist).toBe(true)
      expect(earlyCard?.priceLabel).toBe('Đăng ký sớm')

      // Course with no displayed classes + acceptsWaitlist=false does NOT show "Đăng ký sớm"
      const noWaitlistCard = mapCourseCatalogCard({
        course: {
          id: 7,
          title: 'Khóa chuyên đề riêng',
          slug: 'khoa-chuyen-de-rieng',
          referencePriceVnd: null,
          acceptsWaitlist: false,
        },
        classes: [],
        now: NOW,
        vocabularyKey: 'linh-vuc',
      })
      expect(noWaitlistCard?.hasDisplayedClasses).toBe(false)
      expect(noWaitlistCard?.acceptsWaitlist).toBe(false)
      expect(noWaitlistCard?.priceLabel).toBe('Liên hệ')
      expect(noWaitlistCard?.badge).toBeNull()
    })
  })

  describe('/blog/ pagination and /blog/{slug}/ detail props + video facade', () => {
    it('parses page query param safely (bounded 1-100), produces stable blog cache key, and builds pagination links', () => {
      expect(BLOG_PAGE_SIZE).toBeGreaterThanOrEqual(4)
      expect(parseBlogPageParam(undefined)).toBe(1)
      expect(parseBlogPageParam('0')).toBe(1)
      expect(parseBlogPageParam('-3')).toBe(1)
      expect(parseBlogPageParam('abc')).toBe(1)
      expect(parseBlogPageParam('2abc')).toBe(1)
      expect(parseBlogPageParam('1.5')).toBe(1)
      expect(parseBlogPageParam('101')).toBe(1)
      expect(parseBlogPageParam('999999')).toBe(1)
      expect(parseBlogPageParam('2')).toBe(2)
      expect(parseBlogPageParam('100')).toBe(100)
      expect(parseBlogPageParam(['3', '4'])).toBe(3)

      // Blog cache key strips tracking/unknown params and clamps/ignores invalid pages
      expect(serializeBlogListCacheKey({ utm_source: 'a', fbclid: 'b', foo: 'bar' })).toBe(
        serializeBlogListCacheKey({}),
      )
      expect(serializeBlogListCacheKey({ page: '1' })).toBe(serializeBlogListCacheKey({}))
      expect(serializeBlogListCacheKey({ page: '999' })).toBe(serializeBlogListCacheKey({}))
      expect(serializeBlogListCacheKey({ page: '2', fbclid: 'x' })).toBe(
        serializeBlogListCacheKey({ page: '2' }),
      )

      const page2 = buildBlogPagination({ currentPage: 2, totalPages: 3 })
      expect(page2.prevHref).toBe('/blog/')
      expect(page2.nextHref).toBe('/blog/?page=3')
      expect(page2.pages).toEqual([
        { page: 1, href: '/blog/', active: false },
        { page: 2, href: '/blog/?page=2', active: true },
        { page: 3, href: '/blog/?page=3', active: false },
      ])
    })

    it('maps blog card, detail with videos facade, and SEO fallback metadata', () => {
      const postDoc = {
        id: 42,
        _status: 'published',
        title: 'Quy định pháp lý bay UAV mới nhất',
        slug: 'quy-dinh-phap-ly-bay-uav',
        excerpt: 'Tổng hợp thủ tục xin phép bay hợp pháp tại Việt Nam.',
        publishedAt: '2026-12-01T03:00:00.000Z',
        author: { id: 3, name: 'Nguyễn Văn Quân', roleTitle: 'Giảng viên trưởng' },
        cover: { url: '/api/media/file/uav-law.webp', alt: 'Ảnh minh họa pháp lý UAV' },
        body: {
          root: {
            type: 'root',
            children: [
              {
                type: 'paragraph',
                children: [{ type: 'text', text: 'Nội dung chi tiết bài viết.' }],
              },
            ],
          },
        },
        videos: [
          {
            provider: 'youtube',
            url: 'https://youtu.be/dQw4w9WgXcQ',
            videoId: 'dQw4w9WgXcQ',
            title: 'Video giải thích thủ tục bay',
            featured: true,
          },
        ],
      }

      const card = mapBlogCardProps(postDoc)
      expect(card).toMatchObject({
        id: '42',
        href: '/blog/quy-dinh-phap-ly-bay-uav/',
        authorName: 'Nguyễn Văn Quân',
        publishedLabel: '01/12/2026',
        hasVideo: true,
      })

      const detail = mapBlogDetailProps(postDoc)
      expect(detail.isDraft).toBe(false)
      expect(detail.videos).toHaveLength(1)
      expect(detail.videos[0]?.embedUrl).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ')
      expect(detail.author?.name).toBe('Nguyễn Văn Quân')

      const seo = buildBlogPostSeoMetadata({
        post: postDoc,
        siteUrl: 'https://bayacademy.com.vn',
      })
      expect(seo.title).toContain('Quy định pháp lý bay UAV mới nhất')
      expect(seo.description).toContain('Tổng hợp thủ tục')
      expect(seo.canonical).toBe('https://bayacademy.com.vn/blog/quy-dinh-phap-ly-bay-uav/')
      expect(seo.ogImageUrl).toBe('/api/media/file/uav-law.webp')
    })
  })

  describe('/p/{slug}/ and /service/{slug}/ props and SEO metadata', () => {
    it('maps static page detail and SEO fallback', () => {
      const pageDoc = {
        id: 7,
        _status: 'published',
        title: 'Bay thật mỗi buổi',
        slug: 'bay-that-moi-buoi',
        summary: 'Thực hành trực tiếp tại sân bay chuẩn an toàn.',
        body: {
          root: {
            type: 'root',
            children: [
              { type: 'paragraph', children: [{ type: 'text', text: 'Chi tiết cam kết.' }] },
            ],
          },
        },
      }

      const detail = mapStaticPageDetailProps(pageDoc)
      expect(detail.title).toBe('Bay thật mỗi buổi')
      expect(detail.isDraft).toBe(false)
      expect(detail.body).not.toBeNull()

      const seo = buildStaticPageSeoMetadata({
        page: pageDoc,
        siteUrl: 'https://bayacademy.com.vn',
      })
      expect(seo.canonical).toBe('https://bayacademy.com.vn/p/bay-that-moi-buoi/')
      expect(seo.title).toContain('Bay thật mỗi buổi')
    })

    it('maps service detail, CTA label by ctaType, and SEO fallback', () => {
      const serviceDoc = {
        id: 8,
        _status: 'draft',
        title: 'Dịch vụ xin giấy phép bay UAV',
        slug: 'xin-giay-phep-bay-uav',
        summary: 'Hỗ trợ trọn gói hồ sơ cấp phép bay toàn quốc.',
        priceNote: 'Từ 3.500.000 ₫ / hồ sơ',
        ctaType: 'form',
        terms: [{ id: 1, name: 'Pháp lý UAV', slug: 'phap-ly-uav', visible: true }],
      }

      const detail = mapServiceDetailProps({
        service: serviceDoc,
        contact: {
          zaloUrl: 'https://zalo.me/0900000000',
          hotline: '0900 000 000',
          hotlineHref: 'tel:0900000000',
        },
      })
      expect(detail.isDraft).toBe(true)
      expect(detail.priceNote).toBe('Từ 3.500.000 ₫ / hồ sơ')
      expect(detail.ctaType).toBe('form')
      expect(detail.ctaLabel).toBe('Gửi yêu cầu tư vấn')
      expect(detail.terms.map((t) => t.name)).toEqual(['Pháp lý UAV'])

      const seo = buildServiceSeoMetadata({
        service: serviceDoc,
        siteUrl: 'https://bayacademy.com.vn',
      })
      expect(seo.canonical).toBe('https://bayacademy.com.vn/service/xin-giay-phep-bay-uav/')
      expect(seo.description).toContain('Hỗ trợ trọn gói')
    })
  })

  describe('Extended preview routing and revalidation targets', () => {
    it('supports courses, posts, pages, and services in preview helpers', () => {
      expect(isPreviewableCollection('courses')).toBe(true)
      expect(isPreviewableCollection('posts')).toBe(true)
      expect(isPreviewableCollection('pages')).toBe(true)
      expect(isPreviewableCollection('services')).toBe(true)
      expect(isPreviewableCollection('users')).toBe(false)

      expect(buildPreviewDestinationPath('courses', 'fpv-cinematic')).toBe(
        '/courses/fpv-cinematic/',
      )
      expect(buildPreviewDestinationPath('posts', 'luat-bay-uav')).toBe('/blog/luat-bay-uav/')
      expect(buildPreviewDestinationPath('pages', 'gioi-thieu')).toBe('/p/gioi-thieu/')
      expect(buildPreviewDestinationPath('services', 'giay-phep-bay')).toBe(
        '/service/giay-phep-bay/',
      )

      expect(buildAdminPreviewUrl('posts', { slug: 'luat-bay-uav' })).toBe(
        '/api/preview?collection=posts&slug=luat-bay-uav',
      )
      expect(buildAdminPreviewUrl('pages', { slug: '' })).toBe('')
    })

    it('revalidates /courses/[slug] on student-stories and covers /courses, /blog, /p, /service routes', () => {
      const storyTargets = getRevalidationTargets('student-stories')
      expect(storyTargets.paths).toContainEqual({ path: '/courses/[slug]', type: 'page' })

      const courseTargets = getRevalidationTargets('courses', { slug: 'flycam-cinematic' })
      expect(courseTargets.paths).toContainEqual({ path: '/courses' })

      const postTargets = getRevalidationTargets('posts', { slug: 'luat-bay' })
      expect(postTargets.paths).toContainEqual({ path: '/blog' })
      expect(postTargets.paths).toContainEqual({ path: '/blog/[slug]', type: 'page' })
      expect(postTargets.paths).toContainEqual({ path: '/blog/luat-bay' })

      const pageTargets = getRevalidationTargets('pages', { slug: 'gioi-thieu' })
      expect(pageTargets.paths).toContainEqual({ path: '/p/[slug]', type: 'page' })
      expect(pageTargets.paths).toContainEqual({ path: '/p/gioi-thieu' })

      const serviceTargets = getRevalidationTargets('services', { slug: 'giay-phep-bay' })
      expect(serviceTargets.paths).toContainEqual({ path: '/service/[slug]', type: 'page' })
      expect(serviceTargets.paths).toContainEqual({ path: '/service/giay-phep-bay' })
    })
  })
})
