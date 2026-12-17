import { describe, expect, it } from 'vitest'

import {
  getTrailingSlashRedirectPath,
  isTrailingSlashExcludedPath,
  normalizePublicInternalHref,
} from '@/domain/redirects'
import { buildRobotsConfig, isProductionSiteEnv, resolveSiteEnv } from '@/lib/robots'
import { buildCanonicalUrl, buildContentCanonicalUrl } from '@/lib/seo'
import { buildSitemapEntries } from '@/lib/sitemap'

describe('E7-02 — Sitemap builder & Robots environment gating (AC-SEO-02, AC-SEO-03)', () => {
  describe('buildSitemapEntries', () => {
    const SITE_URL = 'https://bayacademy.com.vn'

    it('generates trailing-slash absolute URLs matching E7-01 canonical, excludes drafts/hidden/redirects/disabled features, and computes course lastModified = max(course, published class)', () => {
      const entries = buildSitemapEntries({
        siteUrl: SITE_URL,
        siteUpdatedAt: '2026-12-01T00:00:00.000Z',
        courses: [
          {
            id: 1,
            slug: 'fpv-co-ban',
            _status: 'published',
            updatedAt: '2026-12-02T10:00:00.000Z',
          },
          {
            id: 2,
            slug: 'uav-hang-a',
            _status: 'published',
            updatedAt: '2026-12-05T10:00:00.000Z',
          },
          {
            id: 3,
            slug: 'khoa-nhap',
            _status: 'draft',
            updatedAt: '2026-12-09T10:00:00.000Z',
          },
          {
            id: 4,
            slug: 'khoa-an',
            _status: 'published',
            visible: false,
            updatedAt: '2026-12-09T10:00:00.000Z',
          },
          {
            id: 5,
            slug: 'slug-cu-redirect',
            _status: 'published',
            updatedAt: '2026-12-08T10:00:00.000Z',
          },
        ],
        classes: [
          // Newer published class for course 1 -> must bump course 1 lastModified
          {
            course: 1,
            _status: 'published',
            publishStatus: 'published',
            updatedAt: '2026-12-08T15:30:00.000Z',
          },
          // Even newer DRAFT class for course 1 -> MUST NOT bump course 1 lastModified
          {
            course: 1,
            _status: 'draft',
            publishStatus: 'draft',
            updatedAt: '2026-12-10T00:00:00.000Z',
          },
          // Newer CANCELLED & HIDDEN classes for course 2 -> MUST NOT bump course 2 lastModified
          {
            course: 2,
            _status: 'published',
            publishStatus: 'cancelled',
            updatedAt: '2026-12-10T00:00:00.000Z',
          },
          {
            course: 2,
            _status: 'published',
            publishStatus: 'hidden',
            updatedAt: '2026-12-10T00:00:00.000Z',
          },
        ],
        projects: [
          {
            slug: 'quay-flycam-su-kien',
            _status: 'published',
            updatedAt: '2026-12-04T08:00:00.000Z',
          },
          { slug: 'du-an-nhap', _status: 'draft', updatedAt: '2026-12-09T08:00:00.000Z' },
        ],
        posts: [
          {
            slug: 'luat-bay-uav-2026',
            _status: 'published',
            updatedAt: '2026-12-06T09:00:00.000Z',
          },
          { slug: 'bai-viet-nhap', _status: 'draft', updatedAt: '2026-12-09T09:00:00.000Z' },
        ],
        services: [
          {
            slug: 'xin-giay-phep-bay',
            _status: 'published',
            updatedAt: '2026-12-03T07:00:00.000Z',
          },
          { slug: 'dich-vu-nhap', _status: 'draft', updatedAt: '2026-12-09T07:00:00.000Z' },
        ],
        pages: [
          { slug: 'gioi-thieu', _status: 'published', updatedAt: '2026-12-02T06:00:00.000Z' },
          { slug: 'bay-store-info', _status: 'published', updatedAt: '2026-12-07T06:00:00.000Z' },
          { slug: 'trang-nhap', _status: 'draft', updatedAt: '2026-12-09T06:00:00.000Z' },
        ],
        redirectedPaths: ['/courses/slug-cu-redirect/'],
        disabledPaths: ['/p/bay-store-info/'],
        features: { store: false, accounts: false, onlinePayment: false },
      })

      const urls = entries.map((e) => e.url)

      // Unified trailing-slash format matching E7-01 canonical
      expect(urls).toEqual([
        buildCanonicalUrl('/', SITE_URL),
        buildCanonicalUrl('/courses/', SITE_URL),
        buildContentCanonicalUrl('courses', 'fpv-co-ban', SITE_URL),
        buildContentCanonicalUrl('courses', 'uav-hang-a', SITE_URL),
        buildCanonicalUrl('/projects/', SITE_URL),
        buildContentCanonicalUrl('projects', 'quay-flycam-su-kien', SITE_URL),
        buildCanonicalUrl('/blog/', SITE_URL),
        buildContentCanonicalUrl('posts', 'luat-bay-uav-2026', SITE_URL),
        buildCanonicalUrl('/community/', SITE_URL),
        buildCanonicalUrl('/about/', SITE_URL),
        buildCanonicalUrl('/contact/', SITE_URL),
        buildContentCanonicalUrl('services', 'xin-giay-phep-bay', SITE_URL),
        buildContentCanonicalUrl('pages', 'gioi-thieu', SITE_URL),
      ])

      // Every URL ends with "/" and has zero query strings or internal routes
      for (const u of urls) {
        expect(u.endsWith('/')).toBe(true)
        expect(u).not.toContain('?')
        expect(u).not.toContain('/admin')
        expect(u).not.toContain('/api')
        expect(u).not.toContain('/preview')
      }

      // Course 1 lastModified = published class updatedAt (2026-12-08T15:30:00Z), NOT draft class (Dec 10)
      const course1 = entries.find((e) => e.url.endsWith('/courses/fpv-co-ban/'))
      expect(new Date(course1!.lastModified as Date).toISOString()).toBe('2026-12-08T15:30:00.000Z')

      // Course 2 lastModified = course updatedAt (2026-12-05T10:00:00Z), NOT cancelled/hidden classes
      const course2 = entries.find((e) => e.url.endsWith('/courses/uav-hang-a/'))
      expect(new Date(course2!.lastModified as Date).toISOString()).toBe('2026-12-05T10:00:00.000Z')

      // Homepage & /courses/ lastModified propagate latest published updatedAt
      const home = entries.find((e) => e.url === `${SITE_URL}/`)
      expect(new Date(home!.lastModified as Date).toISOString()).toBe('2026-12-08T15:30:00.000Z')
    })

    it('deduplicates repeated slugs and strips invalid slugs safely', () => {
      const entries = buildSitemapEntries({
        siteUrl: SITE_URL,
        courses: [
          { id: 1, slug: 'fpv-pro', _status: 'published', updatedAt: '2026-12-01T00:00:00.000Z' },
          { id: 2, slug: 'fpv-pro', _status: 'published', updatedAt: '2026-12-02T00:00:00.000Z' },
          {
            id: 3,
            slug: 'bad slug?x=1',
            _status: 'published',
            updatedAt: '2026-12-03T00:00:00.000Z',
          },
          { id: 4, slug: '', _status: 'published', updatedAt: '2026-12-03T00:00:00.000Z' },
        ],
        classes: [],
        projects: [],
        posts: [],
        services: [],
        pages: [],
      })

      const courseEntries = entries.filter((e) => e.url.includes('/courses/fpv-pro/'))
      expect(courseEntries).toHaveLength(1)
      expect(entries.some((e) => e.url.includes('bad'))).toBe(false)
    })
  })

  describe('buildRobotsConfig & SITE_ENV gating', () => {
    it('allows crawl, disallows /admin, /api, /preview, and declares Sitemap ONLY when SITE_ENV=production', () => {
      const robots = buildRobotsConfig({
        env: {
          SITE_ENV: 'production',
          NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn',
        },
      })

      expect(isProductionSiteEnv({ SITE_ENV: 'production' })).toBe(true)
      expect(isProductionSiteEnv({ SITE_ENV: '  PRODUCTION  ' })).toBe(true)
      expect(robots).toEqual({
        rules: [
          {
            userAgent: '*',
            allow: '/',
            disallow: ['/admin', '/api', '/preview'],
          },
        ],
        sitemap: 'https://bayacademy.com.vn/sitemap.xml',
      })
    })

    it('disallows everything (Disallow: /) on staging, preview, local, development, or unset SITE_ENV', () => {
      for (const env of [
        { SITE_ENV: 'staging' },
        { SITE_ENV: 'preview' },
        { SITE_ENV: 'local' },
        { SITE_ENV: 'development' },
        { NEXT_PUBLIC_SITE_ENV: 'staging' },
        {},
      ]) {
        expect(isProductionSiteEnv(env)).toBe(false)
        expect(buildRobotsConfig({ env, siteUrl: 'https://staging.bayacademy.com.vn' })).toEqual({
          rules: [
            {
              userAgent: '*',
              disallow: '/',
            },
          ],
        })
      }
    })

    it('uses NEXT_PUBLIC_SITE_ENV as fallback and prioritizes SITE_ENV over NEXT_PUBLIC_SITE_ENV', () => {
      expect(resolveSiteEnv({ NEXT_PUBLIC_SITE_ENV: 'production' })).toBe('production')
      expect(resolveSiteEnv({ SITE_ENV: 'staging', NEXT_PUBLIC_SITE_ENV: 'production' })).toBe(
        'staging',
      )
      expect(isProductionSiteEnv({ SITE_ENV: 'staging', NEXT_PUBLIC_SITE_ENV: 'production' })).toBe(
        false,
      )
    })
  })

  describe('Trailing-slash canonicalization helpers (public pages only)', () => {
    it('excludes /, /admin, /api, /_next, /preview, /.well-known, and file paths with extensions', () => {
      for (const excluded of [
        '/',
        '/admin',
        '/admin/',
        '/admin/login',
        '/admin/collections/classes',
        '/api',
        '/api/health',
        '/api/users/login',
        '/api/media/file/banner.jpg',
        '/_next/static/chunks/main.js',
        '/_next/image',
        '/preview',
        '/preview/courses/fpv',
        '/.well-known/security.txt',
        '/sitemap.xml',
        '/robots.txt',
        '/favicon.ico',
        '/og-default.png',
      ]) {
        expect(isTrailingSlashExcludedPath(excluded), `Expected excluded: ${excluded}`).toBe(true)
        expect(
          getTrailingSlashRedirectPath(excluded),
          `Expected null redirect: ${excluded}`,
        ).toBeNull()
      }
    })

    it('returns canonical trailing-slash path ONLY for public non-slash paths and rejects unsafe inputs', () => {
      expect(getTrailingSlashRedirectPath('/courses')).toBe('/courses/')
      expect(getTrailingSlashRedirectPath('/courses/fpv-ready-to-fly')).toBe(
        '/courses/fpv-ready-to-fly/',
      )
      expect(getTrailingSlashRedirectPath('/projects')).toBe('/projects/')
      expect(getTrailingSlashRedirectPath('/projects/quay-su-kien')).toBe('/projects/quay-su-kien/')
      expect(getTrailingSlashRedirectPath('/blog/luat-bay')).toBe('/blog/luat-bay/')
      expect(getTrailingSlashRedirectPath('/service/giay-phep-bay')).toBe('/service/giay-phep-bay/')
      expect(getTrailingSlashRedirectPath('/p/gioi-thieu')).toBe('/p/gioi-thieu/')
      // Must NOT falsely exclude paths that merely start with "admin-" or "api-"
      expect(getTrailingSlashRedirectPath('/admin-guide')).toBe('/admin-guide/')

      // Already canonical
      expect(getTrailingSlashRedirectPath('/courses/')).toBeNull()
      expect(getTrailingSlashRedirectPath('/courses/fpv-ready-to-fly/')).toBeNull()

      // Unsafe / protocol-relative / backslash paths
      expect(getTrailingSlashRedirectPath('//evil.com')).toBeNull()
      expect(getTrailingSlashRedirectPath('/\\evil.com')).toBeNull()
      expect(getTrailingSlashRedirectPath('courses/fpv')).toBeNull()
    })

    it('normalizes internal public hrefs while preserving query, hash, external URLs, and excluded paths', () => {
      expect(normalizePublicInternalHref('/courses')).toBe('/courses/')
      expect(normalizePublicInternalHref('/courses/')).toBe('/courses/')
      expect(normalizePublicInternalHref('/courses?dia-diem=ha-noi')).toBe(
        '/courses/?dia-diem=ha-noi',
      )
      expect(normalizePublicInternalHref('/courses/fpv?utm_source=menu#lich-khai-giang')).toBe(
        '/courses/fpv/?utm_source=menu#lich-khai-giang',
      )
      expect(normalizePublicInternalHref('/p/gioi-thieu#lien-he')).toBe('/p/gioi-thieu/#lien-he')
      expect(normalizePublicInternalHref('/')).toBe('/')
      expect(normalizePublicInternalHref('/#dang-ky-som')).toBe('/#dang-ky-som')

      // Excluded & external remain verbatim
      expect(normalizePublicInternalHref('/admin')).toBe('/admin')
      expect(normalizePublicInternalHref('/api/health')).toBe('/api/health')
      expect(normalizePublicInternalHref('/sitemap.xml')).toBe('/sitemap.xml')
      expect(normalizePublicInternalHref('https://bayacademy.com.vn/courses')).toBe(
        'https://bayacademy.com.vn/courses',
      )
    })
  })
})
