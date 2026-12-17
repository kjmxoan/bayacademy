import type { MetadataRoute } from 'next'
import { unstable_cache } from 'next/cache'
import { getPayload, type Payload, type Where } from 'payload'

import { isUrlCollectionSlug } from '@/domain/redirects'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  buildCanonicalUrl,
  buildContentCanonicalUrl,
  extractRelationId,
  getPublicSiteUrl,
  type SeoCollectionSlug,
} from '@/lib/seo'
import { isValidSlug } from '@/lib/slug'
import config from '@/payload.config'

export const SITEMAP_REVALIDATE_SECONDS = HOME_REVALIDATE_SECONDS
export const SITEMAP_PAGE_SIZE = 500
/**
 * Note for future scaling: when total sitemap URLs exceed 5,000 (Google protocol cap is 50,000),
 * split `src/app/sitemap.ts` with Next.js `generateSitemaps()` into sharded sitemaps.
 * Current academy catalog is well under 500 URLs, so a single cached sitemap is optimal.
 */
export const SITEMAP_SPLIT_RECOMMENDED_THRESHOLD = 5_000

const MAX_INTERNAL_PAGES = 20

const INTERNAL_DISALLOWED_PREFIXES = [
  '/admin/',
  '/api/',
  '/preview/',
  '/_next/',
  '/404/',
  '/search/',
  '/content/',
  '/website-info/',
  '/terms-of-use/',
  '/privacy-policy/',
  '/payment-policy/',
] as const

const FEATURE_GATED_PREFIXES: ReadonlyArray<{
  flag: keyof SitemapFeatureFlags
  prefixes: readonly string[]
}> = [
  { flag: 'store', prefixes: ['/store/'] },
  { flag: 'accounts', prefixes: ['/account/', '/accounts/'] },
  { flag: 'onlinePayment', prefixes: ['/checkout/', '/payment/', '/payments/'] },
]

export interface SitemapDocRecord {
  slug?: string | null
  updatedAt?: string | Date | null
  _status?: 'draft' | 'published' | null
  publishStatus?: 'draft' | 'published' | 'hidden' | 'cancelled' | null
  visible?: boolean | null
}

export interface SitemapCourseRecord extends SitemapDocRecord {
  id: number | string
}

export interface SitemapStudentStoryRecord extends SitemapDocRecord {
  consentConfirmed?: boolean | null
}

export interface SitemapClassRecord {
  course?: number | string | { id?: number | string | null } | null
  updatedAt?: string | Date | null
  _status?: 'draft' | 'published' | null
  publishStatus?: 'draft' | 'published' | 'hidden' | 'cancelled' | null
}

export interface SitemapFeatureFlags {
  store?: boolean | null
  accounts?: boolean | null
  onlinePayment?: boolean | null
}

export interface BuildSitemapEntriesInput {
  siteUrl?: string | null
  siteUpdatedAt?: string | Date | null
  courses: readonly SitemapCourseRecord[]
  classes: readonly SitemapClassRecord[]
  projects: readonly SitemapDocRecord[]
  posts: readonly SitemapDocRecord[]
  /** Published & consent-confirmed student stories included at `/student-stories/<slug>/` (UI-05). */
  studentStories?: readonly SitemapStudentStoryRecord[]
  services: readonly SitemapDocRecord[]
  pages: readonly SitemapDocRecord[]
  /** Active redirect `from` paths (e.g. `/courses/old-slug/`) that must not appear in sitemap.xml. */
  redirectedPaths?: ReadonlySet<string> | readonly string[]
  /** Paths explicitly gated behind disabled feature flags (e.g. Navigation items with disabled `featureFlag`). */
  disabledPaths?: ReadonlySet<string> | readonly string[]
  /** Feature flags from SiteSettings.features. */
  features?: SitemapFeatureFlags | null
}

