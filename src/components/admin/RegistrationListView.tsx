import { Gutter } from '@payloadcms/ui'
import type { ListViewServerProps } from 'payload'
import React from 'react'

import {
  loadRegistrationListFilterOptions,
  queryRegistrationListWorkspace,
} from '@/lib/registration-workspace'

import { RegistrationListClient } from './RegistrationListClient'

export async function RegistrationListView({
  hasCreatePermission,
  newDocumentURL,
  payload,
  user,
}: ListViewServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const [initialData, filterOptions] = await Promise.all([
    queryRegistrationListWorkspace(payload, {
      user,
      filters: { page: 1, limit: 20 },
    }),
    loadRegistrationListFilterOptions(payload, user),
  ])

  if (!initialData) {
    return null
  }

  return (
    <Gutter>
      <RegistrationListClient
        initialData={initialData}
        filterOptions={filterOptions}
        hasCreatePermission={Boolean(hasCreatePermission)}
        newDocumentURL={newDocumentURL || '/admin/collections/registrations/create'}
      />
    </Gutter>
  )
}

export default RegistrationListView
