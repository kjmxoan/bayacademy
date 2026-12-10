import type { ServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'

import { SystemStatusNavLinkClient } from './SystemStatusNavLinkClient'

export async function SystemStatusNavLink({ user }: ServerProps) {
  if (!user || user.active === false || !isAdminUser(user)) {
    return null
  }

  return <SystemStatusNavLinkClient />
}

export default SystemStatusNavLink
