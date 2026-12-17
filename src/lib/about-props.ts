import {
  buildListingPagination,
  type ListingPaginationProps,
  matchesVietnameseSearch,
  paginateListingItems,
  parseListingPageParam,
  sanitizeListingSearchQuery,
} from '@/lib/listing-query'
import { buildInitials, extractMediaAsset, type MediaAssetProps } from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'

export const ABOUT_INTRO_PAGE_SLUGS = ['ve-bay', 'gioi-thieu', 'about'] as const
export const ABOUT_TEAM_PAGE_SIZE = 9

const PERSON_KIND_LABELS: Record<string, string> = {
  instructor: 'Giảng viên',
  staff: 'Nhân sự',
  pilot: 'Phi công',
  expert: 'Chuyên gia',
  alumni: 'Cựu học viên',
}

export interface AboutIntroPageProps {
  id: string
  slug: string
  title: string
  summary: string | null
  body: unknown
  metaTitle: string | null
  metaDescription: string | null
  metaImage: MediaAssetProps | null
}

export interface AboutPersonCardProps {
  id: string
  name: string
  roleTitle: string | null
  avatar: MediaAssetProps | null
  initials: string
  kindLabels: string[]
  bioExcerpt: string | null
}

export interface AboutTeamResult {
  items: AboutPersonCardProps[]
  totalItems: number
  activeQuery: string | null
  hasActiveFilters: boolean
  pagination: ListingPaginationProps
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function hasLexicalContent(value: unknown): boolean {
  return extractPlainTextFromLexical(value, 24).length > 0
}

/**
 * Picks the published "Về BAY" intro page from CMS `Pages` by slug priority:
 * `ve-bay` -> `gioi-thieu` -> `about`.
 * Strictly ignores drafts and returns `null` when absent (no hard-coded fallback copy).
 */
export function resolveAboutIntroPage(
  pages: readonly Record<string, unknown>[],
): AboutIntroPageProps | null {
  const publishedBySlug = new Map<string, Record<string, unknown>>()
  for (const doc of pages) {
    if (doc._status !== 'published') {
      continue
    }
    const slug = cleanString(doc.slug)
    if (slug && !publishedBySlug.has(slug)) {
      publishedBySlug.set(slug, doc)
    }
  }

  for (const candidateSlug of ABOUT_INTRO_PAGE_SLUGS) {
    const doc = publishedBySlug.get(candidateSlug)
    if (!doc) {
      continue
    }
    const title = cleanString(doc.title)
    if (!title) {
      continue
    }
    const rawMeta =
      doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null

    return {
      id: String(doc.id ?? candidateSlug),
      slug: candidateSlug,
      title,
      summary: cleanString(doc.summary),
      body: hasLexicalContent(doc.body) ? doc.body : null,
      metaTitle: cleanString(rawMeta?.title),
      metaDescription: cleanString(rawMeta?.description),
      metaImage: extractMediaAsset(rawMeta?.image, 'hero'),
    }
  }

  return null
}

/**
 * Maps a published `People` record into an About team card. Strictly excludes drafts.
 */
export function mapAboutPersonCard(doc: Record<string, unknown>): AboutPersonCardProps | null {
  if (doc._status !== 'published') {
    return null
  }
  const name = cleanString(doc.name)
  if (!name) {
    return null
  }

  const kindLabels: string[] = []
  if (Array.isArray(doc.kind)) {
    for (const rawKind of doc.kind) {
      if (typeof rawKind === 'string' && rawKind in PERSON_KIND_LABELS) {
        kindLabels.push(PERSON_KIND_LABELS[rawKind]!)
      }
    }
  }

  return {
    id: String(doc.id ?? doc.slug ?? name),
    name,
    roleTitle: cleanString(doc.roleTitle),
    avatar: extractMediaAsset(doc.avatar, 'card'),
    initials: buildInitials(name),
    kindLabels,
    bioExcerpt: extractPlainTextFromLexical(doc.bio, 180) || null,
  }
}

export function buildAboutTeamResult(params: {
  people: readonly Record<string, unknown>[]
  searchParams: Record<string, string | string[] | undefined>
  pageSize?: number
}): AboutTeamResult {
  const activeQuery = sanitizeListingSearchQuery(params.searchParams.q)
  const requestedPage = parseListingPageParam(params.searchParams.page)

  const publishedPeople: AboutPersonCardProps[] = []
  for (const doc of params.people) {
    const mapped = mapAboutPersonCard(doc)
    if (mapped) {
      publishedPeople.push(mapped)
    }
  }

  const filtered = activeQuery
    ? publishedPeople.filter((person) =>
        matchesVietnameseSearch(
          [person.name, person.roleTitle, person.bioExcerpt, ...person.kindLabels],
          activeQuery,
        ),
      )
    : publishedPeople

  const paged = paginateListingItems(filtered, {
    page: requestedPage,
    pageSize: params.pageSize ?? ABOUT_TEAM_PAGE_SIZE,
  })

  const pagination = buildListingPagination({
    pathname: '/about/',
    currentPage: paged.currentPage,
    totalPages: paged.totalPages,
    q: activeQuery,
  })

  return {
    items: paged.items,
    totalItems: paged.totalItems,
    activeQuery,
    hasActiveFilters: Boolean(activeQuery),
    pagination,
  }
}
