'use server'

import config from '@payload-config'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { ManualRegistrationInput, ManualRegistrationResult } from '@/domain/registration'
import { createManualRegistrationCore } from '@/lib/registration-manual'

/**
 * E5-10 / BR-REG-10: Authenticated Server Action for staff manual registration creation.
 * Authenticates via Payload session cookie, validates everything server-side,
 * enforces role/assignment rules, and never logs customer PII.
 */
export async function createManualRegistrationAction(
  input: ManualRegistrationInput,
): Promise<ManualRegistrationResult> {
  try {
    const payload = await getPayload({ config })
    const requestHeaders = await headers()
    const { user } = await payload.auth({ headers: requestHeaders })

    if (!user) {
      return {
        ok: false,
        errorCode: 'FORBIDDEN',
        error: 'Vui lòng đăng nhập tài khoản quản trị để tạo phiếu thủ công.',
      }
    }

    return await createManualRegistrationCore({
      payload,
      input,
      user,
    })
  } catch {
    return {
      ok: false,
      errorCode: 'UNKNOWN',
      error: 'Không thể tạo phiếu thủ công lúc này. Vui lòng thử lại.',
    }
  }
}
