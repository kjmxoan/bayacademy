export interface SameOriginCheckResult {
  ok: boolean
  reason?:
    | 'CROSS_SITE_FETCH_METADATA'
    | 'INVALID_ORIGIN'
    | 'ORIGIN_MISMATCH'
    | 'INVALID_REFERER'
    | 'REFERER_MISMATCH'
    | 'MISSING_ORIGIN_FOR_COOKIE_REQUEST'
}

function tryParseOrigin(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const trimmed = raw.trim()
  if (!trimmed || trimmed.toLowerCase() === 'null') {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null
    }
    return parsed.origin.toLowerCase()
  } catch {
    return null
  }
}

function firstHeaderToken(value: string | null): string | null {
  if (!value) {
    return null
  }
  const first = value.split(',')[0]?.trim()
  return first && first.length > 0 ? first : null
}

function collectAllowedOrigins(
  request: Request,
  env: Record<string, string | undefined>,
): Set<string> {
  const allowed = new Set<string>()

  const requestUrlOrigin = tryParseOrigin(request.url)
  let requestProto: 'http' | 'https' = 'http'
  if (requestUrlOrigin) {
    allowed.add(requestUrlOrigin)
    if (requestUrlOrigin.startsWith('https://')) {
      requestProto = 'https'
    }
  }

  const forwardedProtoRaw = firstHeaderToken(request.headers.get('x-forwarded-proto'))
  const forwardedProto =
    forwardedProtoRaw === 'https' || forwardedProtoRaw === 'http' ? forwardedProtoRaw : requestProto

  const forwardedHost = firstHeaderToken(request.headers.get('x-forwarded-host'))
  if (forwardedHost && !/[/?#@\s]/.test(forwardedHost)) {
    const forwardedOrigin = tryParseOrigin(`${forwardedProto}://${forwardedHost}`)
    if (forwardedOrigin) {
      allowed.add(forwardedOrigin)
    }
  }

  const hostHeader = firstHeaderToken(request.headers.get('host'))
  if (hostHeader && !/[/?#@\s]/.test(hostHeader)) {
    const hostOrigin = tryParseOrigin(`${forwardedProto}://${hostHeader}`)
    if (hostOrigin) {
      allowed.add(hostOrigin)
    }
    const reqProtoOrigin = tryParseOrigin(`${requestProto}://${hostHeader}`)
    if (reqProtoOrigin) {
      allowed.add(reqProtoOrigin)
    }
  }

  const configuredSiteOrigin = tryParseOrigin(env.NEXT_PUBLIC_SITE_URL)
  if (configuredSiteOrigin) {
    allowed.add(configuredSiteOrigin)
  }

  return allowed
}

/**
 * Verifies same-origin / CSRF protection for state-changing Admin API routes (POST/PUT/PATCH/DELETE).
 *
 * - Rejects cross-site Fetch Metadata (`Sec-Fetch-Site` outside `same-origin` / `none`).
 * - Validates `Origin` (or fallback `Referer`) against request URL, Host/X-Forwarded-Host, and `NEXT_PUBLIC_SITE_URL`.
 * - For cookie-authenticated requests (where browsers automatically attach credentials), fails closed if both
 *   `Origin` and `Referer` are absent; non-cookie `Authorization: JWT ...` calls without Origin/Referer are allowed.
 */
export function verifySameOriginRequest(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): SameOriginCheckResult {
  const secFetchSite = request.headers.get('sec-fetch-site')?.trim().toLowerCase()
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, reason: 'CROSS_SITE_FETCH_METADATA' }
  }

  const allowedOrigins = collectAllowedOrigins(request, env)

  const rawOrigin = request.headers.get('origin')
  if (rawOrigin !== null) {
    const parsedOrigin = tryParseOrigin(rawOrigin)
    if (!parsedOrigin) {
      return { ok: false, reason: 'INVALID_ORIGIN' }
    }
    if (!allowedOrigins.has(parsedOrigin)) {
      return { ok: false, reason: 'ORIGIN_MISMATCH' }
    }
    return { ok: true }
  }

  const rawReferer = request.headers.get('referer')
  if (rawReferer !== null) {
    const parsedReferer = tryParseOrigin(rawReferer)
    if (!parsedReferer) {
      return { ok: false, reason: 'INVALID_REFERER' }
    }
    if (!allowedOrigins.has(parsedReferer)) {
      return { ok: false, reason: 'REFERER_MISMATCH' }
    }
    return { ok: true }
  }

  const hasCookie = Boolean(request.headers.get('cookie')?.trim())
  const hasAuthHeader = Boolean(request.headers.get('authorization')?.trim())
  if (hasCookie && !hasAuthHeader) {
    return { ok: false, reason: 'MISSING_ORIGIN_FOR_COOKIE_REQUEST' }
  }

  return { ok: true }
}
