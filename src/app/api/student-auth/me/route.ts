import { getPayload } from 'payload'

import { createStudentAuthJsonResponse, loadStudentAccountSettings } from '@/lib/student-auth'
import {
  getAuthenticatedStudentFromHeaders,
  toStudentPublicProfile,
} from '@/lib/student-auth-cookie'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function GET(request: Request): Promise<Response> {
  try {
    const payload = await getPayload({ config })
    const { accountsEnabled } = await loadStudentAccountSettings(payload)
    if (!accountsEnabled) {
      return createStudentAuthJsonResponse({ accountsEnabled: false, student: null }, 200)
    }

    const student = await getAuthenticatedStudentFromHeaders(payload, request.headers)
    if (!student) {
      return createStudentAuthJsonResponse({ accountsEnabled: true, student: null }, 200)
    }

    return createStudentAuthJsonResponse(
      {
        accountsEnabled: true,
        student: toStudentPublicProfile(student),
      },
      200,
    )
  } catch {
    return createStudentAuthJsonResponse({ accountsEnabled: false, student: null }, 200)
  }
}
