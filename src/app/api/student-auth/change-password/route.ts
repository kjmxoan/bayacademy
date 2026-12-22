import { getPayload } from 'payload'

import type { StudentPasswordChangeInput } from '@/domain/student/validation'
import { changeStudentPasswordCore, createStudentAuthJsonResponse } from '@/lib/student-auth'
import { getAuthenticatedStudentFromHeaders } from '@/lib/student-auth-cookie'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function POST(request: Request): Promise<Response> {
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return createStudentAuthJsonResponse({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, 400)
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return createStudentAuthJsonResponse({ ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' }, 400)
  }

  try {
    const payload = await getPayload({ config })
    const student = await getAuthenticatedStudentFromHeaders(payload, request.headers)
    if (!student) {
      return createStudentAuthJsonResponse(
        { ok: false, error: 'Vui lòng đăng nhập để đổi mật khẩu.' },
        401,
      )
    }

    const result = await changeStudentPasswordCore({
      payload,
      student,
      input: rawBody as StudentPasswordChangeInput,
    })

    if (!result.ok) {
      return createStudentAuthJsonResponse(
        {
          ok: false,
          error: result.error,
          ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}),
        },
        result.statusCode,
      )
    }

    return createStudentAuthJsonResponse(
      {
        ok: true,
        message: result.message,
      },
      result.statusCode,
      result.token ? { setToken: result.token } : undefined,
    )
  } catch {
    return createStudentAuthJsonResponse(
      { ok: false, error: 'Không thể đổi mật khẩu lúc này. Vui lòng thử lại.' },
      500,
    )
  }
}
