import { NextRequest } from 'next/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mockLookupRedirectInDb = vi.fn()
const mockLoadSitemapEntries = vi.fn()

vi.mock('@/lib/redirects-db', () => ({
  lookupRedirectInDb: (...args: unknown[]) => mockLookupRedirectInDb(...args),
}))

vi.mock('@/lib/sitemap', () => ({
  loadSitemapEntries: (...args: unknown[]) => mockLoadSitemapEntries(...args),
}))

import sitemap from '@/app/sitemap'
import {
  isCacheablePublicIndexPath,
  isClientRscOrPrefetchRequest,
  PUBLIC_INDEX_CACHE_CONTROL,
  resolveProxyCacheControl,
  resolveProxyPublicCacheControl,
  RSC_NO_STORE_CACHE_CONTROL,
} from '@/lib/public-cache-headers'
import { buildPublicPageMetadata, type SiteSeoSettings } from '@/lib/seo'
import {
  getRobotsTagHeaderValue,
  resolvePublicRobotsMetadata,
  STAGING_ROBOTS_TAG_HEADER,
} from '@/lib/site-env'
import { proxy } from '@/proxy'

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

describe('UX-05 — Staging noindex (meta, X-Robots-Tag, empty sitemap) & public Cache-Control', () => {
  const originalSiteEnv = process.env.SITE_ENV
  const originalPublicSiteEnv = process.env.NEXT_PUBLIC_SITE_ENV

  afterEach(() => {
    vi.clearAllMocks()
    if (originalSiteEnv === undefined) {
      delete process.env.SITE_ENV
    } else {
      process.env.SITE_ENV = originalSiteEnv
    }
    if (originalPublicSiteEnv === undefined) {
      delete process.env.NEXT_PUBLIC_SITE_ENV
    } else {
      process.env.NEXT_PUBLIC_SITE_ENV = originalPublicSiteEnv
    }
  })

  describe('Staging vs production robots metadata & X-Robots-Tag helpers', () => {
    it('returns noindex, nofollow for both meta and X-Robots-Tag whenever SITE_ENV !== production', () => {
      for (const env of [
        { SITE_ENV: 'staging' },
        { SITE_ENV: 'preview' },
        { SITE_ENV: 'local' },
        { SITE_ENV: 'development' },
        {},
      ]) {
        expect(getRobotsTagHeaderValue(env)).toBe(STAGING_ROBOTS_TAG_HEADER)
        expect(resolvePublicRobotsMetadata({ env })).toEqual({ index: false, follow: false })
        expect(resolvePublicRobotsMetadata({ noindex: true, nofollow: false, env })).toEqual({
          index: false,
          follow: false,
        })

        const meta = buildPublicPageMetadata({
          pageTitle: 'Trang chủ',
          pathname: '/',
          siteSeo: SAMPLE_SITE_SEO,
          siteUrl: 'https://staging.bayacademy.com.vn',
          env,
        })
        expect(meta.robots).toEqual({ index: false, follow: false })
      }
    })

    it('keeps production indexable by default and preserves filtered/draft noindex rules', () => {
      const prodEnv = { SITE_ENV: 'production' }
      expect(getRobotsTagHeaderValue(prodEnv)).toBeNull()
      expect(resolvePublicRobotsMetadata({ env: prodEnv })).toBeUndefined()
      expect(resolvePublicRobotsMetadata({ noindex: true, nofollow: false, env: prodEnv })).toEqual(
        {
          index: false,
          follow: true,
        },
      )
      expect(resolvePublicRobotsMetadata({ noindex: true, nofollow: true, env: prodEnv })).toEqual({
        index: false,
        follow: false,
      })

      const normalMeta = buildPublicPageMetadata({
        pageTitle: 'Khóa học',
        pathname: '/courses/',
        siteSeo: SAMPLE_SITE_SEO,
        siteUrl: 'https://bayacademy.com.vn',
        env: prodEnv,
      })
      expect(normalMeta.robots).toBeUndefined()
    })
  })

  describe('resolveProxyPublicCacheControl', () => {
    it('returns short-term CDN Cache-Control ONLY for clean anonymous GET/HEAD canonical index pages', () => {
      for (const path of ['/', '/courses/', '/projects/', '/blog/']) {
        expect(isCacheablePublicIndexPath(path)).toBe(true)

        const getReq = new NextRequest(`https://bayacademy.com.vn${path}`, { method: 'GET' })
        expect(resolveProxyPublicCacheControl(getReq)).toBe(PUBLIC_INDEX_CACHE_CONTROL)

        const headReq = new NextRequest(`https://bayacademy.com.vn${path}`, { method: 'HEAD' })
        expect(resolveProxyPublicCacheControl(headReq)).toBe(PUBLIC_INDEX_CACHE_CONTROL)
      }
    })

    it('returns null for query-filtered pages, detail [slug] routes, admin/api/preview, POST, RSC, and auth/draft cookies', () => {
      const nonCacheableRequests = [
        // Query-filtered listings stay dynamic (prevents CDN cache fragmentation)
        new NextRequest('https://bayacademy.com.vn/courses/?linh-vuc=fpv'),
        new NextRequest('https://bayacademy.com.vn/blog/?page=2'),
        new NextRequest('https://bayacademy.com.vn/projects/?loai-job=cinematic'),
        new NextRequest('https://bayacademy.com.vn/?utm_source=zalo'),
        // Detail [slug] pages are cached natively via Next.js ISR (not overridden in proxy)
        new NextRequest('https://bayacademy.com.vn/courses/fpv-co-ban/'),
        new NextRequest('https://bayacademy.com.vn/p/chinh-sach-bao-mat/'),
        // Sensitive / excluded routes
        new NextRequest('https://bayacademy.com.vn/admin/login'),
        new NextRequest('https://bayacademy.com.vn/api/health'),
        new NextRequest('https://bayacademy.com.vn/api/preview?collection=courses&slug=fpv'),
        new NextRequest('https://bayacademy.com.vn/preview/courses/fpv'),
        // Non-GET/HEAD methods
        new NextRequest('https://bayacademy.com.vn/', { method: 'POST' }),
        // Next.js RSC / Flight / Prefetch / Server Action requests
        new NextRequest('https://bayacademy.com.vn/courses/', { headers: { rsc: '1' } }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { 'next-router-prefetch': '1' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { 'next-router-state-tree': '%5B%22%22%5D' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { 'next-url': '/' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { 'sec-fetch-dest': 'empty' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { accept: 'text/x-component' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { 'next-action': 'action-id' },
        }),
        new NextRequest('https://bayacademy.com.vn/', {
          headers: { authorization: 'JWT token-123' },
        }),
        // Draft mode & admin auth cookies
        new NextRequest('https://bayacademy.com.vn/', {
          headers: { cookie: '__prerender_bypass=secret-bypass' },
        }),
        new NextRequest('https://bayacademy.com.vn/courses/', {
          headers: { cookie: 'payload-token=jwt-token' },
        }),
        new NextRequest('https://bayacademy.com.vn/blog/', {
          headers: { cookie: '__next_preview_data=preview' },
        }),
      ]

      for (const req of nonCacheableRequests) {
        expect(resolveProxyPublicCacheControl(req), `Expected null for ${req.url}`).toBeNull()
      }

      // RSC / client prefetch requests (even on [slug] routes where Next strips `rsc` before proxy)
      const rscPrefetchSlugReq = new NextRequest('https://bayacademy.com.vn/courses/fpv-co-ban/', {
        headers: { 'sec-fetch-dest': 'empty' },
      })
      expect(isClientRscOrPrefetchRequest(rscPrefetchSlugReq)).toBe(true)
      expect(resolveProxyCacheControl(rscPrefetchSlugReq)).toBe(RSC_NO_STORE_CACHE_CONTROL)

      // Real browser HTML document navigation stays eligible for native ISR / index CDN cache
      const htmlDocSlugReq = new NextRequest('https://bayacademy.com.vn/courses/fpv-co-ban/', {
        headers: { 'sec-fetch-dest': 'document', accept: 'text/html' },
      })
      expect(isClientRscOrPrefetchRequest(htmlDocSlugReq)).toBe(false)
      expect(resolveProxyCacheControl(htmlDocSlugReq)).toBeNull()
    })
  })

  describe('proxy() runtime headers for staging vs production', () => {
    it('adds X-Robots-Tag: noindex, nofollow on /, public pages, redirects, and /sitemap.xml when SITE_ENV=staging', async () => {
      process.env.SITE_ENV = 'staging'
      mockLookupRedirectInDb.mockResolvedValue(null)

      const homeRes = await proxy(new NextRequest('https://staging.bayacademy.com.vn/'))
      expect(homeRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
      expect(homeRes.headers.get('Cache-Control')).toBe(PUBLIC_INDEX_CACHE_CONTROL)

      const coursesRes = await proxy(new NextRequest('https://staging.bayacademy.com.vn/courses/'))
      expect(coursesRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
      expect(coursesRes.headers.get('Cache-Control')).toBe(PUBLIC_INDEX_CACHE_CONTROL)

      const filteredCoursesRes = await proxy(
        new NextRequest('https://staging.bayacademy.com.vn/courses/?linh-vuc=fpv'),
      )
      expect(filteredCoursesRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
      expect(filteredCoursesRes.headers.get('Cache-Control')).toBeNull()

      const sitemapRes = await proxy(
        new NextRequest('https://staging.bayacademy.com.vn/sitemap.xml'),
      )
      expect(sitemapRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')

      const slashRedirectRes = await proxy(
        new NextRequest('https://staging.bayacademy.com.vn/courses'),
      )
      expect(slashRedirectRes.status).toBe(308)
      expect(slashRedirectRes.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')

      // /admin and /api are untouched
      const adminRes = await proxy(new NextRequest('https://staging.bayacademy.com.vn/admin/login'))
      expect(adminRes.headers.get('X-Robots-Tag')).toBeNull()
      expect(adminRes.headers.get('Cache-Control')).toBeNull()
    })

    it('omits X-Robots-Tag in SITE_ENV=production while still setting Cache-Control on clean public index pages', async () => {
      process.env.SITE_ENV = 'production'
      mockLookupRedirectInDb.mockResolvedValue(null)

      const homeRes = await proxy(new NextRequest('https://bayacademy.com.vn/'))
      expect(homeRes.headers.get('X-Robots-Tag')).toBeNull()
      expect(homeRes.headers.get('Cache-Control')).toBe(PUBLIC_INDEX_CACHE_CONTROL)

      const courseDetailRes = await proxy(
        new NextRequest('https://bayacademy.com.vn/courses/fpv-co-ban/'),
      )
      expect(courseDetailRes.headers.get('X-Robots-Tag')).toBeNull()
      // Detail [slug] pages delegate Cache-Control to native Next.js ISR
      expect(courseDetailRes.headers.get('Cache-Control')).toBeNull()

      const sitemapRes = await proxy(new NextRequest('https://bayacademy.com.vn/sitemap.xml'))
      expect(sitemapRes.headers.get('X-Robots-Tag')).toBeNull()
    })
  })

  describe('sitemap.ts gating by SITE_ENV', () => {
    it('returns an empty sitemap when SITE_ENV !== production without loading entries', async () => {
      process.env.SITE_ENV = 'staging'
      const result = await sitemap()
      expect(result).toEqual([])
      expect(mockLoadSitemapEntries).not.toHaveBeenCalled()
    })

    it('returns full sitemap entries when SITE_ENV=production', async () => {
      process.env.SITE_ENV = 'production'
      const expected = [{ url: 'https://bayacademy.com.vn/', priority: 1 }]
      mockLoadSitemapEntries.mockResolvedValueOnce(expected)

      const result = await sitemap()
      expect(result).toEqual(expected)
      expect(mockLoadSitemapEntries).toHaveBeenCalledTimes(1)
    })
  })
})
