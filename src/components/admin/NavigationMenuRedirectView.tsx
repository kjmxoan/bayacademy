import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { canAccessNavigationEditor } from '@/lib/navigation-editor'

/**
 * Convenience alias `/admin/menu` -> `/admin/globals/navigation` enforcing the exact same
 * `navigationGlobalAccess` (Admin & Editor only; Consultant receives explicit 403).
 */
export async function NavigationMenuRedirectView(props: AdminViewServerProps) {
  const { initPageResult, params, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Fglobals%2Fnavigation')
  }

  if (!canAccessNavigationEditor(effectiveUser)) {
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
          <section
            className="bay-sys-forbidden"
            data-testid="navigation-editor-forbidden"
            aria-label="Không có quyền truy cập"
          >
            <div className="bay-sys-forbidden-code">403</div>
            <h1>Không có quyền truy cập</h1>
            <p>
              Chỉ Quản trị viên và Biên tập viên mới có quyền mở và chỉnh sửa{' '}
              <strong>Menu điều hướng</strong>.
            </p>
            <Link href="/admin" className="bay-reg-btn bay-reg-btn--primary">
              Quay về Bảng điều khiển
            </Link>
          </section>
        </Gutter>
      </DefaultTemplate>
    )
  }

  redirect('/admin/globals/navigation')
}

export default NavigationMenuRedirectView
