import type { Metadata } from 'next'

import { resolvePublicRobotsMetadata } from '@/lib/site-env'

export const DEFAULT_SITE_NAME = 'BAY Academy'
/** Backward-compatible alias for the fallback site name when `site-settings.siteName` is blank. */
export const SITE_TITLE_SUFFIX = DEFAULT_SITE_NAME
export const DEFAULT_PUBLIC_SITE_URL = 'https://bayacademy.com.vn'
export const DEFAULT_SITE_DESCRIPTION =
  'Học viện đào tạo bay UAV, Flycam, FPV và Dù lượn thực chiến tại Việt Nam.'
export const MAX_SEO_DESCRIPTION_LENGTH = 160
export const OG_IMAGE_WIDTH = 1200
export const OG_IMAGE_HEIGHT = 630

export interface SiteSeoImage {
  url: string
  alt: string
  width: number
  height: number
  mimeType?: string | null
}

export interface SiteSeoContactInfo {
  hotline: string | null
  email: string | null
  address: string | null
  sameAs: string[]
}

export interface SiteSeoSettings {
  siteName: string
  defaultDescription: string
  defaultOgImage: SiteSeoImage | null
  logo: SiteSeoImage | null
  logoOnDark?: SiteSeoImage | null
  favicon?: SiteSeoImage | null
  contact: SiteSeoContactInfo
}

export interface OgImageCandidate {
  url?: string | null
  alt?: string | null
  width?: number | null
  height?: number | null
}

export interface ResolvedOgImage {
  url: string
  alt: string
  width: number
  height: number
}

export interface SeoMetaInput {
  title?: string | null
  description?: string | null
  image?: unknown
}

export interface ResolvedSeoMeta {
  title?: string
  description?: string
  image?: number | string
}

export interface BuildPublicPageMetadataInput {
  pageTitle?: string | null
  metaTitle?: string | null
  metaDescription?: string | null
  summary?: string | null
  pathname: string
  /** Optional pre-built canonical URL override (e.g. listing pages preserving `?term=` while stripping `?page=1`). */
  canonicalUrl?: string | null
  siteSeo: SiteSeoSettings
  siteUrl?: string | null
  ogType?: 'website' | 'article'
  metaImage?: OgImageCandidate | null
  coverImage?: OgImageCandidate | null
  noindex?: boolean
  nofollow?: boolean
  env?: Record<string, string | undefined>
}

export function extractRelationId(value: unknown): number | string | undefined {
  if (typeof value === 'number' || typeof value === 'string') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'id' in value) {
    const id = (value as { id?: unknown }).id
    if (typeof id === 'number' || typeof id === 'string') {
      return id
    }
  }
  return undefined
}

export function resolveSiteName(siteName?: string | null): string {
  const cleaned = siteName?.trim() ?? ''
  return cleaned.length > 0 ? cleaned : DEFAULT_SITE_NAME
}

export function getPublicSiteUrl(explicitSiteUrl?: string | null): string {
  const raw = (explicitSiteUrl ?? process.env.NEXT_PUBLIC_SITE_URL ?? '').trim()
  if (!raw) {
    return DEFAULT_PUBLIC_SITE_URL
  }
  try {
    const parsed = new URL(raw)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return DEFAULT_PUBLIC_SITE_URL
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '')
    return cleanPath ? `${parsed.origin}${cleanPath}` : parsed.origin
  } catch {
    return DEFAULT_PUBLIC_SITE_URL
  }
}

export function toAbsoluteSiteUrl(
  pathOrUrl: string | null | undefined,
  siteUrl?: string | null,
): string | null {
  const trimmed = pathOrUrl?.trim() ?? ''
  if (!trimmed || trimmed.startsWith('//')) {
    return null
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null
      }
      return parsed.toString()
    } catch {
      return null
    }
  }

  const base = getPublicSiteUrl(siteUrl)
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${base}${normalizedPath}`
}

/**
 * Builds an absolute canonical URL anchored to `NEXT_PUBLIC_SITE_URL`,
 * strictly stripping query strings (`utm_*`, `fbclid`, filters, pagination) and hashes.
 */
export function buildCanonicalUrl(pathnameOrUrl: string, siteUrl?: string | null): string {
  const base = getPublicSiteUrl(siteUrl)
  const raw = pathnameOrUrl.trim() || '/'

  let pathname = '/'
  try {
    const parsed = new URL(raw, `${base}/`)
    pathname = parsed.pathname || '/'
  } catch {
    const withoutHash = raw.split('#')[0] ?? '/'
    const withoutQuery = withoutHash.split('?')[0] ?? '/'
    pathname = withoutQuery || '/'
  }

  const collapsed = pathname.replace(/\/{2,}/g, '/')
  const leading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`
  const normalizedPath = leading === '/' ? '/' : `${leading.replace(/\/+$/, '')}/`

  return `${base}${normalizedPath}`
}

