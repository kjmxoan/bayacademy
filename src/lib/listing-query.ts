import { parseValidPageParam } from '@/lib/list-query'
import { buildCanonicalUrl } from '@/lib/seo'
import { isValidSlug } from '@/lib/slug'

export const MAX_LISTING_SEARCH_LENGTH = 100

export interface ListingPaginationProps {
  currentPage: number
  totalPages: number
  prevHref: string | null
  nextHref: string | null
}

export interface PaginatedListingResult<T> {
  items: T[]
  totalItems: number
  currentPage: number
  totalPages: number
}

function firstParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function normalizeListingPathname(pathname: string): string {
  const trimmed = pathname.trim()
  if (!trimmed || trimmed === '/') {
    return '/'
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${withLeading.replace(/\/+$/, '')}/`
}

/**
 * Normalizes Vietnamese text for accent-insensitive, case-insensitive server-side search.
 * Mirrors the diacritic stripping used by `slugifyVi` (`đ/Đ -> d`, Unicode NFD strip).
 */
export function normalizeVietnameseSearchText(input: string): string {
  return input
    .trim()
    .replace(/[đĐ]/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/**
 * Matches a search query against one or more candidate text fields without diacritic or case sensitivity.
 * All whitespace-separated tokens in the query must appear in the combined haystack.
 */
export function matchesVietnameseSearch(
  haystacks: readonly (string | null | undefined)[],
  rawQuery: string | null | undefined,
): boolean {
  if (!rawQuery) {
    return true
  }
  const normalizedQuery = normalizeVietnameseSearchText(rawQuery)
  if (!normalizedQuery) {
    return true
  }
  const tokens = normalizedQuery.split(' ').filter((token) => token.length > 0)
  if (tokens.length === 0) {
    return true
  }

  const combined = normalizeVietnameseSearchText(
    haystacks
      .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
      .join(' '),
  )
  if (!combined) {
    return false
  }

  return tokens.every((token) => combined.includes(token))
}

/**
 * Extracts and bounds the `?q=` search parameter (first value, collapsed whitespace, <= 100 chars).
 */
export function sanitizeListingSearchQuery(raw: string | string[] | undefined): string | null {
  const value = firstParam(raw)
  if (!value) {
    return null
  }
  const collapsed = value.replace(/\s+/g, ' ').trim().slice(0, MAX_LISTING_SEARCH_LENGTH)
  return collapsed.length > 0 ? collapsed : null
}

/**
 * Parses the `?page=` parameter safely (bounded integer 1..100, fallback 1).
 */
export function parseListingPageParam(raw: string | string[] | undefined): number {
  return parseValidPageParam(raw) ?? 1
}

/**
 * Slices an item list into a clamped page window (`totalPages >= 1`).
 */
export function paginateListingItems<T>(
  items: readonly T[],
  params: { page: number; pageSize: number },
): PaginatedListingResult<T> {
  const safePageSize = Math.max(1, Math.trunc(params.pageSize))
  const totalItems = items.length
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize))
  const requested = Number.isFinite(params.page) ? Math.trunc(params.page) : 1
  const currentPage = Math.min(Math.max(1, requested), totalPages)
  const startIndex = (currentPage - 1) * safePageSize

  return {
    items: items.slice(startIndex, startIndex + safePageSize),
    totalItems,
    currentPage,
    totalPages,
  }
}

/**
 * Builds a clean listing URL preserving `term`, `q`, optional extra params, and `page > 1`
 * while always omitting empty values and `page=1`.
 */
export function buildListingHref(params: {
  pathname: string
  q?: string | null
  term?: string | null
  termParamKey?: string
  page?: number | null
  extraParams?: Record<string, string | null | undefined>
}): string {
  const basePath = normalizeListingPathname(params.pathname)
  const query = new URLSearchParams()

  const termKey = params.termParamKey?.trim() || 'term'
  const cleanTerm = params.term?.trim() ?? ''
  if (cleanTerm) {
    query.set(termKey, cleanTerm)
  }

  const cleanQ = params.q?.replace(/\s+/g, ' ').trim().slice(0, MAX_LISTING_SEARCH_LENGTH) ?? ''
  if (cleanQ) {
    query.set('q', cleanQ)
  }

  if (params.extraParams) {
    for (const [key, rawVal] of Object.entries(params.extraParams)) {
      const cleanKey = key.trim()
      const cleanVal = rawVal?.trim() ?? ''
      if (cleanKey && cleanVal) {
        query.set(cleanKey, cleanVal)
      }
    }
  }

  if (typeof params.page === 'number' && Number.isInteger(params.page) && params.page > 1) {
    query.set('page', String(params.page))
  }

  const qs = query.toString()
  return qs ? `${basePath}?${qs}` : basePath
}

/**
 * Builds `← Trước` / `Tiếp →` pagination links preserving active `q`, `term`, and extra params.
 */
export function buildListingPagination(params: {
  pathname: string
  currentPage: number
  totalPages: number
  q?: string | null
  term?: string | null
  termParamKey?: string
  extraParams?: Record<string, string | null | undefined>
}): ListingPaginationProps {
  const safeTotal = Math.max(1, Math.trunc(params.totalPages))
  const safeCurrent = Math.min(Math.max(1, Math.trunc(params.currentPage)), safeTotal)

  return {
    currentPage: safeCurrent,
    totalPages: safeTotal,
    prevHref:
      safeCurrent > 1
        ? buildListingHref({
            pathname: params.pathname,
            q: params.q,
            term: params.term,
            termParamKey: params.termParamKey,
            page: safeCurrent - 1,
            extraParams: params.extraParams,
          })
        : null,
    nextHref:
      safeCurrent < safeTotal
        ? buildListingHref({
            pathname: params.pathname,
            q: params.q,
            term: params.term,
            termParamKey: params.termParamKey,
            page: safeCurrent + 1,
            extraParams: params.extraParams,
          })
        : null,
  }
}

/**
 * Builds canonical URL for public listing pages (UI-03):
 * - Preserves valid `?term=<slug>`
 * - Preserves `?page=N` ONLY for `N > 1` (strictly omits `?page=1`)
 * - Always strips `q`, tracking params (`utm_*`, `fbclid`, etc.), and invalid slugs.
 */
export function buildListingCanonicalUrl(params: {
  pathname: string
  term?: string | null
  page?: number | null
  siteUrl?: string | null
}): string {
  const base = buildCanonicalUrl(params.pathname, params.siteUrl)
  const query = new URLSearchParams()

  const cleanTerm = params.term?.trim() ?? ''
  if (cleanTerm && isValidSlug(cleanTerm)) {
    query.set('term', cleanTerm)
  }

  if (typeof params.page === 'number' && Number.isInteger(params.page) && params.page > 1) {
    query.set('page', String(params.page))
  }

  const qs = query.toString()
  return qs ? `${base}?${qs}` : base
}

/**
 * Determines whether a listing page request should emit `noindex`:
 * - Clean canonical index (`/courses/`, `/community/`, `/about/`) -> indexable (`false`)
 * - Clean canonical `?term=<valid>` (optionally with `page >= 2`) -> indexable (`false`)
 * - Search `?q=`, tracking params (`utm_*`, `fbclid`), redundant `?page=1`, secondary facets,
 *   or invalid/unknown params -> `noindex: true` (`true`).
 */
export function shouldNoindexListingPage(params: {
  searchParams?: Record<string, string | string[] | undefined> | null
  validTermSlug: string | null
}): boolean {
  if (!params.searchParams) {
    return false
  }

  for (const [rawKey, rawVal] of Object.entries(params.searchParams)) {
    const values = Array.isArray(rawVal)
      ? rawVal.map((entry) => entry.trim()).filter((entry) => entry.length > 0)
      : typeof rawVal === 'string' && rawVal.trim().length > 0
        ? [rawVal.trim()]
        : []

    if (values.length === 0) {
      continue
    }

    if (values.length > 1) {
      return true
    }

    const key = rawKey.trim()
    const value = values[0]!

    if (key === 'term') {
      if (!params.validTermSlug || value !== params.validTermSlug) {
        return true
      }
      continue
    }

    if (key === 'page') {
      const parsedPage = parseValidPageParam(value)
      if (parsedPage === null || parsedPage <= 1) {
        return true
      }
      continue
    }

    return true
  }

  return false
}
