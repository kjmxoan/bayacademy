import { DefaultTemplate } from '@payloadcms/next/templates'
import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import type { AdminViewServerProps } from 'payload'
import React from 'react'

import { canAccessHomepageEditor, loadHomepageEditorData } from '@/lib/homepage-editor'

import { HomepageEditorClient } from './HomepageEditorClient'

export async function HomepageEditorView(props: AdminViewServerProps) {
  const { initPageResult, params, payload, searchParams, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  if (!effectiveUser) {
    redirect('/admin/login?redirect=%2Fadmin%2Ftrang-chu')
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

  // Strict server-side RBAC: only active Admin and Editor may open /admin/trang-chu.
  // Consultant (and any other role) receives an explicit 403 screen with zero homepage data loaded.
  if (!canAccessHomepageEditor(effectiveUser)) {
    return (
      <DefaultTemplate {...templateProps}>
        <Gutter>
          <section
            className="bay-sys-forbidden"
            data-testid="homepage-editor-forbidden"
            aria-label="Không có quyền truy cập"
          >
            <div className="bay-sys-forbidden-code">403</div>
            <h1>Không có quyền truy cập</h1>
            <p>
              Chỉ Quản trị viên và Biên tập viên mới có quyền mở trang soạn thảo{' '}
              <strong>Trang chủ</strong>.
            </p>
            <Link href="/admin" className="bay-reg-btn bay-reg-btn--primary">
              Quay về Bảng điều khiển
            </Link>
          </section>
        </Gutter>
      </DefaultTemplate>
    )
  }

  const initialData = await loadHomepageEditorData(payload, effectiveUser)

  return (
    <DefaultTemplate {...templateProps}>
      <Gutter>
        <HomepageEditorClient initialData={initialData} />
      </Gutter>
    </DefaultTemplate>
  )
}

export default HomepageEditorView