export function buildDefaultSeoTitle(
  title: string | null | undefined,
  siteName?: string | null,
): string {
  const brand = resolveSiteName(siteName)
  const cleaned = title?.trim() ?? ''
  if (!cleaned) {
    return brand
  }
  if (cleaned.toLowerCase().endsWith(brand.toLowerCase())) {
    return cleaned
  }
  return `${cleaned} | ${brand}`
}

/**
 * Resolves the final public page `<title>` as `"<Page> | <SiteName>"` using dynamic `siteName`.
 * If an older CMS document stored an auto-generated fallback `"<pageTitle> | BAY Academy"` and
 * the admin later renamed `site-settings.siteName`, this automatically replaces the stale default suffix.
 */
export function resolveDynamicSeoTitle(params: {
  metaTitle?: string | null
  pageTitle?: string | null
  siteName?: string | null
}): string {
  const brand = resolveSiteName(params.siteName)
  const pageTitle = params.pageTitle?.trim() ?? ''
  const metaTitle = params.metaTitle?.trim() ?? ''

  if (metaTitle) {
    if (
      pageTitle &&
      brand.toLowerCase() !== DEFAULT_SITE_NAME.toLowerCase() &&
      metaTitle.toLowerCase() === `${pageTitle} | ${DEFAULT_SITE_NAME}`.toLowerCase()
    ) {
      return buildDefaultSeoTitle(pageTitle, brand)
    }
    if (
      !pageTitle &&
      brand.toLowerCase() !== DEFAULT_SITE_NAME.toLowerCase() &&
      metaTitle.toLowerCase() === DEFAULT_SITE_NAME.toLowerCase()
    ) {
      return brand
    }
    return buildDefaultSeoTitle(metaTitle, brand)
  }

  return buildDefaultSeoTitle(pageTitle, brand)
}

export function buildDefaultSeoDescription(summary: string | null | undefined): string {
  const cleaned = (summary ?? '').replace(/\s+/g, ' ').trim()
  if (!cleaned) {
    return ''
  }
  if (cleaned.length <= MAX_SEO_DESCRIPTION_LENGTH) {
    return cleaned
  }
  return `${cleaned.slice(0, MAX_SEO_DESCRIPTION_LENGTH - 1).trimEnd()}…`
}

export function resolveSeoDescription(params: {
  metaDescription?: string | null
  summary?: string | null
  fallbackDescription?: string | null
}): string {
  const fromMeta = buildDefaultSeoDescription(params.metaDescription)
  if (fromMeta) {
    return fromMeta
  }
  const fromSummary = buildDefaultSeoDescription(params.summary)
  if (fromSummary) {
    return fromSummary
  }
  const fromSiteDefault = buildDefaultSeoDescription(params.fallbackDescription)
  if (fromSiteDefault) {
    return fromSiteDefault
  }
  return buildDefaultSeoDescription(DEFAULT_SITE_DESCRIPTION)
}

export function resolveOgImage(params: {
  metaImage?: OgImageCandidate | null
  coverImage?: OgImageCandidate | null
  defaultOgImage?: OgImageCandidate | null
  fallbackAlt?: string | null
  siteUrl?: string | null
}): ResolvedOgImage | null {
  const candidates = [params.metaImage, params.coverImage, params.defaultOgImage]

  for (const candidate of candidates) {
    if (!candidate?.url) {
      continue
    }
    const absoluteUrl = toAbsoluteSiteUrl(candidate.url, params.siteUrl)
    if (!absoluteUrl) {
      continue
    }
    return {
      url: absoluteUrl,
      alt: candidate.alt?.trim() || params.fallbackAlt?.trim() || '',
      width: OG_IMAGE_WIDTH,
      height: OG_IMAGE_HEIGHT,
    }
  }

  return null
}

