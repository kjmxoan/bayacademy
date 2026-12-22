'use server'

import { headers } from 'next/headers'
import { getPayload } from 'payload'

import {
  extractClientIp,
  type PublicRegistrationActionInput,
  type PublicRegistrationActionResult,
} from '@/domain/registration'
import { submitPublicRegistrationCore } from '@/lib/registration-submission'
import { loadStudentAccountSettings } from '@/lib/student-auth'
import { getAuthenticatedStudentFromHeaders } from '@/lib/student-auth-cookie'
import config from '@/payload.config'

/**
 * E5-02 / ACC-01 Public registration Server Action.
 * Guests submit without logging in; when `features.accounts` is enabled and a student
 * is actively signed in, automatically attaches `student = self.id` on newly created tickets
 * without ever backfilling/linking pre-existing tickets by phone/email.
 */
export async function submitRegistrationAction(
  rawInput: PublicRegistrationActionInput,
): Promise<PublicRegistrationActionResult> {
  try {
    const reqHeaders = await headers()
    const clientIp = extractClientIp(reqHeaders)
    const payload = await getPayload({ config })

    let authenticatedStudentId: number | undefined
    const { accountsEnabled } = await loadStudentAccountSettings(payload)
    if (accountsEnabled) {
      const student = await getAuthenticatedStudentFromHeaders(payload, reqHeaders).catch(
        () => null,
      )
      if (student) {
        authenticatedStudentId = student.id
      }
    }

    return await submitPublicRegistrationCore({
      payload,
      input: rawInput,
      clientIp,
      authenticatedStudentId,
    })
  } catch {
    // Never log request payloads or PII; surface a clean retry message
    return {
      ok: false,
      error:
        'Không thể gửi đăng ký lúc này. Vui lòng thử lại sau ít phút hoặc liên hệ trực tiếp qua Zalo/Hotline.',
    }
  }
}
