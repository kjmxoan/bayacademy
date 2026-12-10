import { type NextRequest, NextResponse } from 'next/server'

import { getTrailingSlashRedirectPath, isTrailingSlashExcludedPath } from '@/domain/redirects'
import { lookupRedirectInDb } from '@/lib/redirects-db'

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  // Never intercept /admin, /api, /_next, /preview, /.well-known, or file paths (.xml, .txt, .png, ...)
  if (isTrailingSlashExcludedPath(pathname)) {
    return NextResponse.next()
  }

  // 1. Check active CMS redirects FIRST (E1-02 / E2-04).
  // lookupRedirectInDb normalizes both `/courses/old` and `/courses/old/` and resolves
  // straight to the canonical trailing-slash target so old slugs ALWAYS redirect in 1 single hop
  // (never 308 -> 301).
  const match = await lookupRedirectInDb(pathname)
  if (match) {
    const destinationUrl = match.destination.startsWith('/')
      ? new URL(match.destination, request.url)
      : new URL(match.destination)

    return NextResponse.redirect(destinationUrl, { status: match.statusCode })
  }

  // 2. Enforce canonical trailing slash for public GET/HEAD pages in 1 single 308 hop
  // while preserving query strings (utm_source, filter params, etc.).
  // NOTE: Build from standard `new URL(request.url)` rather than `request.nextUrl.clone()`,
  // because `NextURL` caches its initial `trailingSlash: false` flag and strips `/` back off
  // during serialization even after `.pathname` is updated.
  if (request.method === 'GET' || request.method === 'HEAD') {
    const canonicalPathname = getTrailingSlashRedirectPath(pathname)
    if (canonicalPathname) {
      const targetUrl = new URL(request.url)
      targetUrl.pathname = canonicalPathname
      return NextResponse.redirect(targetUrl, { status: 308 })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    // Run on public routes only; exclude /admin, /api, /_next, /preview, /.well-known,
    // and requests whose last segment has a file extension (.xml, .txt, .png, .ico, ...).
    '/((?!admin(?:/|$)|api(?:/|$)|_next(?:/|$)|preview(?:/|$)|\\.well-known(?:/|$)|.*\\.[^/]+$).+)',
  ],
}