export function hasNonEmptyQueryParams(
  searchParams?: Record<string, string | string[] | undefined> | null,
): boolean {
  if (!searchParams) {
    return false
  }
  for (const rawValue of Object.values(searchParams)) {
    if (Array.isArray(rawValue)) {
      if (rawValue.some((entry) => typeof entry === 'string' && entry.trim().length > 0)) {
        return true
      }
    } else if (typeof rawValue === 'string' && rawValue.trim().length > 0) {
      return true
    }
  }
  return false
}

export function buildPublicPageMetadata(input: BuildPublicPageMetadataInput): Metadata {
  const siteName = resolveSiteName(input.siteSeo.siteName)
  const siteUrl = getPublicSiteUrl(input.siteUrl)
  const canonical = input.canonicalUrl?.trim() || buildCanonicalUrl(input.pathname, siteUrl)
  const title = resolveDynamicSeoTitle({
    metaTitle: input.metaTitle,
    pageTitle: input.pageTitle,
    siteName,
  })
  const description = resolveSeoDescription({
    metaDescription: input.metaDescription,
    summary: input.summary,
    fallbackDescription: input.siteSeo.defaultDescription,
  })
  const ogImage = resolveOgImage({
    metaImage: input.metaImage,
    coverImage: input.coverImage,
    defaultOgImage: input.siteSeo.defaultOgImage,
    fallbackAlt: input.pageTitle?.trim() || title,
    siteUrl,
  })

  const robots = resolvePublicRobotsMetadata({
    noindex: input.noindex,
    nofollow: input.nofollow,
    env: input.env,
  })

  return {
    title: {
      absolute: title,
    },
    description,
    alternates: {
      canonical,
    },
    ...(robots ? { robots } : {}),
    openGraph: {
      title,
      description,
      url: canonical,
      siteName,
      type: input.ogType ?? 'website',
      locale: 'vi_VN',
      ...(ogImage
        ? {
            images: [
              {
                url: ogImage.url,
                width: ogImage.width,
                height: ogImage.height,
                alt: ogImage.alt || title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: ogImage ? 'summary_large_image' : 'summary',
      title,
      description,
      ...(ogImage ? { images: [ogImage.url] } : {}),
    },
  }
}

export type SeoCollectionSlug =
  'courses' | 'posts' | 'services' | 'pages' | 'projects' | 'student-stories'

const COLLECTION_URL_PREFIX: Record<SeoCollectionSlug, string> = {
  courses: '/courses',
  posts: '/blog',
  services: '/service',
  pages: '/p',
  projects: '/projects',
  'student-stories': '/student-stories',
}

export function buildContentCanonicalUrl(
  collectionSlug: SeoCollectionSlug,
  slug: string,
  siteUrl?: string | null,
): string {
  const prefix = COLLECTION_URL_PREFIX[collectionSlug]
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, '')
  return buildCanonicalUrl(`${prefix}/${cleanSlug}/`, siteUrl)
}

export function buildCourseCanonicalUrl(slug: string, siteUrl?: string | null): string {
  return buildContentCanonicalUrl('courses', slug, siteUrl)
}

export function applySeoFallback(params: {
  title?: string | null
  summary?: string | null
  image?: unknown
  meta?: SeoMetaInput | null
  siteName?: string | null
}): ResolvedSeoMeta {
  const existingTitle = params.meta?.title?.trim() ?? ''
  const existingDescription = params.meta?.description?.trim() ?? ''
  const existingImage = extractRelationId(params.meta?.image)

  const resolvedTitle = existingTitle || buildDefaultSeoTitle(params.title, params.siteName)
  const resolvedDescription = existingDescription || buildDefaultSeoDescription(params.summary)
  const resolvedImage = existingImage ?? extractRelationId(params.image)

  const result: ResolvedSeoMeta = {}
  if (resolvedTitle) {
    result.title = resolvedTitle
  }
  if (resolvedDescription) {
    result.description = resolvedDescription
  }
  if (resolvedImage !== undefined) {
    result.image = resolvedImage
  }
  return result
}