function normalizePathname(pathOrUrl: string): string | null {
  const trimmed = pathOrUrl.trim()
  if (!trimmed) {
    return null
  }
  let pathname = trimmed
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      pathname = new URL(trimmed).pathname
    } else {
      pathname = new URL(trimmed, 'https://placeholder.local/').pathname
    }
  } catch {
    pathname = trimmed.split('#')[0]?.split('?')[0] ?? ''
  }
  if (!pathname) {
    return null
  }
  const collapsed = pathname.replace(/\/{2,}/g, '/')
  const leading = collapsed.startsWith('/') ? collapsed : `/${collapsed}`
  return leading === '/' ? '/' : `${leading.replace(/\/+$/, '')}/`
}

function toValidDate(raw: string | Date | null | undefined): Date | null {
  if (raw === null || raw === undefined) {
    return null
  }
  const d = raw instanceof Date ? raw : new Date(raw)
  return Number.isFinite(d.getTime()) ? d : null
}

function maxDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b
  if (!b) return a
  return a.getTime() >= b.getTime() ? a : b
}

function isPublishableDoc(doc: SitemapDocRecord): doc is SitemapDocRecord & { slug: string } {
  if (doc._status !== 'published') {
    return false
  }
  if (
    doc.publishStatus === 'draft' ||
    doc.publishStatus === 'hidden' ||
    doc.publishStatus === 'cancelled'
  ) {
    return false
  }
  if (doc.visible === false) {
    return false
  }
  const slug = typeof doc.slug === 'string' ? doc.slug.trim() : ''
  return slug.length > 0 && isValidSlug(slug)
}

function isPublishedClass(cls: SitemapClassRecord): boolean {
  if (cls._status !== 'published') {
    return false
  }
  if (
    cls.publishStatus === 'draft' ||
    cls.publishStatus === 'hidden' ||
    cls.publishStatus === 'cancelled'
  ) {
    return false
  }
  return true
}

function buildExcludedPathSet(
  redirectedPaths?: ReadonlySet<string> | readonly string[],
  disabledPaths?: ReadonlySet<string> | readonly string[],
): Set<string> {
  const excluded = new Set<string>()
  if (redirectedPaths) {
    for (const p of redirectedPaths) {
      const norm = normalizePathname(p)
      if (norm) excluded.add(norm)
    }
  }
  if (disabledPaths) {
    for (const p of disabledPaths) {
      const norm = normalizePathname(p)
      if (norm) excluded.add(norm)
    }
  }
  return excluded
}

function isPathExcluded(
  pathname: string,
  excludedSet: ReadonlySet<string>,
  features?: SitemapFeatureFlags | null,
): boolean {
  if (excludedSet.has(pathname)) {
    return true
  }

  for (const prefix of INTERNAL_DISALLOWED_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(prefix)) {
      return true
    }
  }

  for (const rule of FEATURE_GATED_PREFIXES) {
    const enabled = features?.[rule.flag] === true
    if (!enabled) {
      for (const prefix of rule.prefixes) {
        if (pathname === prefix || pathname.startsWith(prefix)) {
          return true
        }
      }
    }
  }

  return false
}

/**
 * Pure E7-02 sitemap entry generator (AC-SEO-02):
 * - Emits absolute trailing-slash URLs anchored to `NEXT_PUBLIC_SITE_URL` matching E7-01 canonical.
 * - Includes `/`, `/courses/`, published courses (with `lastModified = max(course.updatedAt, published class.updatedAt)`),
 *   `/projects/`, published projects, `/blog/`, published posts, published services, and published static pages `/p/.../`.
 * - Strictly excludes drafts, hidden/cancelled records, internal routes, query URLs, active redirect sources,
 *   and paths gated behind disabled feature flags.
 */
