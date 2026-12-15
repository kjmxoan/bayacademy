import { draftMode } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'

import { NO_STORE_CACHE_CONTROL } from '@/lib/public-cache-headers'

export const dynamic = 'force-dynamic'

function resolveSafeRedirectPath(raw: string | null): string {
  if (!raw) {
    return '/'
  }
  const trimmed = raw.trim()
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed
  }
  return '/'
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const draft = await draftMode()
  draft.disable()

  const target = resolveSafeRedirectPath(request.nextUrl.searchParams.get('redirect'))
  return NextResponse.redirect(new URL(target, request.url), {
    status: 307,
    headers: {
      'Cache-Control': NO_STORE_CACHE_CONTROL,
    },
  })
}
