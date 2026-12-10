import type { ServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'

import { PrivacyRequestsNavLinkClient } from './PrivacyRequestsNavLinkClient'

export async function PrivacyRequestsNavLink({ user }: ServerProps) {
  if (!user || user.active === false || !isAdminUser(user)) {
    return null
  }

  return <PrivacyRequestsNavLinkClient />
}

export default PrivacyRequestsNavLink