export function buildSitemapEntries(input: BuildSitemapEntriesInput): MetadataRoute.Sitemap {
  const siteUrl = getPublicSiteUrl(input.siteUrl)
  const excludedPaths = buildExcludedPathSet(input.redirectedPaths, input.disabledPaths)

  // Map latest published class updatedAt per course ID
  const latestClassUpdatedByCourse = new Map<string, Date>()
  for (const cls of input.classes) {
    if (!isPublishedClass(cls)) {
      continue
    }
    const courseId = extractRelationId(cls.course)
    if (courseId === undefined) {
      continue
    }
    const updatedAt = toValidDate(cls.updatedAt)
    if (!updatedAt) {
      continue
    }
    const key = String(courseId)
    const prev = latestClassUpdatedByCourse.get(key) ?? null
    const next = maxDate(prev, updatedAt)
    if (next) {
      latestClassUpdatedByCourse.set(key, next)
    }
  }

  const seenUrls = new Set<string>()
  const entries: MetadataRoute.Sitemap = []

  const addEntry = (params: {
    url: string
    pathname: string
    lastModified: Date | null
    changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
    priority: number
  }): boolean => {
    if (isPathExcluded(params.pathname, excludedPaths, input.features)) {
      return false
    }
    if (seenUrls.has(params.url)) {
      return false
    }
    seenUrls.add(params.url)
    entries.push({
      url: params.url,
      ...(params.lastModified ? { lastModified: params.lastModified.toISOString() } : {}),
      changeFrequency: params.changeFrequency,
      priority: params.priority,
    })
    return true
  }

  const collectCollectionItems = (
    collectionSlug: SeoCollectionSlug,
    docs: readonly SitemapDocRecord[],
    options: {
      changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency']
      priority: number
      resolveLastModified?: (doc: SitemapDocRecord) => Date | null
    },
  ): { items: MetadataRoute.Sitemap; latest: Date | null } => {
    const items: MetadataRoute.Sitemap = []
    let latest: Date | null = null

    for (const doc of docs) {
      if (!isPublishableDoc(doc)) {
        continue
      }
      const cleanSlug = doc.slug.trim()
      const url = buildContentCanonicalUrl(collectionSlug, cleanSlug, siteUrl)
      const pathname = normalizePathname(url)
      if (!pathname || isPathExcluded(pathname, excludedPaths, input.features)) {
        continue
      }
      if (seenUrls.has(url)) {
        continue
      }
      seenUrls.add(url)
      const lastMod = options.resolveLastModified
        ? options.resolveLastModified(doc)
        : toValidDate(doc.updatedAt)
      latest = maxDate(latest, lastMod)
      items.push({
        url,
        ...(lastMod ? { lastModified: lastMod.toISOString() } : {}),
        changeFrequency: options.changeFrequency,
        priority: options.priority,
      })
    }

    return { items, latest }
  }

  // Reserve placeholder for homepage at index 0; fill its lastModified once we know max across site
  const courseGroup = collectCollectionItems('courses', input.courses, {
    changeFrequency: 'weekly',
    priority: 0.9,
    resolveLastModified: (doc) => {
      const courseDoc = doc as SitemapCourseRecord
      const courseUpdated = toValidDate(courseDoc.updatedAt)
      const classUpdated = latestClassUpdatedByCourse.get(String(courseDoc.id)) ?? null
      return maxDate(courseUpdated, classUpdated)
    },
  })

  const projectGroup = collectCollectionItems('projects', input.projects, {
    changeFrequency: 'monthly',
    priority: 0.7,
  })

  const postGroup = collectCollectionItems('posts', input.posts, {
    changeFrequency: 'monthly',
    priority: 0.7,
  })

  const consentedStories = (input.studentStories ?? []).filter(
    (story) => story.consentConfirmed === true,
  )
  const studentStoryGroup = collectCollectionItems('student-stories', consentedStories, {
    changeFrequency: 'monthly',
    priority: 0.7,
  })

  const serviceGroup = collectCollectionItems('services', input.services, {
    changeFrequency: 'monthly',
    priority: 0.7,
  })

  const pageGroup = collectCollectionItems('pages', input.pages, {
    changeFrequency: 'monthly',
    priority: 0.6,
  })

  const siteLatest = [
    toValidDate(input.siteUpdatedAt),
    courseGroup.latest,
    projectGroup.latest,
    postGroup.latest,
    studentStoryGroup.latest,
    serviceGroup.latest,
    pageGroup.latest,
  ].reduce<Date | null>((acc, cur) => maxDate(acc, cur), null)

  // 1. Homepage
  addEntry({
    url: buildCanonicalUrl('/', siteUrl),
    pathname: '/',
    lastModified: siteLatest,
    changeFrequency: 'daily',
    priority: 1.0,
  })

  // 2. Courses index + published courses
  addEntry({
    url: buildCanonicalUrl('/courses/', siteUrl),
    pathname: '/courses/',
    lastModified: courseGroup.latest ?? siteLatest,
    changeFrequency: 'daily',
    priority: 0.9,
  })
  entries.push(...courseGroup.items)

  // 3. Projects index + published projects
  addEntry({
    url: buildCanonicalUrl('/projects/', siteUrl),
    pathname: '/projects/',
    lastModified: projectGroup.latest ?? siteLatest,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push(...projectGroup.items)

  // 4. Blog index + published posts
  addEntry({
    url: buildCanonicalUrl('/blog/', siteUrl),
    pathname: '/blog/',
    lastModified: postGroup.latest ?? siteLatest,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push(...postGroup.items)

  // 5. Community (/community/), published consented student stories, & About (/about/)
  addEntry({
    url: buildCanonicalUrl('/community/', siteUrl),
    pathname: '/community/',
    lastModified:
      maxDate(maxDate(postGroup.latest, projectGroup.latest), studentStoryGroup.latest) ??
      siteLatest,
    changeFrequency: 'weekly',
    priority: 0.8,
  })
  entries.push(...studentStoryGroup.items)
  addEntry({
    url: buildCanonicalUrl('/about/', siteUrl),
    pathname: '/about/',
    lastModified: pageGroup.latest ?? siteLatest,
    changeFrequency: 'monthly',
    priority: 0.7,
  })
  addEntry({
    url: buildCanonicalUrl('/contact/', siteUrl),
    pathname: '/contact/',
    lastModified: toValidDate(input.siteUpdatedAt) ?? siteLatest,
    changeFrequency: 'monthly',
    priority: 0.7,
  })

  // 6. Published services & static pages
  entries.push(...serviceGroup.items)
  entries.push(...pageGroup.items)

  return entries
}

interface RawNavFeatureItem {
  linkType?: string | null
  featureFlag?: string | null
  visible?: boolean | null
  url?: string | null
  pageTarget?: unknown
  contentTarget?: {
    relationTo?: string | null
    value?: unknown
  } | null
  children?: readonly RawNavFeatureItem[] | null
}

function resolveNavItemInternalPath(item: RawNavFeatureItem): string | null {
  if (item.linkType === 'page') {
    const page = item.pageTarget
    if (page && typeof page === 'object' && 'slug' in page) {
      const slug = (page as { slug?: unknown }).slug
      if (typeof slug === 'string' && slug.trim()) {
        return normalizePathname(`/p/${slug.trim()}/`)
      }
    }
    return null
  }

  if (item.linkType === 'content' && item.contentTarget) {
    const relationTo = item.contentTarget.relationTo
    const value = item.contentTarget.value
    if (
      relationTo &&
      isUrlCollectionSlug(relationTo) &&
      value &&
      typeof value === 'object' &&
      'slug' in value
    ) {
      const slug = (value as { slug?: unknown }).slug
      if (typeof slug === 'string' && slug.trim()) {
        const prefixMap: Record<string, string> = {
          courses: '/courses',
          projects: '/projects',
          posts: '/blog',
          services: '/service',
          pages: '/p',
        }
        const prefix = prefixMap[relationTo]
        if (prefix) {
          return normalizePathname(`${prefix}/${slug.trim()}/`)
        }
      }
    }
    return null
  }

  if (item.linkType === 'url' && typeof item.url === 'string' && item.url.trim().startsWith('/')) {
    return normalizePathname(item.url.trim())
  }

  return null
}

/**
 * Extracts internal paths explicitly gated behind a disabled `featureFlag` in CMS `Navigation`.
 * Paths referenced by an enabled nav item remain eligible even if another nav entry is gated.
 */
export function extractDisabledFeaturePathsFromNavigation(
  navigation: {
    header?: readonly RawNavFeatureItem[] | null
    footer?: ReadonlyArray<{
      featureFlag?: string | null
      items?: readonly RawNavFeatureItem[] | null
    }> | null
  } | null,
  features: SitemapFeatureFlags | null | undefined,
): Set<string> {
  const gatedOff = new Set<string>()
  const explicitlyEnabled = new Set<string>()
  if (!navigation) {
    return gatedOff
  }

  const visit = (
    items: readonly RawNavFeatureItem[] | null | undefined,
    inheritedFlag?: string | null,
  ) => {
    if (!items) return
    for (const item of items) {
      const path = resolveNavItemInternalPath(item)
      const effectiveFlag = item.featureFlag || inheritedFlag
      if (path) {
        if (
          effectiveFlag === 'store' ||
          effectiveFlag === 'accounts' ||
          effectiveFlag === 'onlinePayment'
        ) {
          if (features?.[effectiveFlag] === true) {
            explicitlyEnabled.add(path)
          } else {
            gatedOff.add(path)
          }
        } else if (item.visible !== false) {
          explicitlyEnabled.add(path)
        }
      }
      if (item.children) {
        visit(item.children, effectiveFlag)
      }
    }
  }

  visit(navigation.header)
  for (const col of navigation.footer ?? []) {
    visit(col.items, col.featureFlag)
  }

  for (const enabledPath of explicitlyEnabled) {
    gatedOff.delete(enabledPath)
  }

  return gatedOff
}

async function fetchAllMinimalDocs<T>(
  payload: Payload,
  params: {
    collection:
      | 'courses'
      | 'classes'
      | 'projects'
      | 'posts'
      | 'student-stories'
      | 'services'
      | 'pages'
      | 'redirects'
    where?: Where
    select: Record<string, true>
  },
): Promise<T[]> {
  const docs: T[] = []

  for (let page = 1; page <= MAX_INTERNAL_PAGES; page += 1) {
    const res = await payload.find({
      collection: params.collection,
      where: params.where,
      select: params.select as never,
      limit: SITEMAP_PAGE_SIZE,
      page,
      depth: 0,
      sort: 'id',
      overrideAccess: true,
    })

    docs.push(...(res.docs as unknown as T[]))

    if (!res.hasNextPage || page >= res.totalPages) {
      break
    }
  }

  return docs
}

const PUBLISHED_ONLY_WHERE: Where = {
  _status: { equals: 'published' },
}

const PUBLISHED_CLASS_WHERE: Where = {
  and: [
    { _status: { equals: 'published' } },
    {
      or: [{ publishStatus: { equals: 'published' } }, { publishStatus: { exists: false } }],
    },
  ],
}

const PUBLISHED_CONSENTED_STORY_WHERE: Where = {
  and: [{ _status: { equals: 'published' } }, { consentConfirmed: { equals: true } }],
}

/**
 * Uncached Payload loader for sitemap entries (used directly by integration tests and by the cached public wrapper).
 * Queries ONLY minimal columns (`slug`, `updatedAt`, `_status`, plus `consentConfirmed` for stories, `course`/`publishStatus` for classes, and `from` for redirects).
 */
export async function getSitemapEntriesFromPayload(
  payload: Payload,
  options?: { siteUrl?: string | null },
): Promise<MetadataRoute.Sitemap> {
  const [
    courses,
    classes,
    projects,
    posts,
    studentStories,
    services,
    pages,
    redirects,
    siteSettings,
    navigation,
  ] = await Promise.all([
    fetchAllMinimalDocs<SitemapCourseRecord>(payload, {
      collection: 'courses',
      where: PUBLISHED_ONLY_WHERE,
      select: { slug: true, updatedAt: true, _status: true },
    }),
    fetchAllMinimalDocs<SitemapClassRecord>(payload, {
      collection: 'classes',
      where: PUBLISHED_CLASS_WHERE,
      select: { course: true, updatedAt: true, _status: true, publishStatus: true },
    }),
    fetchAllMinimalDocs<SitemapDocRecord>(payload, {
      collection: 'projects',
      where: PUBLISHED_ONLY_WHERE,
      select: { slug: true, updatedAt: true, _status: true },
    }),
    fetchAllMinimalDocs<SitemapDocRecord>(payload, {
      collection: 'posts',
      where: PUBLISHED_ONLY_WHERE,
      select: { slug: true, updatedAt: true, _status: true },
    }),
    fetchAllMinimalDocs<SitemapStudentStoryRecord>(payload, {
      collection: 'student-stories',
      where: PUBLISHED_CONSENTED_STORY_WHERE,
      // Strictly omit studentPhone & consentNote from sitemap reads
      select: { slug: true, updatedAt: true, _status: true, consentConfirmed: true },
    }),
    fetchAllMinimalDocs<SitemapDocRecord>(payload, {
      collection: 'services',
      where: PUBLISHED_ONLY_WHERE,
      select: { slug: true, updatedAt: true, _status: true },
    }),
    fetchAllMinimalDocs<SitemapDocRecord>(payload, {
      collection: 'pages',
      where: PUBLISHED_ONLY_WHERE,
      select: { slug: true, updatedAt: true, _status: true },
    }),
    fetchAllMinimalDocs<{ from?: string | null }>(payload, {
      collection: 'redirects',
      select: { from: true },
    }),
    payload
      .findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null),
    payload
      .findGlobal({
        slug: 'navigation',
        depth: 1,
        overrideAccess: true,
      })
      .catch(() => null),
  ])

  const features: SitemapFeatureFlags | null = siteSettings?.features ?? null
  const redirectedPaths = redirects
    .map((r) => (typeof r.from === 'string' ? r.from : ''))
    .filter((from) => from.trim().length > 0)
  const disabledPaths = extractDisabledFeaturePathsFromNavigation(
    navigation as Parameters<typeof extractDisabledFeaturePathsFromNavigation>[0],
    features,
  )

  return buildSitemapEntries({
    siteUrl: options?.siteUrl,
    siteUpdatedAt: siteSettings?.updatedAt ?? null,
    courses,
    classes,
    projects,
    posts,
    studentStories,
    services,
    pages,
    redirectedPaths,
    disabledPaths,
    features,
  })
}

async function fetchSitemapEntriesUncached(): Promise<MetadataRoute.Sitemap> {
  const payload = await getPayload({ config })
  return getSitemapEntriesFromPayload(payload)
}

const getCachedSitemapEntries = unstable_cache(
  fetchSitemapEntriesUncached,
  ['public-sitemap-entries-v2'],
  {
    revalidate: SITEMAP_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.sitemap,
      CACHE_TAGS.courses,
      CACHE_TAGS.classes,
      CACHE_TAGS.projects,
      CACHE_TAGS.posts,
      CACHE_TAGS.studentStories,
      CACHE_TAGS.people,
      CACHE_TAGS.services,
      CACHE_TAGS.pages,
      CACHE_TAGS.layout,
    ],
  },
)

export async function loadSitemapEntries(): Promise<MetadataRoute.Sitemap> {
  if (process.env.NODE_ENV === 'test') {
    return fetchSitemapEntriesUncached()
  }
  return getCachedSitemapEntries()
}
