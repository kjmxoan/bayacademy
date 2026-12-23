import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { extractClientIp } from '@/domain/registration'
import { getPublicSiteUrl } from '@/lib/seo'
import { STUDENT_AUTH_NO_STORE_HEADERS } from '@/lib/student-auth'
import { buildGoogleNoticeCookieHeader, buildStudentCookieHeader } from '@/lib/student-auth-cookie'
import {
  buildExpiredGoogleOAuthStateCookieHeader,
  handleGoogleOAuthCallbackCore,
} from '@/lib/student-google-oauth'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  const isProd = process.env.NODE_ENV === 'production'
  const clearTempHeader = buildExpiredGoogleOAuthStateCookieHeader(isProd)

  try {
    const payload = await getPayload({ config })
    const url = new URL(request.url)
    const clientIp = extractClientIp(request.headers)

    const result = await handleGoogleOAuthCallbackCore({
      payload,
      query: url.searchParams,
      cookieHeader: request.headers.get('cookie'),
      clientIp,
    })

    if (result.kind === 'not_found') {
      const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
      if (result.clearTempCookie) {
        headers.append('Set-Cookie', clearTempHeader)
      }
      return NextResponse.json(
        { ok: false, error: 'Không tìm thấy trang.' },
        { status: 404, headers },
      )
    }

    if (result.kind === 'rate_limited') {
      const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
      if (result.clearTempCookie) {
        headers.append('Set-Cookie', clearTempHeader)
      }
      return NextResponse.json(
        { ok: false, error: 'Bạn thao tác quá nhanh. Vui lòng thử lại sau vài phút.' },
        { status: 429, headers },
      )
    }

    const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
    headers.set('Location', result.location)
    if (result.clearTempCookie) {
      headers.append('Set-Cookie', clearTempHeader)
    }
    if (result.studentToken) {
      headers.append('Set-Cookie', buildStudentCookieHeader(result.studentToken))
    }
    if (result.setSecurityNoticeCookie) {
      headers.append('Set-Cookie', buildGoogleNoticeCookieHeader(isProd))
    }

    return new NextResponse(null, {
      status: 302,
      headers,
    })
  } catch {
    const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
    headers.set('Location', `${getPublicSiteUrl()}/login/?google=error`)
    headers.append('Set-Cookie', clearTempHeader)
    return new NextResponse(null, {
      status: 302,
      headers,
    })
  }
}
