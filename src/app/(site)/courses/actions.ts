'use server'

import { headers } from 'next/headers'
import { getPayload } from 'payload'

import {
  extractClientIp,
  type PublicRegistrationActionInput,
  type PublicRegistrationActionResult,
} from '@/domain/registration'
import { submitPublicRegistrationCore } from '@/lib/registration-submission'
import config from '@/payload.config'

/**
 * E5-02 Public registration Server Action.
 * Guests submit without logging in; all validation, anti-spam, rate limiting, and
 * scoped `overrideAccess` persistence run strictly on the server.
 */
export async function submitRegistrationAction(
  rawInput: PublicRegistrationActionInput,
): Promise<PublicRegistrationActionResult> {
  try {
    const reqHeaders = await headers()
    const clientIp = extractClientIp(reqHeaders)
    const payload = await getPayload({ config })

    return await submitPublicRegistrationCore({
      payload,
      input: rawInput,
      clientIp,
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
