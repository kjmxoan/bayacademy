import type { ListingCardItem, ListingCategoryOption } from '@/components/listing'
import {
  buildListingPagination,
  type ListingPaginationProps,
  matchesVietnameseSearch,
  paginateListingItems,
  parseListingPageParam,
  sanitizeListingSearchQuery,
} from '@/lib/listing-query'
import { extractMediaAsset, extractVideoFacadeItems, type MediaAssetProps } from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import { formatVnDate, toDate } from '@/lib/time'

export const COMMUNITY_PAGE_SIZE = 6

export const COMMUNITY_TERM_SLUGS = ['kien-thuc', 'con-nguoi', 'ket-noi'] as const
export type CommunityTermSlug = (typeof COMMUNITY_TERM_SLUGS)[number]

export const COMMUNITY_TERM_LABELS: Record<CommunityTermSlug, string> = {
  'kien-thuc': 'Kiến thức',
  'con-nguoi': 'Con người',
  'ket-noi': 'Kết nối',
}

export const COMMUNITY_TERM_OPTIONS: readonly ListingCategoryOption[] = COMMUNITY_TERM_SLUGS.map(
  (slug) => ({
    value: slug,
    label: COMMUNITY_TERM_LABELS[slug],
  }),
)

const COMMUNITY_TERM_SET = new Set<string>(COMMUNITY_TERM_SLUGS)

export interface CommunityCardItem extends ListingCardItem {
  termSlug: CommunityTermSlug
  sortTimestamp: number
  searchFields: string[]
}

export interface CommunityListResult {
  items: CommunityCardItem[]
  totalItems: number
  activeTermSlug: CommunityTermSlug | null
  activeTermLabel: string | null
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

function firstParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  return cleanString(value)
}

export function isCommunityTermSlug(value: string | null): value is CommunityTermSlug {
  return value !== null && COMMUNITY_TERM_SET.has(value)
}

function parseTimestampAndLabel(candidates: readonly unknown[]): {
  timestamp: number
  dateLabel: string | null
} {
  for (const raw of candidates) {
    if (typeof raw !== 'string' && !(raw instanceof Date) && typeof raw !== 'number') {
      continue
    }
    if (typeof raw === 'string' && raw.trim().length === 0) {
      continue
    }
    try {
      const date = toDate(raw)
      return {
        timestamp: date.getTime(),
        dateLabel: formatVnDate(date),
      }
    } catch {
      // Try next fallback timestamp
    }
  }
  return { timestamp: 0, dateLabel: null }
}

function extractVisibleTermNames(rawTerms: unknown): string[] {
  if (!Array.isArray(rawTerms)) {
    return []
  }
  const names: string[] = []
  for (const rawTerm of rawTerms) {
    if (!rawTerm || typeof rawTerm !== 'object') {
      continue
    }
    const term = rawTerm as Record<string, unknown>
    if (term.visible === false) {
      continue
    }
    const name = cleanString(term.name)
    if (name) {
      names.push(name)
    }
  }
  return names
}

function extractStoryImage(doc: Record<string, unknown>): MediaAssetProps | null {
  if (Array.isArray(doc.gallery)) {
    for (const entry of doc.gallery) {
      if (entry && typeof entry === 'object') {
        const media = extractMediaAsset((entry as Record<string, unknown>).image, 'card')
        if (media) {
          return media
        }
      }
    }
  }
  const avatar = extractMediaAsset(doc.avatar, 'card')
  if (avatar) {
    return avatar
  }
  const videos = extractVideoFacadeItems(doc.videos, null, 'card')
  const firstVideoPoster = videos[0]?.poster ?? null
  if (firstVideoPoster) {
    return firstVideoPoster
  }
  return null
}

export function mapPostToCommunityItem(doc: Record<string, unknown>): CommunityCardItem | null {
  if (doc._status !== 'published') {
    return null
  }
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const summary = cleanString(doc.excerpt) || extractPlainTextFromLexical(doc.body, 160) || null
  const authorObj =
    doc.author && typeof doc.author === 'object' ? (doc.author as Record<string, unknown>) : null
  const authorName = cleanString(authorObj?.name)
  const termNames = extractVisibleTermNames(doc.terms)
  const { timestamp, dateLabel } = parseTimestampAndLabel([
    doc.publishedAt,
    doc.updatedAt,
    doc.createdAt,
  ])

  return {
    id: `post-${String(doc.id ?? slug)}`,
    termSlug: 'kien-thuc',
    title,
    href: `/blog/${slug}/`,
    categoryLabel: COMMUNITY_TERM_LABELS['kien-thuc'],
    summary,
    meta: dateLabel,
    subMeta: authorName ? `Tác giả: ${authorName}` : null,
    image: extractMediaAsset(doc.cover, 'card'),
    ctaLabel: 'Đọc bài viết →',
    sortTimestamp: timestamp,
    searchFields: [title, summary ?? '', authorName ?? '', ...termNames].filter(Boolean),
  }
}

