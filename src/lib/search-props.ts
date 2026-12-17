import type { ListingCardItem } from '@/components/listing'
import {
  buildListingHref,
  buildListingPagination,
  type ListingPaginationProps,
  matchesVietnameseSearch,
  MAX_LISTING_SEARCH_LENGTH,
  normalizeVietnameseSearchText,
  paginateListingItems,
  parseListingPageParam,
  sanitizeListingSearchQuery,
} from '@/lib/listing-query'
import { extractMediaAsset, extractVideoFacadeItems, type MediaAssetProps } from '@/lib/media-asset'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import { extractRelationId } from '@/lib/seo'
import { formatVnDate, toDate } from '@/lib/time'

export const SEARCH_PAGE_SIZE = 6
export const SEARCH_MAX_QUERY_LENGTH = MAX_LISTING_SEARCH_LENGTH
export const SEARCH_SUGGEST_MIN_LENGTH = 2
export const SEARCH_SUGGEST_MAX_RESULTS = 6

export const SEARCH_CONTENT_TYPES = ['khoa-hoc', 'bai-viet', 'du-an', 'cau-chuyen'] as const
export type SearchContentType = (typeof SEARCH_CONTENT_TYPES)[number]

export const SEARCH_TYPE_LABELS: Record<SearchContentType, string> = {
  'khoa-hoc': 'Khóa học',
  'bai-viet': 'Bài viết',
  'du-an': 'Dự án',
  'cau-chuyen': 'Câu chuyện',
}

const SEARCH_TYPE_SET = new Set<string>(SEARCH_CONTENT_TYPES)

export interface SearchResultItem extends ListingCardItem {
  contentType: SearchContentType
  sortTimestamp: number
  searchFields: string[]
}

/**
 * Strictly public suggestion payload returned by `GET /api/search/suggest`.
 * Contains ONLY title, type, typeLabel, and href — zero internal IDs or PII.
 */
export interface SearchSuggestionItem {
  title: string
  type: SearchContentType
  typeLabel: string
  href: string
}

export interface SearchTabOption {
  value: SearchContentType | null
  label: string
  count: number
  href: string
  active: boolean
}

export type SearchTypeCounts = Record<'all' | SearchContentType, number>

export interface SearchContentDataset {
  courses: readonly Record<string, unknown>[]
  posts: readonly Record<string, unknown>[]
  projects: readonly Record<string, unknown>[]
  stories: readonly Record<string, unknown>[]
}

export interface SearchPageResult {
  query: string | null
  activeType: SearchContentType | null
  items: SearchResultItem[]
  totalMatchingAll: number
  totalMatchingActive: number
  counts: SearchTypeCounts
  tabs: SearchTabOption[]
  pagination: ListingPaginationProps
}

export interface ExecutedSiteSearchResult extends SearchPageResult {
  popularKeywords: string[]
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
      // Try next timestamp candidate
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
  return videos[0]?.poster ?? null
}

export function sanitizeSearchQuery(raw: string | string[] | undefined): string | null {
  return sanitizeListingSearchQuery(raw)
}

export function parseSearchTypeParam(raw: string | string[] | undefined): SearchContentType | null {
  const value = firstParam(raw)
  if (value && SEARCH_TYPE_SET.has(value)) {
    return value as SearchContentType
  }
  return null
}

export function buildSearchHref(params: {
  q?: string | null
  type?: SearchContentType | null
  page?: number | null
}): string {
  return buildListingHref({
    pathname: '/search/',
    q: params.q,
    extraParams: params.type ? { type: params.type } : undefined,
    page: params.page,
  })
}

