import { type NextRequest, NextResponse } from 'next/server'

import { lookupRedirectInDb } from '@/lib/redirects-db'

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const match = await lookupRedirectInDb(request.nextUrl.pathname)
  if (!match) {
    return NextResponse.next()
  }

  const destinationUrl = match.destination.startsWith('/')
    ? new URL(match.destination, request.url)
    : new URL(match.destination)

  return NextResponse.redirect(destinationUrl, { status: match.statusCode })
}

export const config = {
  matcher: [
    '/courses/:path*',
    '/projects/:path*',
    '/blog/:path*',
    '/service/:path*',
    '/p/:path*',
    '/team/:path*',
    '/student-stories/:path*',
  ],
}
