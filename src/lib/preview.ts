export const PREVIEWABLE_COLLECTIONS = ['courses', 'posts', 'pages', 'services'] as const

export type PreviewableCollection = (typeof PREVIEWABLE_COLLECTIONS)[number]

const PREVIEWABLE_SET = new Set<string>(PREVIEWABLE_COLLECTIONS)

const COLLECTION_PREVIEW_PREFIX: Record<PreviewableCollection, string> = {
  courses: '/courses',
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