export function mapCourseToSearchItem(doc: Record<string, unknown>): SearchResultItem | null {
  if (doc._status !== 'published') {
    return null
  }
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const summary = cleanString(doc.summary) || extractPlainTextFromLexical(doc.overview, 160) || null
  const termNames = extractVisibleTermNames(doc.terms)
  const durationLabel = cleanString(doc.durationLabel)
  const { timestamp } = parseTimestampAndLabel([doc.updatedAt, doc.createdAt])

  return {
    id: `course-${String(doc.id ?? slug)}`,
    contentType: 'khoa-hoc',
    title,
    href: `/courses/${slug}/`,
    categoryLabel: SEARCH_TYPE_LABELS['khoa-hoc'],
    summary,
    meta: termNames[0] ?? durationLabel,
    subMeta: durationLabel && termNames[0] ? `Thời lượng: ${durationLabel}` : null,
    image: extractMediaAsset(doc.heroImage, 'card'),
    ctaLabel: 'Xem khóa học →',
    sortTimestamp: timestamp,
    searchFields: [title, summary ?? '', durationLabel ?? '', ...termNames].filter(Boolean),
  }
}

export function mapPostToSearchItem(doc: Record<string, unknown>): SearchResultItem | null {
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
    contentType: 'bai-viet',
    title,
    href: `/blog/${slug}/`,
    categoryLabel: SEARCH_TYPE_LABELS['bai-viet'],
    summary,
    meta: dateLabel,
    subMeta: authorName ? `Tác giả: ${authorName}` : null,
    image: extractMediaAsset(doc.cover, 'card'),
    ctaLabel: 'Đọc bài viết →',
    sortTimestamp: timestamp,
    searchFields: [title, summary ?? '', authorName ?? '', ...termNames].filter(Boolean),
  }
}

