import { getPayload } from 'payload'

import { isValidSlug } from '@/lib/slug'
import config from '@/payload.config'

export type LegacyContentCollection = 'posts' | 'projects' | 'student-stories'

/**
 * Pure mapper from a validated legacy `/content/[slug]` match to its canonical detail URL.
 * Priority order enforced by `findLegacyContentRedirectTarget`:
 * 1. `posts` -> `/blog/<slug>/`
 * 2. `projects` -> `/projects/<slug>/`
 * 3. `student-stories` -> `/student-stories/<slug>/`
 */
export function resolveLegacyContentRedirectTarget(params: {
  slug: string
  matchedCollection: LegacyContentCollection | null
}): string | null {
  const cleanSlug = params.slug.trim()
  if (!cleanSlug || !isValidSlug(cleanSlug) || !params.matchedCollection) {
    return null
  }

  switch (params.matchedCollection) {
    case 'posts':
      return `/blog/${cleanSlug}/`
    case 'projects':
      return `/projects/${cleanSlug}/`
    case 'student-stories':
      return `/student-stories/${cleanSlug}/`
  }
}

/**
 * Looks up a legacy `/content/[slug]` sequentially in published `posts`, published `projects`,
 * and published & consent-confirmed `student-stories`.
 * Drafts, unconsented stories, and invalid/missing slugs strictly return `null` (404).
 */
export async function findLegacyContentRedirectTarget(rawSlug: string): Promise<string | null> {
  const slug = rawSlug.trim()
  if (!slug || !isValidSlug(slug) || !process.env.DATABASE_URI?.trim()) {
    return null
  }

  try {
    const payload = await getPayload({ config })

    const postQuery = await payload.find({
      collection: 'posts',
      where: {
        and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
      },
      limit: 1,
      depth: 0,
      select: { slug: true },
      overrideAccess: true,
    })
    if (postQuery.docs.length > 0) {
      return resolveLegacyContentRedirectTarget({ slug, matchedCollection: 'posts' })
    }

    const projectQuery = await payload.find({
      collection: 'projects',
      where: {
        and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
      },
      limit: 1,
      depth: 0,
      select: { slug: true },
      overrideAccess: true,
    })
    if (projectQuery.docs.length > 0) {
      return resolveLegacyContentRedirectTarget({ slug, matchedCollection: 'projects' })
    }

    const storyQuery = await payload.find({
      collection: 'student-stories',
      where: {
        and: [
          { slug: { equals: slug } },
          { _status: { equals: 'published' } },
          { consentConfirmed: { equals: true } },
        ],
      },
      limit: 1,
      depth: 0,
      select: { slug: true },
      overrideAccess: true,
    })
    if (storyQuery.docs.length > 0) {
      return resolveLegacyContentRedirectTarget({ slug, matchedCollection: 'student-stories' })
    }

    return null
  } catch {
    return null
  }
}
