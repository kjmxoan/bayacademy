import type { BeforeListTableServerProps } from 'payload'
import React from 'react'

import { isAdminUser, isConsultantUser } from '@/access'
import { buildRegistrationQuickFilterWhere } from '@/lib/registration-assignment'

import { RegistrationListQuickFiltersClient } from './RegistrationListQuickFiltersClient'

export async function RegistrationListQuickFilters({ payload, user }: BeforeListTableServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const isAdmin = isAdminUser(user)
  const isConsultant = isConsultantUser(user)
  if (!isAdmin && !isConsultant) {
    return null
  }

  const [allRes, mineRes, unassignedRes, inactiveRes] = await Promise.all([
    payload.count({
      collection: 'registrations',
      user,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('mine', { userId: user.id }),
      user,
      overrideAccess: false,
    }),
    payload.count({
      collection: 'registrations',
      where: buildRegistrationQuickFilterWhere('unassigned', { userId: user.id }),
      user,
      overrideAccess: false,
    }),
    isAdmin
      ? payload.count({
          collection: 'registrations',
          where: buildRegistrationQuickFilterWhere('inactive_assignee', {
            userId: user.id,
            isAdmin: true,
          }),
          user,
          overrideAccess: false,
        })
      : Promise.resolve({ totalDocs: 0 }),
  ])

  return (
    <RegistrationListQuickFiltersClient
      currentUserId={user.id}
      isAdmin={isAdmin}
      counts={{
        all: allRes.totalDocs,
        mine: mineRes.totalDocs,
        unassigned: unassignedRes.totalDocs,
        inactiveAssignee: inactiveRes.totalDocs,
      }}
    />
  )
}

export default RegistrationListQuickFilters
