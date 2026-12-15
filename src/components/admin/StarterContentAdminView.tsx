import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { loadStarterContentPageState } from '@/lib/starter-content'

import { StarterContentAdminClient } from './StarterContentAdminClient'

export async function StarterContentAdminView(props: AdminViewServerProps) {
  const { initPageResult, params, payload, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Fnoi-dung-khoi-tao')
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

  // Strict server-side role gate: non-admins are blocked with explicit 403 view and ZERO state loaded.
  if (effectiveUser.active === false || !isAdminUser(effectiveUser)) {
    return (
      <DefaultTemplate {...templateProps}>
        <Gutter>
          <section
            className="bay-sys-forbidden"
            data-testid="starter-content-forbidden"
            aria-label="Không có quyền truy cập"
          >
            <div className="bay-sys-forbidden-code">403</div>
            <h1>Không có quyền truy cập</h1>
            <p>
              Chỉ Quản trị viên (Admin) mới có quyền mở trang <strong>Nạp nội dung khởi tạo</strong>
              .
            </p>
            <Link href="/admin" className="bay-reg-btn bay-reg-btn--primary">
              Quay về Bảng điều khiển
            </Link>
          </section>
        </Gutter>
      </DefaultTemplate>
    )
  }

  const initialState = await loadStarterContentPageState(payload)

  return (
    <DefaultTemplate {...templateProps}>
      <Gutter>
        <StarterContentAdminClient initialState={initialState} />
      </Gutter>
    </DefaultTemplate>
  )
}

export default StarterContentAdminView
