import { Gutter } from '@payloadcms/ui'
import type { ListViewServerProps } from 'payload'
import React from 'react'

import { buildUpcomingMonthOptions } from '@/domain/registration'
import { formatWaitlistMonthLabel } from '@/domain/waitlist'
import { parseRegistrationListSearchParams } from '@/lib/list-query'
import {
  loadRegistrationListFilterOptions,
  queryRegistrationListWorkspace,
} from '@/lib/registration-workspace'

import { RegistrationListClient } from './RegistrationListClient'

export async function RegistrationListView({
  hasCreatePermission,
  newDocumentURL,
  payload,
  searchParams,
  user,
}: ListViewServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const initialFilters = parseRegistrationListSearchParams(
    searchParams as Record<string, string | string[] | undefined> | undefined,
  )

  const [initialData, filterOptions] = await Promise.all([
    queryRegistrationListWorkspace(payload, {
      user,
      filters: {
        status: initialFilters.status ?? '',
        courseId: initialFilters.courseId ?? null,
        classId: initialFilters.classId ?? null,
        preferredLocationId: initialFilters.preferredLocationId ?? null,
        preferredMonth: initialFilters.preferredMonth ?? null,
        includeAnyMonth: initialFilters.includeAnyMonth === true,
        page: initialFilters.page ?? 1,
        limit: 20,
      },
    }),
    loadRegistrationListFilterOptions(payload, user),
  ])

  if (!initialData) {
    return null
  }

  const monthOptions = buildUpcomingMonthOptions(new Date(), 12).map((opt) => ({
    value: opt.value,
    label: formatWaitlistMonthLabel(opt.value),
  }))

  if (
    initialFilters.preferredMonth &&
    initialFilters.preferredMonth !== 'any' &&
    initialFilters.preferredMonth !== 'past' &&
    !monthOptions.some((opt) => opt.value === initialFilters.preferredMonth)
  ) {
    monthOptions.unshift({
      value: initialFilters.preferredMonth,
      label: formatWaitlistMonthLabel(initialFilters.preferredMonth),
    })
  }

  return (
    <Gutter>
      <RegistrationListClient
        initialData={initialData}
        filterOptions={filterOptions}
        initialFilters={initialFilters}
        monthOptions={monthOptions}
        hasCreatePermission={Boolean(hasCreatePermission)}
        newDocumentURL={newDocumentURL || '/admin/collections/registrations/create'}
      />
    </Gutter>
  )
}

export default RegistrationListView
