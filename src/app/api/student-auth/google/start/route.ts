import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { createStudentAuthJsonResponse, STUDENT_AUTH_NO_STORE_HEADERS } from '@/lib/student-auth'
import { handleGoogleOAuthStartCore } from '@/lib/student-google-oauth'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const url = new URL(request.url)
    const result = await handleGoogleOAuthStartCore({
      payload,
      rawNext: url.searchParams.get('next'),
    })

    if (result.kind === 'not_found') {
      return createStudentAuthJsonResponse({ ok: false, error: 'Không tìm thấy trang.' }, 404)
    }

    const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
    headers.set('Location', result.location)
    headers.append('Set-Cookie', result.stateCookieHeader)

    return new NextResponse(null, {
      status: 302,
      headers,
    })
  } catch {
    return createStudentAuthJsonResponse(
      { ok: false, error: 'Không thể khởi tạo đăng nhập Google lúc này.' },
      500,
    )
  }
}
