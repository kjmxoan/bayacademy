export const SITE_TITLE_SUFFIX = 'BAY Academy'
export const MAX_SEO_DESCRIPTION_LENGTH = 160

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

export function buildDefaultSeoTitle(title: string | null | undefined): string {
  const cleaned = title?.trim() ?? ''
  if (!cleaned) {
    return SITE_TITLE_SUFFIX
  }
  if (cleaned.toLowerCase().endsWith(SITE_TITLE_SUFFIX.toLowerCase())) {
    return cleaned
  }
  return `${cleaned} | ${SITE_TITLE_SUFFIX}`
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
  siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bayacademy.com.vn',
): string {
  const base = siteUrl.replace(/\/+$/, '')
  const prefix = COLLECTION_URL_PREFIX[collectionSlug]
  return `${base}${prefix}/${slug}/`
}

export function buildCourseCanonicalUrl(
  slug: string,
  siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bayacademy.com.vn',
): string {
  return buildContentCanonicalUrl('courses', slug, siteUrl)
}

export function applySeoFallback(params: {
  title?: string | null
  summary?: string | null
  image?: unknown
  meta?: SeoMetaInput | null
}): ResolvedSeoMeta {
  const existingTitle = params.meta?.title?.trim() ?? ''
  const existingDescription = params.meta?.description?.trim() ?? ''
  const existingImage = extractRelationId(params.meta?.image)

  const resolvedTitle = existingTitle || buildDefaultSeoTitle(params.title)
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
