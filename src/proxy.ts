import { type NextRequest, NextResponse } from 'next/server'

import { getTrailingSlashRedirectPath, isTrailingSlashExcludedPath } from '@/domain/redirects'
import { GOOGLE_NOTICE_COOKIE_NAME } from '@/domain/student/shared'
import { isPolicyAliasPath } from '@/lib/policy-routes'
import { resolveProxyCacheControl } from '@/lib/public-cache-headers'
import { lookupRedirectInDb } from '@/lib/redirects-db'
import { getRobotsTagHeaderValue } from '@/lib/site-env'
import { buildExpiredGoogleNoticeCookieHeader } from '@/lib/student-auth-cookie'

function applyStagingRobotsHeader(
  response: NextResponse,
  env: Record<string, string | undefined> = process.env,
): NextResponse {
  const robotsTag = getRobotsTagHeaderValue(env)
  if (robotsTag) {
    response.headers.set('X-Robots-Tag', robotsTag)
  }
  return response
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  // Attach X-Robots-Tag on /sitemap.xml when SITE_ENV !== 'production' (never redirect it).
  if (pathname === '/sitemap.xml') {
    return applyStagingRobotsHeader(NextResponse.next())
  }

  // Never intercept /admin, /api, /_next, /preview, /.well-known, or other file paths (.txt, .png, ...)
  if (pathname !== '/' && isTrailingSlashExcludedPath(pathname)) {
    return NextResponse.next()
  }

  if (pathname !== '/') {
    // 1. Check active CMS redirects FIRST (E1-02 / E2-04).
    // lookupRedirectInDb normalizes both `/courses/old` and `/courses/old/` and resolves
    // straight to the canonical trailing-slash target so old slugs ALWAYS redirect in 1 single hop
    // (never 308 -> 301).
    const match = await lookupRedirectInDb(pathname)
    if (match) {
      const destinationUrl = match.destination.startsWith('/')
        ? new URL(match.destination, request.url)
        : new URL(match.destination)

      return applyStagingRobotsHeader(
        NextResponse.redirect(destinationUrl, { status: match.statusCode }),
      )
    }

    // 2. Enforce canonical trailing slash for public GET/HEAD pages in 1 single 308 hop
    // while preserving query strings (utm_source, filter params, etc.).
    // Legacy `/content/[slug]` redirect route resolves directly in 1 hop (308 to canonical detail or 404).
    // NOTE: Build from standard `new URL(request.url)` rather than `request.nextUrl.clone()`,
    // because `NextURL` caches its initial `trailingSlash: false` flag and strips `/` back off
    // during serialization even after `.pathname` is updated.
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      !pathname.startsWith('/content/') &&
      !isPolicyAliasPath(pathname)
    ) {
      const canonicalPathname = getTrailingSlashRedirectPath(pathname)
      if (canonicalPathname) {
        const targetUrl = new URL(request.url)
        targetUrl.pathname = canonicalPathname
        return applyStagingRobotsHeader(NextResponse.redirect(targetUrl, { status: 308 }))
      }
    }
  }

  const response = applyStagingRobotsHeader(NextResponse.next())

  if (pathname === '/search' || pathname === '/search/') {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  }

  if (
    pathname === '/login' ||
    pathname === '/login/' ||
    pathname === '/register' ||
    pathname === '/register/' ||
    pathname === '/account' ||
    pathname === '/account/'
  ) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow')
    response.headers.set('Cache-Control', 'no-store, private')
    if (
      (pathname === '/account' || pathname === '/account/') &&
      request.cookies.get(GOOGLE_NOTICE_COOKIE_NAME)
    ) {
      response.headers.append('Set-Cookie', buildExpiredGoogleNoticeCookieHeader())
    }
    return response
  }

  const cacheControl = resolveProxyCacheControl(request)
  if (cacheControl) {
    response.headers.set('Cache-Control', cacheControl)
  }

  return response
}

export const config = {
  matcher: [
    '/',
    '/sitemap.xml',
    // Run on public routes only; exclude /admin, /api, /_next, /preview, /.well-known,
    // and requests whose last segment has a file extension (.xml, .txt, .png, .ico, ...).
    '/((?!admin(?:/|$)|api(?:/|$)|_next(?:/|$)|preview(?:/|$)|\\.well-known(?:/|$)|.*\\.[^/]+$).+)',
  ],
}
