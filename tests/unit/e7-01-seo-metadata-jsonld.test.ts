import { describe, expect, it } from 'vitest'

import { CACHE_TAGS, getRevalidationTargets } from '@/lib/cache'
import {
  buildBreadcrumbJsonLd,
  buildCourseJsonLd,
  buildOrganizationJsonLd,
  serializeJsonLd,
} from '@/lib/jsonld'
import { formatRegistrationTelegramMessage } from '@/lib/notify/telegram'
import {
  buildCanonicalUrl,
  buildDefaultSeoTitle,
  buildPublicPageMetadata,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  hasNonEmptyQueryParams,
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  resolveDynamicSeoTitle,
  resolveOgImage,
  resolveSeoDescription,
  resolveSiteName,
  toAbsoluteSiteUrl,
} from '@/lib/seo'
import type { SiteSeoSettings } from '@/lib/site-seo'
import { parseVnDateTime } from '@/lib/time'

const SAMPLE_SITE_SEO: SiteSeoSettings = {
  siteName: 'Học Viện Bay SkyPro',
  defaultDescription: 'Trung tâm đào tạo bay UAV thực chiến hàng đầu.',
  defaultOgImage: {
    url: '/api/media/file/default-og.webp',
    alt: 'Ảnh mặc định SkyPro',
    width: 1200,
    height: 630,
  },
  logo: {
    url: '/api/media/file/logo-skypro.png',
    alt: 'Logo SkyPro',
    width: 400,
    height: 120,
  },
  contact: {
    hotline: '0909 123 456',
    email: 'hello@skypro.vn',
    address: '123 Nguyễn Trãi, Hà Nội',
    sameAs: ['https://facebook.com/skypro', 'https://youtube.com/@skypro'],
  },
}

