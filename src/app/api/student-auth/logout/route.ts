import { getPayload } from 'payload'

import { createStudentAuthJsonResponse, revokeStudentSessionFromHeaders } from '@/lib/student-auth'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function POST(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    await revokeStudentSessionFromHeaders(payload, request.headers)
  } catch {
    // Always clear student cookie even if session lookup fails
  }

  return createStudentAuthJsonResponse({ ok: true }, 200, { clearCookie: true })
}