export function mapProjectToSearchItem(doc: Record<string, unknown>): SearchResultItem | null {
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
    contentType: 'du-an',
    title,
    href: `/projects/${slug}/`,
    categoryLabel: SEARCH_TYPE_LABELS['du-an'],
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
 * Strictly requires `_status === 'published'` and `consentConfirmed === true`,
 * links directly to `/student-stories/<slug>/`, and NEVER reads `studentPhone` or `consentNote`.
 */
export function mapStoryToSearchItem(doc: Record<string, unknown>): SearchResultItem | null {
  if (doc._status !== 'published' || doc.consentConfirmed !== true) {
    return null
  }
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const courseObj =
    doc.course && typeof doc.course === 'object' ? (doc.course as Record<string, unknown>) : null
  const courseTitle = courseObj ? cleanString(courseObj.title) : null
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
    id: `story-${String(doc.id ?? slug)}`,
    contentType: 'cau-chuyen',
    title,
    href: `/student-stories/${slug}/`,
    categoryLabel: SEARCH_TYPE_LABELS['cau-chuyen'],
    summary,
    meta: dateLabel,
    subMeta: subMetaParts.length > 0 ? subMetaParts.join(' · ') : null,
    image: extractStoryImage(doc),
    ctaLabel: 'Đọc câu chuyện →',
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

function collectPublishedSearchItems(dataset: SearchContentDataset): SearchResultItem[] {
  const all: SearchResultItem[] = []
  for (const doc of dataset.courses) {
    const mapped = mapCourseToSearchItem(doc)
    if (mapped) all.push(mapped)
  }
  for (const doc of dataset.posts) {
    const mapped = mapPostToSearchItem(doc)
    if (mapped) all.push(mapped)
  }
  for (const doc of dataset.projects) {
    const mapped = mapProjectToSearchItem(doc)
    if (mapped) all.push(mapped)
  }
  for (const doc of dataset.stories) {
    const mapped = mapStoryToSearchItem(doc)
    if (mapped) all.push(mapped)
  }
  return all
}

function computeTitleRelevanceScore(title: string, normalizedQuery: string): number {
  const normalizedTitle = normalizeVietnameseSearchText(title)
  if (!normalizedTitle || !normalizedQuery) {
    return 0
  }
  if (normalizedTitle === normalizedQuery) {
    return 4
  }
  if (normalizedTitle.startsWith(normalizedQuery)) {
    return 3
  }
  if (normalizedTitle.includes(normalizedQuery)) {
    return 2
  }
  const tokens = normalizedQuery.split(' ').filter(Boolean)
  if (tokens.length > 0 && tokens.every((token) => normalizedTitle.includes(token))) {
    return 1
  }
  return 0
}

function sortMatchedSearchItems(items: SearchResultItem[], query: string): SearchResultItem[] {
  const normalizedQuery = normalizeVietnameseSearchText(query)
  const typePriority: Record<SearchContentType, number> = {
    'khoa-hoc': 4,
    'bai-viet': 3,
    'du-an': 2,
    'cau-chuyen': 1,
  }

  return [...items].sort((a, b) => {
    const scoreA = computeTitleRelevanceScore(a.title, normalizedQuery)
    const scoreB = computeTitleRelevanceScore(b.title, normalizedQuery)
    if (scoreB !== scoreA) {
      return scoreB - scoreA
    }
    if (b.sortTimestamp !== a.sortTimestamp) {
      return b.sortTimestamp - a.sortTimestamp
    }
    if (typePriority[b.contentType] !== typePriority[a.contentType]) {
      return typePriority[b.contentType] - typePriority[a.contentType]
    }
    return a.title.localeCompare(b.title, 'vi')
  })
}

export function createEmptySearchCounts(): SearchTypeCounts {
  return {
    all: 0,
    'khoa-hoc': 0,
    'bai-viet': 0,
    'du-an': 0,
    'cau-chuyen': 0,
  }
}

export function buildSearchTabs(params: {
  query: string | null
  activeType: SearchContentType | null
  counts: SearchTypeCounts
}): SearchTabOption[] {
  const tabs: SearchTabOption[] = [
    {
      value: null,
      label: 'Tất cả',
      count: params.counts.all,
      href: buildSearchHref({ q: params.query, type: null }),
      active: params.activeType === null,
    },
  ]

  for (const contentType of SEARCH_CONTENT_TYPES) {
    tabs.push({
      value: contentType,
      label: SEARCH_TYPE_LABELS[contentType],
      count: params.counts[contentType],
      href: buildSearchHref({ q: params.query, type: contentType }),
      active: params.activeType === contentType,
    })
  }

  return tabs
}

export function createEmptySearchPageResult(
  activeType: SearchContentType | null = null,
): SearchPageResult {
  const counts = createEmptySearchCounts()
  return {
    query: null,
    activeType,
    items: [],
    totalMatchingAll: 0,
    totalMatchingActive: 0,
    counts,
    tabs: buildSearchTabs({ query: null, activeType, counts }),
    pagination: buildListingPagination({
      pathname: '/search/',
      currentPage: 1,
      totalPages: 1,
    }),
  }
}

/**
 * Pure UI-05 site-wide search engine across courses, posts, projects, and consented student stories.
 */
export function buildSearchResult(
  params: SearchContentDataset & {
    searchParams: Record<string, string | string[] | undefined>
    pageSize?: number
  },
): SearchPageResult {
  const query = sanitizeSearchQuery(params.searchParams.q)
  const activeType = parseSearchTypeParam(params.searchParams.type)
  const requestedPage = parseListingPageParam(params.searchParams.page)

  if (!query) {
    return createEmptySearchPageResult(activeType)
  }

  const allItems = collectPublishedSearchItems(params)
  const matched = sortMatchedSearchItems(
    allItems.filter((item) => matchesVietnameseSearch(item.searchFields, query)),
    query,
  )

  const counts = createEmptySearchCounts()
  for (const item of matched) {
    counts.all += 1
    counts[item.contentType] += 1
  }

  const filteredByType = activeType
    ? matched.filter((item) => item.contentType === activeType)
    : matched

  const paged = paginateListingItems(filteredByType, {
    page: requestedPage,
    pageSize: params.pageSize ?? SEARCH_PAGE_SIZE,
  })

  const pagination = buildListingPagination({
    pathname: '/search/',
    currentPage: paged.currentPage,
    totalPages: paged.totalPages,
    q: query,
    extraParams: activeType ? { type: activeType } : undefined,
  })

  return {
    query,
    activeType,
    items: paged.items,
    totalMatchingAll: counts.all,
    totalMatchingActive: paged.totalItems,
    counts,
    tabs: buildSearchTabs({ query, activeType, counts }),
    pagination,
  }
}

/**
 * Coordinates empty-query short-circuiting so an empty/whitespace `?q=` NEVER queries content collections.
 */
export async function executeSiteSearch(params: {
  searchParams: Record<string, string | string[] | undefined>
  loadContentDataset: () => Promise<SearchContentDataset>
  loadPopularKeywords: () => Promise<string[]>
  pageSize?: number
}): Promise<ExecutedSiteSearchResult> {
  const query = sanitizeSearchQuery(params.searchParams.q)
  const activeType = parseSearchTypeParam(params.searchParams.type)

  if (!query) {
    const popularKeywords = await params.loadPopularKeywords()
    return {
      ...createEmptySearchPageResult(activeType),
      popularKeywords,
    }
  }

  const dataset = await params.loadContentDataset()
  const result = buildSearchResult({
    ...dataset,
    searchParams: params.searchParams,
    pageSize: params.pageSize,
  })

  return {
    ...result,
    popularKeywords: [],
  }
}

/**
 * Pure suggestion builder for `GET /api/search/suggest`:
 * - Requires at least 2 sanitized characters
 * - Returns at most 6 strictly public `{ title, type, typeLabel, href }` items.
 */
export function buildSearchSuggestions(
  params: SearchContentDataset & {
    rawQuery: string | string[] | undefined
    limit?: number
  },
): SearchSuggestionItem[] {
  const query = sanitizeSearchQuery(params.rawQuery)
  if (!query || query.length < SEARCH_SUGGEST_MIN_LENGTH) {
    return []
  }

  const maxResults = Math.max(1, Math.min(params.limit ?? SEARCH_SUGGEST_MAX_RESULTS, 6))
  const allItems = collectPublishedSearchItems(params)
  const matched = sortMatchedSearchItems(
    allItems.filter((item) => matchesVietnameseSearch(item.searchFields, query)),
    query,
  )

  return matched.slice(0, maxResults).map((item) => ({
    title: item.title,
    type: item.contentType,
    typeLabel: SEARCH_TYPE_LABELS[item.contentType],
    href: item.href,
  }))
}

/**
 * Dynamically extracts popular search keywords from visible CMS course group terms (zero hard-coding).
 */
export function extractPopularSearchKeywords(params: {
  vocabularies: readonly Record<string, unknown>[]
  terms: readonly Record<string, unknown>[]
  limit?: number
}): string[] {
  const maxKeywords = Math.max(1, params.limit ?? 6)
  const courseVocabIds = new Set<string>()

  for (const vocab of params.vocabularies) {
    if (vocab.visible === false) {
      continue
    }
    const appliesTo = vocab.appliesTo
    if (Array.isArray(appliesTo) && appliesTo.includes('courses')) {
      const id = extractRelationId(vocab)
      if (id !== undefined) {
        courseVocabIds.add(String(id))
      }
    }
  }

  if (courseVocabIds.size === 0) {
    return []
  }

  const visibleCourseTerms = params.terms
    .filter((term) => {
      if (term.visible === false) {
        return false
      }
      const vocabId = extractRelationId(term.vocabulary)
      return vocabId !== undefined && courseVocabIds.has(String(vocabId))
    })
    .sort((a, b) => {
      const orderA = typeof a.order === 'number' ? a.order : 999
      const orderB = typeof b.order === 'number' ? b.order : 999
      return orderA - orderB
    })

  const rootTerms = visibleCourseTerms.filter(
    (term) => extractRelationId(term.parent) === undefined,
  )
  const candidates = rootTerms.length > 0 ? rootTerms : visibleCourseTerms

  const seen = new Set<string>()
  const keywords: string[] = []
  for (const term of candidates) {
    const name = cleanString(term.name)
    if (!name) {
      continue
    }
    const key = normalizeVietnameseSearchText(name)
    if (!key || seen.has(key)) {
      continue
    }
    seen.add(key)
    keywords.push(name)
    if (keywords.length >= maxKeywords) {
      break
    }
  }

  return keywords
}