export function mapStoryToCommunityItem(doc: Record<string, unknown>): CommunityCardItem | null {
  if (doc._status !== 'published' || doc.consentConfirmed !== true) {
    return null
  }
  const title = cleanString(doc.title)
  if (!title) {
    return null
  }

  const courseObj =
    doc.course && typeof doc.course === 'object' ? (doc.course as Record<string, unknown>) : null
  const courseSlug =
    courseObj && (courseObj._status === undefined || courseObj._status === 'published')
      ? cleanString(courseObj.slug)
      : null
  const courseTitle = courseObj ? cleanString(courseObj.title) : null
  const href = courseSlug ? `/courses/${courseSlug}/#cau-chuyen-hoc-vien` : '/#student-stories'

  const studentName = cleanString(doc.studentName)
  const outcomeHeadline = cleanString(doc.outcomeHeadline)
  const summary =
    cleanString(doc.summary) ||
    outcomeHeadline ||
    extractPlainTextFromLexical(doc.body, 160) ||
    null
  const subMetaParts = [
    studentName,
    outcomeHeadline && outcomeHeadline !== summary ? outcomeHeadline : null,
  ].filter(Boolean)
  const { timestamp, dateLabel } = parseTimestampAndLabel([
    doc.publishedAt,
    doc.updatedAt,
    doc.createdAt,
  ])

  return {
    id: `story-${String(doc.id ?? doc.slug ?? title)}`,
    termSlug: 'con-nguoi',
    title,
    href,
    categoryLabel: COMMUNITY_TERM_LABELS['con-nguoi'],
    summary,
    meta: dateLabel,
    subMeta: subMetaParts.length > 0 ? subMetaParts.join(' · ') : null,
    image: extractStoryImage(doc),
    ctaLabel: 'Xem câu chuyện →',
    sortTimestamp: timestamp,
    searchFields: [
      title,
      studentName ?? '',
      outcomeHeadline ?? '',
      summary ?? '',
      courseTitle ?? '',
    ].filter(Boolean),
  }
}

export function mapProjectToCommunityItem(doc: Record<string, unknown>): CommunityCardItem | null {
  if (doc._status !== 'published') {
    return null
  }
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const summary = cleanString(doc.summary) || extractPlainTextFromLexical(doc.body, 160) || null
  const clientName = cleanString(doc.clientName)
  const termNames = extractVisibleTermNames(doc.terms)
  const { timestamp, dateLabel } = parseTimestampAndLabel([
    doc.projectDate,
    doc.updatedAt,
    doc.createdAt,
  ])

  return {
    id: `project-${String(doc.id ?? slug)}`,
    termSlug: 'ket-noi',
    title,
    href: `/projects/${slug}/`,
    categoryLabel: COMMUNITY_TERM_LABELS['ket-noi'],
    summary,
    meta: dateLabel,
    subMeta: clientName ? `Đối tác: ${clientName}` : null,
    image: extractMediaAsset(doc.cover, 'card'),
    ctaLabel: 'Xem dự án →',
    sortTimestamp: timestamp,
    searchFields: [title, summary ?? '', clientName ?? '', ...termNames].filter(Boolean),
  }
}

/**
 * Pure UI-03 `/community/` aggregator:
 * - Combines published `posts` (`kien-thuc`), published & consent-confirmed `student-stories` (`con-nguoi`),
 *   and published `projects` (`ket-noi`).
 * - Strictly excludes drafts, unconsented stories, and PII fields.
 * - Sorts newest first, filters by `?term=` and Vietnamese accent-insensitive `?q=`, and paginates (`?page=`).
 */
export function buildCommunityListResult(params: {
  posts: readonly Record<string, unknown>[]
  stories: readonly Record<string, unknown>[]
  projects: readonly Record<string, unknown>[]
  searchParams: Record<string, string | string[] | undefined>
  pageSize?: number
}): CommunityListResult {
  const rawTerm = firstParam(params.searchParams.term)
  const activeTermSlug: CommunityTermSlug | null = isCommunityTermSlug(rawTerm) ? rawTerm : null
  const activeTermLabel = activeTermSlug ? COMMUNITY_TERM_LABELS[activeTermSlug] : null
  const activeQuery = sanitizeListingSearchQuery(params.searchParams.q)
  const requestedPage = parseListingPageParam(params.searchParams.page)

  const combined: CommunityCardItem[] = []
  for (const post of params.posts) {
    const mapped = mapPostToCommunityItem(post)
    if (mapped) combined.push(mapped)
  }
  for (const story of params.stories) {
    const mapped = mapStoryToCommunityItem(story)
    if (mapped) combined.push(mapped)
  }
  for (const project of params.projects) {
    const mapped = mapProjectToCommunityItem(project)
    if (mapped) combined.push(mapped)
  }

  combined.sort((a, b) => {
    if (b.sortTimestamp !== a.sortTimestamp) {
      return b.sortTimestamp - a.sortTimestamp
    }
    return a.title.localeCompare(b.title, 'vi')
  })

  const filtered = combined.filter((item) => {
    if (activeTermSlug && item.termSlug !== activeTermSlug) {
      return false
    }
    if (activeQuery && !matchesVietnameseSearch(item.searchFields, activeQuery)) {
      return false
    }
    return true
  })

  const paged = paginateListingItems(filtered, {
    page: requestedPage,
    pageSize: params.pageSize ?? COMMUNITY_PAGE_SIZE,
  })

  const pagination = buildListingPagination({
    pathname: '/community/',
    currentPage: paged.currentPage,
    totalPages: paged.totalPages,
    q: activeQuery,
    term: activeTermSlug,
  })

  return {
    items: paged.items,
    totalItems: paged.totalItems,
    activeTermSlug,
    activeTermLabel,
    activeQuery,
    hasActiveFilters: Boolean(activeTermSlug || activeQuery),
    pagination,
  }
}
