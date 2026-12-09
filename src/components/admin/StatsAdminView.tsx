import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { getAdminStatsData } from '@/lib/admin-stats'

import { StatsAdminClient } from './StatsAdminClient'

export async function StatsAdminView(props: AdminViewServerProps) {
  const { initPageResult, params, payload, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  // Strict server-side authorization: never render or query stats for non-admins
  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Fthong-ke')
  }

  if (effectiveUser.active === false || !isAdminUser(effectiveUser)) {
    redirect('/admin')
  }

  const data = await getAdminStatsData(payload, {
    user: effectiveUser,
    searchParams,
  })

  return (
    <DefaultTemplate
      i18n={initPageResult.req.i18n}
      locale={initPageResult.locale}
      params={params}
      payload={initPageResult.req.payload}
      permissions={initPageResult.permissions}
      req={initPageResult.req}
      searchParams={searchParams}
      user={effectiveUser}
      visibleEntities={{
        collections: initPageResult.visibleEntities.collections,
        globals: initPageResult.visibleEntities.globals,
      }}
    >
      <Gutter>
        <StatsAdminClient data={data} />
      </Gutter>
    </DefaultTemplate>
  )
}

export default StatsAdminView
