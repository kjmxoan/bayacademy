import type { ServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'

import { StatsNavLinkClient } from './StatsNavLinkClient'

export async function StatsNavLink({ user }: ServerProps) {
  if (!user || user.active === false || !isAdminUser(user)) {
    return null
  }

  return <StatsNavLinkClient />
}

export default StatsNavLink
