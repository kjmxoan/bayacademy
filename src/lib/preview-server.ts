import { draftMode, headers } from 'next/headers'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import config from '@/payload.config'
import type { User } from '@/payload-types'

export interface AuthorizedDraftContext {
  isDraftPreview: boolean
  user: User | null
}

/**
 * Resolves whether the current Next.js request has BOTH `draftMode` enabled AND
 * an authenticated staff session (`admin`, `editor`, or `consultant`).
 * Fails closed to published-only mode if either check does not pass.
 */
export async function resolveAuthorizedDraftContext(): Promise<AuthorizedDraftContext> {
  const { isEnabled } = await draftMode()
  if (!isEnabled) {
    return { isDraftPreview: false, user: null }
  }

  try {
    const payload = await getPayload({ config })
    const requestHeaders = await headers()
    const { user } = await payload.auth({ headers: requestHeaders })
    if (isStaffUser(user)) {
      return { isDraftPreview: true, user: user as User }
    }
  } catch {
    // Fall back to published-only mode if auth check fails
  }

  return { isDraftPreview: false, user: null }
}
