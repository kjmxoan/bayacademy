import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { loadRecentPrivacyAuditLogs } from '@/lib/privacy-requests'

import { PrivacyRequestsAdminClient } from './PrivacyRequestsAdminClient'

export async function PrivacyRequestsAdminView(props: AdminViewServerProps) {
  const { initPageResult, params, payload, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  // Strict server-side authorization: only active Admins may open or query personal data tools
  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Fdu-lieu-ca-nhan')
  }

  if (effectiveUser.active === false || !isAdminUser(effectiveUser)) {
    redirect('/admin')
  }

  const initialAuditLogs = await loadRecentPrivacyAuditLogs(payload, {
    user: effectiveUser,
    limit: 15,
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
        <PrivacyRequestsAdminClient initialAuditLogs={initialAuditLogs} />
      </Gutter>
    </DefaultTemplate>
  )
}

export default PrivacyRequestsAdminView
