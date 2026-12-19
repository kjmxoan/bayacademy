export const MAX_LISTING_SEARCH_LENGTH = 100

function normalizeListingPathname(pathname: string): string {
  const trimmed = pathname.trim()
  if (!trimmed || trimmed === '/') {
    return '/'
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${withLeading.replace(/\/+$/, '')}/`
}

/**
 * Builds a clean listing URL preserving `term`, `q`, optional extra params, and `page > 1`
 * while always omitting empty values and `page=1`.
 *
 * Kept dependency-free so client components (`ListingFilterForm`, `SearchOverlay`) never
 * transitively bundle server-side domain or CMS helpers.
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
