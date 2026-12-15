export const PREVIEWABLE_COLLECTIONS = [
  'courses',
  'projects',
  'posts',
  'pages',
  'services',
] as const

export type PreviewableCollection = (typeof PREVIEWABLE_COLLECTIONS)[number]

const PREVIEWABLE_SET = new Set<string>(PREVIEWABLE_COLLECTIONS)

const COLLECTION_PREVIEW_PREFIX: Record<PreviewableCollection, string> = {
  courses: '/courses',
  projects: '/projects',
  posts: '/blog',
  pages: '/p',
  services: '/service',
}

export function isPreviewableCollection(value: string): value is PreviewableCollection {
  return PREVIEWABLE_SET.has(value)
}

export function buildPreviewDestinationPath(
  collection: PreviewableCollection,
  slug: string,
): string {
  const prefix = COLLECTION_PREVIEW_PREFIX[collection]
  return `${prefix}/${encodeURIComponent(slug.trim())}/`
}

export function buildAdminPreviewUrl(
  collection: PreviewableCollection,
  doc?: Record<string, unknown> | null,
): string {
  const slug = typeof doc?.slug === 'string' ? doc.slug.trim() : ''
  if (!slug) {
    return ''
  }
  return `/api/preview?collection=${encodeURIComponent(collection)}&slug=${encodeURIComponent(slug)}`
}

export interface ViewOnWebTarget {
  href: string
  mode: 'published' | 'draft'
  label: string
}

/**
 * UX-07: Resolves the "Xem trên web" destination for a saved CMS document.
 * - Unsaved document (`id` missing) or empty `slug` -> `null` (hide button).
 * - Published document -> public canonical URL (opens in new tab).
 * - Draft document -> authenticated `/api/preview` entrypoint (opens in new tab).
 */
export function resolveViewOnWebTarget(params: {
  collection: string | undefined | null
  id: string | number | undefined | null
  slug: string | undefined | null
  status: string | undefined | null
}): ViewOnWebTarget | null {
  const { collection, id, slug, status } = params
  if (id === undefined || id === null || String(id).trim() === '') {
    return null
  }
  if (!collection || !isPreviewableCollection(collection)) {
    return null
  }
  const normalizedSlug = typeof slug === 'string' ? slug.trim() : ''
  if (!normalizedSlug) {
    return null
  }

  if (status === 'published') {
    return {
      href: buildPreviewDestinationPath(collection, normalizedSlug),
      mode: 'published',
      label: 'Xem trên web',
    }
  }

  return {
    href: buildAdminPreviewUrl(collection, { slug: normalizedSlug }),
    mode: 'draft',
    label: 'Xem trên web',
  }
}
