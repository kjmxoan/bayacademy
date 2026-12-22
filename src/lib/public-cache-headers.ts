/**
 * Short-term shared-cache (Cloudflare / CDN) policy for anonymous public pages (UX-05).
 *
 * - `[slug]` detail pages use native Next.js ISR (`export const revalidate = 60` + `expireTime: 360`
 *   in `next.config.ts`), which emits `Cache-Control: s-maxage=60, stale-while-revalidate=300`
 *   automatically, supports on-demand invalidation via `revalidatePublicCache`, and automatically
 *   falls back to `private, no-cache, no-store` whenever Draft Mode (`__prerender_bypass`) is active.
 * - Clean canonical index pages (`/`, `/courses/`, `/projects/`, `/blog/`) stay runtime-rendered
 *   so Docker/CI builds never prerender empty data without PostgreSQL and listing pages can serve
 *   query-string filters, while being backed by `unstable_cache` (tags + `revalidatePublicCache`)
 *   and emitting `PUBLIC_INDEX_CACHE_CONTROL` for clean anonymous HTML `GET`/`HEAD` requests.
 */
export const PUBLIC_ISR_REVALIDATE_SECONDS = 60
export const PUBLIC_ISR_EXPIRE_SECONDS = 360

export const PUBLIC_INDEX_CACHE_CONTROL =
  'public, max-age=0, s-maxage=60, stale-while-revalidate=300'

export const NO_STORE_CACHE_CONTROL = 'no-store, private'

export const RSC_NO_STORE_CACHE_CONTROL = 'private, no-cache, no-store, max-age=0, must-revalidate'

export const CACHEABLE_PUBLIC_INDEX_PATHS: ReadonlySet<string> = new Set([
  '/',
  '/courses/',
  '/projects/',
  '/blog/',
  '/community/',
  '/about/',
  '/contact/',
])

const RSC_OR_ACTION_HEADERS = [
  'rsc',
  'next-router-prefetch',
  'next-router-state-tree',
  'next-router-segment-prefetch',
  'next-url',
  'next-action',
] as const

const BYPASS_COOKIE_NAMES = [
  '__prerender_bypass',
  '__next_preview_data',
  'payload-token',
  'bay-student-token',
] as const

export interface ProxyCacheControlRequestLike {
  method: string
  nextUrl: {
    pathname: string
    search: string
  }
  headers: {
    get: (name: string) => string | null
  }
  cookies?: {
    has?: (name: string) => boolean
    get?: (name: string) => { value: string } | undefined
  }
}

export function isCacheablePublicIndexPath(pathname: string): boolean {
  return CACHEABLE_PUBLIC_INDEX_PATHS.has(pathname)
}

function hasBypassOrAuthCookie(request: ProxyCacheControlRequestLike): boolean {
  for (const name of BYPASS_COOKIE_NAMES) {
    if (request.cookies?.has?.(name)) {
      return true
    }
    if (request.cookies?.get?.(name)?.value) {
      return true
    }
  }

  const rawCookieHeader = request.headers.get('cookie')
  if (!rawCookieHeader) {
    return false
  }

  for (const part of rawCookieHeader.split(';')) {
    const eqIndex = part.indexOf('=')
    const key = (eqIndex >= 0 ? part.slice(0, eqIndex) : part).trim()
    if ((BYPASS_COOKIE_NAMES as readonly string[]).includes(key)) {
      return true
    }
  }

  return false
}

/**
 * Detects Next.js App Router Flight / RSC prefetch / client fetch requests.
 * Note: Next.js 16 strips `FLIGHT_HEADERS` (`rsc`, `next-router-prefetch`, etc.) and `?_rsc=`
 * before invoking `src/proxy.ts`, so we ALSO check `next-url`, `Accept: text/x-component`, and
 * `Sec-Fetch-Dest: empty` (all browser `fetch()` RSC prefetches send `Sec-Fetch-Dest: empty`,
 * while HTML document navigations send `Sec-Fetch-Dest: document` and curl/CDN bots omit it).
 */
export function isClientRscOrPrefetchRequest(request: ProxyCacheControlRequestLike): boolean {
  for (const headerName of RSC_OR_ACTION_HEADERS) {
    if (request.headers.get(headerName) !== null) {
      return true
    }
  }

  const secFetchDest = request.headers.get('sec-fetch-dest')?.trim().toLowerCase()
  if (secFetchDest === 'empty') {
    return true
  }

  const accept = request.headers.get('accept')?.toLowerCase() ?? ''
  if (accept.includes('text/x-component')) {
    return true
  }

  return false
}

/**
 * Returns the short-term CDN `Cache-Control` header ONLY for clean, anonymous, non-RSC HTML
 * `GET`/`HEAD` requests to canonical public index pages (`/`, `/courses/`, `/projects/`, `/blog/`).
 *
 * Returns `null` (preserving Next.js's own header) for:
 * - Any query-string request (`?linh-vuc=...`, `?page=2`, etc.) -> stays dynamic `no-store`
 * - Any `[slug]` detail route -> handled natively by Next.js ISR (`s-maxage=60, stale-while-revalidate=300`)
 * - Any Next.js RSC/Flight/prefetch or Server Action request -> avoids CDN HTML/RSC collisions
 * - Any Draft Mode (`__prerender_bypass`) or authenticated admin (`payload-token`) request -> stays `no-store`
 * - Any non-GET/HEAD method (`POST`, `PUT`, `DELETE`, ...)
 */
export function resolveProxyPublicCacheControl(
  request: ProxyCacheControlRequestLike,
): string | null {
  const method = request.method.toUpperCase()
  if (method !== 'GET' && method !== 'HEAD') {
    return null
  }

  if (!isCacheablePublicIndexPath(request.nextUrl.pathname)) {
    return null
  }

  if (request.nextUrl.search && request.nextUrl.search.length > 0) {
    return null
  }

  if (request.headers.get('authorization') !== null) {
    return null
  }

  if (isClientRscOrPrefetchRequest(request)) {
    return null
  }

  if (hasBypassOrAuthCookie(request)) {
    return null
  }

  return PUBLIC_INDEX_CACHE_CONTROL
}

/**
 * Resolves the `Cache-Control` header `src/proxy.ts` should attach on a pass-through public response:
 * - For Next.js RSC / client prefetch requests (`Sec-Fetch-Dest: empty`, `next-url`, etc.):
 *   forces `private, no-cache, no-store, max-age=0, must-revalidate` so Cloudflare never caches
 *   internal `text/x-component` payloads and browsers rely on Next.js's in-memory Router Cache.
 * - For clean anonymous HTML `GET`/`HEAD` index pages (`/`, `/courses/`, `/projects/`, `/blog/`):
 *   returns `PUBLIC_INDEX_CACHE_CONTROL`.
 * - Otherwise returns `null` so Next.js emits native ISR (`s-maxage=60, stale-while-revalidate=300`)
 *   on `[slug]` pages and `no-store` on query-filtered / Draft Mode / error responses.
 */
export function resolveProxyCacheControl(request: ProxyCacheControlRequestLike): string | null {
  if (isClientRscOrPrefetchRequest(request)) {
    return RSC_NO_STORE_CACHE_CONTROL
  }

  return resolveProxyPublicCacheControl(request)
}
