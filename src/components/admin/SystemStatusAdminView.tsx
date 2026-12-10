import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { loadSystemStatusSnapshot } from '@/lib/system-status'

import { SystemStatusAdminClient } from './SystemStatusAdminClient'

export async function SystemStatusAdminView(props: AdminViewServerProps) {
  const { initPageResult, params, payload, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Ftinh-trang-he-thong')
  }

  const templateProps = {
    i18n: initPageResult.req.i18n,
    locale: initPageResult.locale,
    params,
    payload: initPageResult.req.payload,
    permissions: initPageResult.permissions,
    req: initPageResult.req,
    searchParams,
    user: effectiveUser,
    visibleEntities: {
      collections: initPageResult.visibleEntities.collections,
      globals: initPageResult.visibleEntities.globals,
    },
  }

  // Strict server-side role gate: non-admins are blocked with explicit 403 view and ZERO status data loaded.
  if (effectiveUser.active === false || !isAdminUser(effectiveUser)) {
    return (
      <DefaultTemplate {...templateProps}>
        <Gutter>
          <section
            className="bay-sys-forbidden"
            data-testid="system-status-forbidden"
            aria-label="Không có quyền truy cập"
          >
            <div className="bay-sys-forbidden-code">403</div>
            <h1>Không có quyền truy cập</h1>
            <p>
              Chỉ Quản trị viên (Admin) mới có quyền xem trang{' '}
              <strong>Tích hợp &amp; Tình trạng hệ thống</strong>.
            </p>
            <Link href="/admin" className="bay-reg-btn bay-reg-btn--primary">
              Quay về Bảng điều khiển
            </Link>
          </section>
        </Gutter>
      </DefaultTemplate>
    )
  }

  const initialSnapshot = await loadSystemStatusSnapshot(payload)

  return (
    <DefaultTemplate {...templateProps}>
      <Gutter>
        <SystemStatusAdminClient initialSnapshot={initialSnapshot} />
      </Gutter>
    </DefaultTemplate>
  )
}

export default SystemStatusAdminView
