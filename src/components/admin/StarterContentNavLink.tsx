import type { ServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'

import { StarterContentNavLinkClient } from './StarterContentNavLinkClient'

export async function StarterContentNavLink({ user }: ServerProps) {
  if (!user || user.active === false || !isAdminUser(user)) {
    return null
  }

  return <StarterContentNavLinkClient />
}

export default StarterContentNavLink