describe('E7-01 — Dynamic SEO Metadata, Open Graph, Robots & JSON-LD (AC-SEO-01)', () => {
  describe('Site name, title, description, canonical, and query handling', () => {
    it('resolves dynamic siteName with fallback when site-settings value is empty', () => {
      expect(resolveSiteName('  Học Viện Drone VN  ')).toBe('Học Viện Drone VN')
      expect(resolveSiteName('')).toBe(DEFAULT_SITE_NAME)
      expect(resolveSiteName('   ')).toBe(DEFAULT_SITE_NAME)
      expect(resolveSiteName(null)).toBe(DEFAULT_SITE_NAME)
    })

    it('builds "<Page> | <SiteName>" title dynamically without duplicating siteName', () => {
      expect(buildDefaultSeoTitle('FPV Cơ Bản', 'SkyPro')).toBe('FPV Cơ Bản | SkyPro')
      expect(buildDefaultSeoTitle('FPV Cơ Bản | SkyPro', 'SkyPro')).toBe('FPV Cơ Bản | SkyPro')
      expect(buildDefaultSeoTitle('', 'SkyPro')).toBe('SkyPro')
    })

    it('updates auto-generated legacy default suffix when siteName changes in site-settings', () => {
      // Seeded doc whose meta.title was auto-filled with default fallback before renaming site
      expect(
        resolveDynamicSeoTitle({
          metaTitle: `FPV Cơ Bản | ${DEFAULT_SITE_NAME}`,
          pageTitle: 'FPV Cơ Bản',
          siteName: 'SkyPro Academy',
        }),
      ).toBe('FPV Cơ Bản | SkyPro Academy')

      // Custom SEO title without siteName suffix gets dynamic siteName appended
      expect(
        resolveDynamicSeoTitle({
          metaTitle: 'Học Bay FPV Từ Zero',
          pageTitle: 'FPV Cơ Bản',
          siteName: 'SkyPro Academy',
        }),
      ).toBe('Học Bay FPV Từ Zero | SkyPro Academy')

      // Custom SEO title already ending with current siteName is not duplicated
      expect(
        resolveDynamicSeoTitle({
          metaTitle: 'Học Bay FPV Từ Zero | SkyPro Academy',
          pageTitle: 'FPV Cơ Bản',
          siteName: 'SkyPro Academy',
        }),
      ).toBe('Học Bay FPV Từ Zero | SkyPro Academy')
    })

    it('resolves description in priority order: meta.description -> summary -> site default -> fallback', () => {
      expect(
        resolveSeoDescription({
          metaDescription: 'Mô tả SEO riêng',
          summary: 'Tóm tắt khóa học',
          fallbackDescription: 'Mô tả mặc định cài đặt',
        }),
      ).toBe('Mô tả SEO riêng')

      expect(
        resolveSeoDescription({
          metaDescription: '   ',
          summary: 'Tóm tắt khóa học',
          fallbackDescription: 'Mô tả mặc định cài đặt',
        }),
      ).toBe('Tóm tắt khóa học')

      expect(
        resolveSeoDescription({
          metaDescription: null,
          summary: '',
          fallbackDescription: 'Mô tả mặc định cài đặt',
        }),
      ).toBe('Mô tả mặc định cài đặt')

      expect(
        resolveSeoDescription({
          metaDescription: null,
          summary: null,
          fallbackDescription: '',
        }),
      ).toBe(DEFAULT_SITE_DESCRIPTION)
    })

    it('builds absolute canonical URLs anchored to NEXT_PUBLIC_SITE_URL and strips all query params & hashes', () => {
      expect(buildCanonicalUrl('/', 'https://skypro.vn/')).toBe('https://skypro.vn/')
      expect(
        buildCanonicalUrl(
          '/courses?linh-vuc=fpv&utm_source=facebook&fbclid=IwAR123#top',
          'https://skypro.vn',
        ),
      ).toBe('https://skypro.vn/courses/')
      expect(
        buildCanonicalUrl(
          'https://other-host.example/courses/fpv-co-ban?utm_medium=cpc&gclid=999',
          'https://skypro.vn/',
        ),
      ).toBe('https://skypro.vn/courses/fpv-co-ban/')
      expect(buildCanonicalUrl('/blog/?page=3&utm_campaign=summer', 'https://skypro.vn')).toBe(
        'https://skypro.vn/blog/',
      )
    })

    it('resolves absolute URLs safely and rejects unsafe protocols', () => {
      expect(toAbsoluteSiteUrl('/api/media/file/a.webp', 'https://skypro.vn/')).toBe(
        'https://skypro.vn/api/media/file/a.webp',
      )
      expect(toAbsoluteSiteUrl('https://cdn.skypro.vn/og.jpg', 'https://skypro.vn')).toBe(
        'https://cdn.skypro.vn/og.jpg',
      )
      expect(toAbsoluteSiteUrl('javascript:alert(1)', 'https://skypro.vn')).toBeNull()
      expect(toAbsoluteSiteUrl('data:text/html,<script>', 'https://skypro.vn')).toBeNull()
    })

    it('detects non-empty search/filter/pagination query parameters for noindex', () => {
      expect(hasNonEmptyQueryParams(undefined)).toBe(false)
      expect(hasNonEmptyQueryParams({})).toBe(false)
      expect(hasNonEmptyQueryParams({ q: '   ', page: '' })).toBe(false)
      expect(hasNonEmptyQueryParams({ 'linh-vuc': 'fpv' })).toBe(true)
      expect(hasNonEmptyQueryParams({ page: '2' })).toBe(true)
      expect(hasNonEmptyQueryParams({ q: ['flycam'] })).toBe(true)
    })
  })

  describe('Open Graph image priority, Twitter card, and robots metadata', () => {
    it('selects OG image in priority order: CMS meta.image -> cover -> site defaultOgImage with absolute URL and 1200x630', () => {
      const fromMeta = resolveOgImage({
        metaImage: { url: '/api/media/file/seo-meta.webp', alt: 'Ảnh SEO riêng' },
        coverImage: { url: '/api/media/file/cover.webp', alt: 'Ảnh bìa' },
        defaultOgImage: SAMPLE_SITE_SEO.defaultOgImage,
        fallbackAlt: 'Tiêu đề trang',
        siteUrl: 'https://skypro.vn',
      })
      expect(fromMeta).toEqual({
        url: 'https://skypro.vn/api/media/file/seo-meta.webp',
        alt: 'Ảnh SEO riêng',
        width: OG_IMAGE_WIDTH,
        height: OG_IMAGE_HEIGHT,
      })

      const fromCover = resolveOgImage({
        metaImage: null,
        coverImage: { url: '/api/media/file/cover.webp', alt: 'Ảnh bìa' },
        defaultOgImage: SAMPLE_SITE_SEO.defaultOgImage,
        fallbackAlt: 'Tiêu đề trang',
        siteUrl: 'https://skypro.vn',
      })
      expect(fromCover?.url).toBe('https://skypro.vn/api/media/file/cover.webp')
      expect(fromCover?.width).toBe(1200)
      expect(fromCover?.height).toBe(630)

      const fromDefault = resolveOgImage({
        metaImage: { url: 'javascript:alert(1)' },
        coverImage: null,
        defaultOgImage: SAMPLE_SITE_SEO.defaultOgImage,
        fallbackAlt: 'Tiêu đề trang',
        siteUrl: 'https://skypro.vn',
      })
      expect(fromDefault?.url).toBe('https://skypro.vn/api/media/file/default-og.webp')
      expect(fromDefault?.alt).toBe('Ảnh mặc định SkyPro')
    })

    it('builds complete Next.js Metadata with OG, Twitter card, dynamic siteName, and robots noindex flags', () => {
      const prodEnv = { SITE_ENV: 'production' }
      const normalMeta = buildPublicPageMetadata({
        pageTitle: 'Khóa FPV Cơ Bản',
        summary: 'Học bay FPV từ cơ bản đến thực chiến.',
        pathname: '/courses/fpv-co-ban/?utm_source=zalo&fbclid=abc',
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://skypro.vn',
        coverImage: { url: '/api/media/file/fpv-hero.webp', alt: 'FPV Hero' },
        env: prodEnv,
      })

      expect(normalMeta.title).toEqual({ absolute: 'Khóa FPV Cơ Bản | Học Viện Bay SkyPro' })
      expect(normalMeta.description).toBe('Học bay FPV từ cơ bản đến thực chiến.')
      expect(normalMeta.alternates?.canonical).toBe('https://skypro.vn/courses/fpv-co-ban/')
      expect(normalMeta.robots).toBeUndefined()
      expect(normalMeta.openGraph).toMatchObject({
        title: 'Khóa FPV Cơ Bản | Học Viện Bay SkyPro',
        description: 'Học bay FPV từ cơ bản đến thực chiến.',
        url: 'https://skypro.vn/courses/fpv-co-ban/',
        siteName: 'Học Viện Bay SkyPro',
        type: 'website',
        locale: 'vi_VN',
        images: [
          {
            url: 'https://skypro.vn/api/media/file/fpv-hero.webp',
            width: 1200,
            height: 630,
            alt: 'FPV Hero',
          },
        ],
      })
      expect(normalMeta.twitter).toMatchObject({
        card: 'summary_large_image',
        title: 'Khóa FPV Cơ Bản | Học Viện Bay SkyPro',
        description: 'Học bay FPV từ cơ bản đến thực chiến.',
        images: ['https://skypro.vn/api/media/file/fpv-hero.webp'],
      })

      // Draft preview -> noindex, nofollow
      const draftMeta = buildPublicPageMetadata({
        pageTitle: 'Khóa Nháp',
        pathname: '/courses/khoa-nhap/',
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://skypro.vn',
        noindex: true,
        nofollow: true,
        env: prodEnv,
      })
      expect(draftMeta.robots).toEqual({ index: false, follow: false })

      // Filtered list -> noindex, follow + query-free canonical
      const filteredMeta = buildPublicPageMetadata({
        pageTitle: 'Khóa học FPV',
        pathname: '/courses/?linh-vuc=fpv',
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://skypro.vn',
        noindex: true,
        nofollow: false,
        env: prodEnv,
      })
      expect(filteredMeta.alternates?.canonical).toBe('https://skypro.vn/courses/')
      expect(filteredMeta.robots).toEqual({ index: false, follow: true })
    })
  })

  describe('JSON-LD builders (Organization, Course/Event, BreadcrumbList) & XSS escaping', () => {
    it('escapes </script>, HTML tags, ampersands, and unicode line separators safely while preserving valid JSON', () => {
      const payload = {
        '@context': 'https://schema.org',
        '@type': 'Course',
        name: 'FPV </script><script>alert("xss")</script> & More',
        description: 'Dòng 1\u2028Dòng 2\u2029Hết',
      }

      const serialized = serializeJsonLd(payload)
      expect(serialized).not.toContain('</script>')
      expect(serialized).not.toContain('<script>')
      expect(serialized).not.toContain('<')
      expect(serialized).not.toContain('>')
      expect(serialized).not.toContain('&')
      expect(serialized).not.toContain('\u2028')
      expect(serialized).not.toContain('\u2029')

      const parsed = JSON.parse(serialized) as Record<string, unknown>
      expect(parsed).toEqual(payload)
    })

    it('builds EducationalOrganization JSON-LD dynamically from site-settings', () => {
      const org = buildOrganizationJsonLd({
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://skypro.vn',
      })

      expect(org['@context']).toBe('https://schema.org')
      expect(org['@type']).toBe('EducationalOrganization')
      expect(org.name).toBe('Học Viện Bay SkyPro')
      expect(org.url).toBe('https://skypro.vn/')
      expect(org.logo).toBe('https://skypro.vn/api/media/file/logo-skypro.png')
      expect(org.telephone).toBe('0909 123 456')
      expect(org.email).toBe('hello@skypro.vn')
      expect(org.address).toEqual({
        '@type': 'PostalAddress',
        streetAddress: '123 Nguyễn Trãi, Hà Nội',
        addressCountry: 'VN',
      })
      expect(org.sameAs).toEqual(['https://facebook.com/skypro', 'https://youtube.com/@skypro'])
    })

    it('AC-SEO-01: builds Course JSON-LD with upcoming published classes, maps InStock/SoldOut, excludes cancelled/hidden/draft/past classes, and strips PII/internal seat numbers', () => {
      const now = parseVnDateTime('2027-01-10', '10:00:00')

      const courseLd = buildCourseJsonLd({
        course: {
          title: 'FPV Cinematic Thực Chiến',
          slug: 'fpv-cinematic',
          summary: 'Đào tạo bay FPV quay phim thương mại từ cơ bản đến thực chiến.',
          learningMode: 'offline',
          imageUrl: '/api/media/file/fpv.webp',
        },
        classes: [
          {
            id: 1,
            name: 'FPV · K01 (Đang mở)',
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2027-02-15', '08:00:00').toISOString(),
            endDate: parseVnDateTime('2027-02-17', '17:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 4,
            priceVnd: 7_500_000,
            locationName: 'Sân bay Hòa Lạc',
            locationCity: 'Hà Nội',
            locationAddress: 'Thạch Thất, Hà Nội',
          },
          {
            id: 2,
            name: 'FPV · K02 (Đã đầy)',
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2027-03-01', '08:00:00').toISOString(),
            endDate: parseVnDateTime('2027-03-03', '17:00:00').toISOString(),
            capacity: 8,
            seatsTaken: 8,
            priceVnd: 8_200_000,
            locationName: 'Cơ sở Thủ Đức',
            locationCity: 'TP.HCM',
          },
          {
            id: 3,
            name: 'FPV · K03 (Đã hủy — phải bị loại)',
            _status: 'published',
            publishStatus: 'cancelled',
            startDate: parseVnDateTime('2027-02-20', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 0,
            priceVnd: 7_000_000,
          },
          {
            id: 4,
            name: 'FPV · K04 (Bị ẩn — phải bị loại)',
            _status: 'published',
            publishStatus: 'hidden',
            startDate: parseVnDateTime('2027-02-25', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 0,
            priceVnd: 7_000_000,
          },
          {
            id: 5,
            name: 'FPV · K05 (Bản nháp — phải bị loại)',
            _status: 'draft',
            publishStatus: 'draft',
            startDate: parseVnDateTime('2027-04-01', '08:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 0,
            priceVnd: 7_000_000,
          },
          {
            id: 6,
            name: 'FPV · K00 (Đã kết thúc — phải bị loại)',
            _status: 'published',
            publishStatus: 'published',
            startDate: parseVnDateTime('2026-12-01', '08:00:00').toISOString(),
            endDate: parseVnDateTime('2026-12-03', '17:00:00').toISOString(),
            capacity: 10,
            seatsTaken: 2,
            priceVnd: 7_000_000,
          },
        ],
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://skypro.vn',
        now,
      })

      expect(courseLd['@context']).toBe('https://schema.org')
      expect(courseLd['@type']).toBe('Course')
      expect(courseLd.name).toBe('FPV Cinematic Thực Chiến')
      expect(courseLd.description).toBe(
        'Đào tạo bay FPV quay phim thương mại từ cơ bản đến thực chiến.',
      )
      expect(courseLd.url).toBe('https://skypro.vn/courses/fpv-cinematic/')
      expect(courseLd.image).toBe('https://skypro.vn/api/media/file/fpv.webp')
      expect(courseLd.provider).toEqual({
        '@type': 'EducationalOrganization',
        name: 'Học Viện Bay SkyPro',
        url: 'https://skypro.vn/',
      })

      const instances = courseLd.hasCourseInstance as Array<Record<string, unknown>>
      expect(instances).toHaveLength(2)

      expect(instances[0]).toMatchObject({
        '@type': 'CourseInstance',
        name: 'FPV · K01 (Đang mở)',
        courseMode: 'onsite',
        startDate: '2027-02-15',
        endDate: '2027-02-17',
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
          '@type': 'Place',
          name: 'Sân bay Hòa Lạc',
          address: {
            '@type': 'PostalAddress',
            streetAddress: 'Thạch Thất, Hà Nội',
            addressLocality: 'Hà Nội',
            addressCountry: 'VN',
          },
        },
        offers: {
          '@type': 'Offer',
          price: 7_500_000,
          priceCurrency: 'VND',
          availability: 'https://schema.org/InStock',
          url: 'https://skypro.vn/courses/fpv-cinematic/',
        },
      })

      expect(instances[1]).toMatchObject({
        '@type': 'CourseInstance',
        name: 'FPV · K02 (Đã đầy)',
        startDate: '2027-03-01',
        endDate: '2027-03-03',
        offers: {
          '@type': 'Offer',
          price: 8_200_000,
          priceCurrency: 'VND',
          availability: 'https://schema.org/SoldOut',
        },
      })

      // Ensure no internal seat counts or notes leak into JSON-LD
      const serialized = JSON.stringify(courseLd)
      expect(serialized).not.toContain('seatsTaken')
      expect(serialized).not.toContain('seatsLeft')
      expect(serialized).not.toContain('capacity')
      expect(serialized).not.toContain('Đã hủy')
      expect(serialized).not.toContain('Bị ẩn')
      expect(serialized).not.toContain('Bản nháp')
      expect(serialized).not.toContain('Đã kết thúc')
    })

    it('builds BreadcrumbList JSON-LD with absolute query-free URLs', () => {
      const breadcrumb = buildBreadcrumbJsonLd(
        [
          { name: 'Trang chủ', path: '/' },
          { name: 'Khóa học', path: '/courses/' },
          { name: 'FPV Cơ Bản', path: '/courses/fpv-co-ban/' },
        ],
        'https://skypro.vn',
      )

      expect(breadcrumb).toEqual({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Trang chủ',
            item: 'https://skypro.vn/',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Khóa học',
            item: 'https://skypro.vn/courses/',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'FPV Cơ Bản',
            item: 'https://skypro.vn/courses/fpv-co-ban/',
          },
        ],
      })
    })
  })

  describe('Telegram dynamic siteName & site-settings cache invalidation', () => {
    it('formats Telegram alert using dynamic siteName from site-settings without hardcoding BAY Academy', () => {
      const msg = formatRegistrationTelegramMessage(
        {
          event: 'public_new',
          registrationId: 50,
          code: 'BAY-2701-ABCD',
          type: 'class',
          courseTitle: 'FPV Cơ Bản',
          className: 'FPV · K01',
          source: 'web',
          siteName: 'Học Viện <SkyPro> & Drone',
        },
        'https://skypro.vn',
      )

      expect(msg).toContain('[Học Viện &lt;SkyPro&gt; &amp; Drone]')
      expect(msg).not.toContain('BAY Academy')
      expect(msg).toContain('Phiếu đăng ký mới')
    })

    it('invalidates all public SEO cache tags when site-settings or media change', () => {
      const settingsTargets = getRevalidationTargets('site-settings')
      expect(settingsTargets.tags).toEqual(
        expect.arrayContaining([
          CACHE_TAGS.home,
          CACHE_TAGS.layout,
          CACHE_TAGS.courses,
          CACHE_TAGS.projects,
          CACHE_TAGS.posts,
          CACHE_TAGS.services,
          CACHE_TAGS.pages,
        ]),
      )
      expect(settingsTargets.paths).toContainEqual({ path: '/', type: 'layout' })

      const mediaTargets = getRevalidationTargets('media')
      expect(mediaTargets.tags).toContain(CACHE_TAGS.layout)
    })
  })
})
