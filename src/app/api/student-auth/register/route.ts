import { getPayload } from 'payload'

import { extractClientIp } from '@/domain/registration'
import type { StudentRegisterInput } from '@/domain/student/validation'
import { createStudentAuthJsonResponse, registerStudentCore } from '@/lib/student-auth'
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
    const clientIp = extractClientIp(request.headers)
    const result = await registerStudentCore({
      payload,
      input: rawBody as StudentRegisterInput,
      clientIp,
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
        student: result.student,
      },
      result.statusCode,
      { setToken: result.token },
    )
  } catch {
    return createStudentAuthJsonResponse(
      {
        ok: false,
        error: 'Không thể tạo tài khoản lúc này. Vui lòng thử lại sau ít phút.',
      },
      500,
    )
  }
}
