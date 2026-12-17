import { NextResponse } from 'next/server'
import { z } from 'zod'

import {
  extractClientIp,
  type HeaderLookup,
  SlidingWindowRateLimiter,
} from '@/domain/registration/rate-limit'
import { loadSearchSuggestionsData } from '@/lib/search-data'
import {
  sanitizeSearchQuery,
  SEARCH_SUGGEST_MAX_RESULTS,
  SEARCH_SUGGEST_MIN_LENGTH,
  type SearchSuggestionItem,
} from '@/lib/search-props'

export const SEARCH_SUGGEST_RATE_LIMIT_MAX = 30
export const SEARCH_SUGGEST_RATE_LIMIT_WINDOW_MS = 60 * 1_000

const searchSuggestQuerySchema = z.object({
  q: z.string().max(500).optional(),
})

const defaultSuggestRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: SEARCH_SUGGEST_RATE_LIMIT_MAX,
  windowMs: SEARCH_SUGGEST_RATE_LIMIT_WINDOW_MS,
})

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Robots-Tag': 'noindex, nofollow',
} as const

function toStrictPublicSuggestions(items: readonly SearchSuggestionItem[]): SearchSuggestionItem[] {
  return items.slice(0, SEARCH_SUGGEST_MAX_RESULTS).map((item) => ({
    title: item.title,
    type: item.type,
    typeLabel: item.typeLabel,
    href: item.href,
  }))
}

/**
 * Pure/injectable handler for read-only `GET /api/search/suggest?q=`:
 * - Zod validates query input and trims/clamps to 100 chars
 * - Sliding-window IP rate limit (`30 req / 60s` per IP -> HTTP 429 + `Retry-After`)
 * - Queries `< 2` chars return `[]` immediately without hitting DB
 * - Emits strictly public `{ title, type, typeLabel, href }` fields only (max 6)
 */
export async function handleSearchSuggestRequest(params: {
  requestUrl: string
  headers: HeaderLookup
  rateLimiter?: SlidingWindowRateLimiter
  loadSuggestions?: (query: string) => Promise<SearchSuggestionItem[]>
}): Promise<NextResponse> {
  const limiter = params.rateLimiter ?? defaultSuggestRateLimiter
  const clientIp = extractClientIp(params.headers)
  const limitCheck = limiter.consume(clientIp)

  if (!limitCheck.allowed) {
    const retryAfterSeconds = Math.max(1, Math.ceil(limitCheck.retryAfterMs / 1_000))
    return NextResponse.json(
      {
        error: 'Bạn tìm kiếm quá nhanh. Vui lòng thử lại sau ít giây.',
        suggestions: [],
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          'Retry-After': String(retryAfterSeconds),
        },
      },
    )
  }

  let rawQ: string | undefined
  try {
    const parsedUrl = new URL(params.requestUrl)
    rawQ = parsedUrl.searchParams.get('q') ?? undefined
  } catch {
    return NextResponse.json(
      { query: '', suggestions: [] },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const parsedInput = searchSuggestQuerySchema.safeParse({ q: rawQ })
  if (!parsedInput.success) {
    return NextResponse.json(
      { query: '', suggestions: [] },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const sanitizedQuery = sanitizeSearchQuery(parsedInput.data.q)
  if (!sanitizedQuery || sanitizedQuery.length < SEARCH_SUGGEST_MIN_LENGTH) {
    return NextResponse.json(
      { query: sanitizedQuery ?? '', suggestions: [] },
      { status: 200, headers: NO_STORE_HEADERS },
    )
  }

  const loader = params.loadSuggestions ?? loadSearchSuggestionsData
  const suggestions = toStrictPublicSuggestions(await loader(sanitizedQuery))

  return NextResponse.json(
    {
      query: sanitizedQuery,
      suggestions,
    },
    { status: 200, headers: NO_STORE_HEADERS },
  )
}
