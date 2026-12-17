import { revalidatePath, revalidateTag } from 'next/cache'

/**
 * BR-PLC-04: Time-based revalidation window must not exceed 5 minutes (300 seconds)
 * so scheduled/expiring placement items disappear promptly even without CMS edits.
 */
export const HOME_REVALIDATE_SECONDS = 300

export const CACHE_TAGS = {
  home: 'home',
  placement: 'placement',
  layout: 'layout',
  courses: 'courses',
  classes: 'classes',
  projects: 'projects',
  studentStories: 'student-stories',
  posts: 'posts',
  testimonials: 'testimonials',
  people: 'people',
  services: 'services',
  pages: 'pages',
  taxonomy: 'taxonomy',
  waitlist: 'waitlist',
  sitemap: 'sitemap',
} as const

export type RevalidationEntity =
  | 'placement-items'
  | 'slots'
  | 'courses'
  | 'classes'
  | 'projects'
  | 'student-stories'
  | 'posts'
  | 'testimonials'
  | 'people'
  | 'services'
  | 'pages'
  | 'terms'
  | 'vocabularies'
  | 'locations'
  | 'media'
  | 'background-videos'
  | 'site-settings'
  | 'navigation'
  | 'waitlist'
  | 'redirects'

export interface RevalidationPathTarget {
  path: string
  type?: 'page' | 'layout'
}

export interface RevalidationTargets {
  tags: string[]
  paths: RevalidationPathTarget[]
}

function readSlug(doc?: Record<string, unknown> | null): string | null {
  if (!doc || typeof doc.slug !== 'string') {
    return null
  }
  const trimmed = doc.slug.trim()
  return trimmed.length > 0 ? trimmed : null
}

/**
 * Pure mapper determining which Next.js cache tags and paths must be invalidated
 * whenever a CMS collection document or global changes (BR-PLC-04 / AC-PLC-07).
 */
export function getRevalidationTargets(
  entity: RevalidationEntity,
  doc?: Record<string, unknown> | null,
): RevalidationTargets {
  const tags = new Set<string>([CACHE_TAGS.home])
  const paths: RevalidationPathTarget[] = [{ path: '/' }]
  const slug = readSlug(doc)

  switch (entity) {
    case 'placement-items':
    case 'slots':
      tags.add(CACHE_TAGS.placement)
      paths.push({ path: '/courses/[slug]', type: 'page' })
      break
    case 'courses':
      tags.add(CACHE_TAGS.courses)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/courses' })
      paths.push({ path: '/community' })
      paths.push({ path: '/search' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/projects/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/courses/${slug}` })
      }
      break
    case 'classes':
    case 'locations':
      tags.add(CACHE_TAGS.classes)
      tags.add(CACHE_TAGS.courses)
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/courses' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/courses/${slug}` })
      }
      break
    case 'projects':
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/projects' })
      paths.push({ path: '/community' })
      paths.push({ path: '/search' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/projects/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/projects/${slug}` })
      }
      break
    case 'student-stories':
      tags.add(CACHE_TAGS.studentStories)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/community' })
      paths.push({ path: '/search' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/student-stories/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/student-stories/${slug}` })
      }
      break
    case 'posts':
      tags.add(CACHE_TAGS.posts)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/blog' })
      paths.push({ path: '/community' })
      paths.push({ path: '/search' })
      paths.push({ path: '/blog/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/blog/${slug}` })
      }
      break
    case 'testimonials':
      tags.add(CACHE_TAGS.testimonials)
      paths.push({ path: '/courses/[slug]', type: 'page' })
      break
    case 'people':
      tags.add(CACHE_TAGS.people)
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.posts)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/about' })
      paths.push({ path: '/community' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/projects/[slug]', type: 'page' })
      paths.push({ path: '/blog' })
      paths.push({ path: '/blog/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      break
    case 'services':
      tags.add(CACHE_TAGS.services)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/service/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/service/${slug}` })
      }
      break
    case 'pages':
      tags.add(CACHE_TAGS.pages)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/about' })
      paths.push({ path: '/p/[slug]', type: 'page' })
      paths.push({ path: '/sitemap.xml' })
      if (slug) {
        paths.push({ path: `/p/${slug}` })
      }
      break
    case 'terms':
    case 'vocabularies':
      tags.add(CACHE_TAGS.taxonomy)
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.projects)
      paths.push({ path: '/courses' })
      paths.push({ path: '/community' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/projects' })
      paths.push({ path: '/blog' })
      paths.push({ path: '/blog/[slug]', type: 'page' })
      paths.push({ path: '/service/[slug]', type: 'page' })
      break
    case 'media':
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.posts)
      tags.add(CACHE_TAGS.courses)
      paths.push({ path: '/', type: 'layout' })
      paths.push({ path: '/courses' })
      paths.push({ path: '/community' })
      paths.push({ path: '/about' })
      paths.push({ path: '/courses/[slug]', type: 'page' })
      paths.push({ path: '/projects' })
      paths.push({ path: '/blog' })
      paths.push({ path: '/blog/[slug]', type: 'page' })
      break
    case 'background-videos':
      tags.add(CACHE_TAGS.placement)
      break
    case 'site-settings':
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.placement)
      tags.add(CACHE_TAGS.courses)
      tags.add(CACHE_TAGS.projects)
      tags.add(CACHE_TAGS.posts)
      tags.add(CACHE_TAGS.services)
      tags.add(CACHE_TAGS.pages)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/', type: 'layout' })
      paths.push({ path: '/contact' })
      paths.push({ path: '/admin', type: 'layout' })
      paths.push({ path: '/sitemap.xml' })
      break
    case 'navigation':
      tags.add(CACHE_TAGS.layout)
      tags.add(CACHE_TAGS.placement)
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/', type: 'layout' })
      paths.push({ path: '/contact' })
      paths.push({ path: '/admin', type: 'layout' })
      paths.push({ path: '/sitemap.xml' })
      break
    case 'redirects':
      tags.add(CACHE_TAGS.sitemap)
      paths.push({ path: '/sitemap.xml' })
      break
    case 'waitlist':
      tags.add(CACHE_TAGS.waitlist)
      tags.add(CACHE_TAGS.courses)
      paths.push({ path: '/courses/[slug]', type: 'page' })
      if (slug) {
        paths.push({ path: `/courses/${slug}` })
      }
      break
  }

  return {
    tags: Array.from(tags),
    paths,
  }
}

/**
 * Triggers immediate Next.js cache invalidation (`expire: 0`) so AC-PLC-07 updates appear on the
 * very next request. Safely no-ops outside a Next.js request context (e.g., CLI seed or Vitest).
 */
export function revalidatePublicCache(
  entity: RevalidationEntity,
  doc?: Record<string, unknown> | null,
): void {
  if (process.env.NODE_ENV === 'test') {
    return
  }

  const targets = getRevalidationTargets(entity, doc)

  for (const tag of targets.tags) {
    try {
      revalidateTag(tag, { expire: 0 })
    } catch {
      // Ignore when called outside Next.js server context (CLI scripts, standalone tools)
    }
  }

  for (const entry of targets.paths) {
    try {
      revalidatePath(entry.path, entry.type)
    } catch {
      // Ignore when called outside Next.js server context
    }
  }
}
