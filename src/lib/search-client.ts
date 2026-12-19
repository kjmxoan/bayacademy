import { buildListingHref, MAX_LISTING_SEARCH_LENGTH } from '@/lib/listing-href'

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
