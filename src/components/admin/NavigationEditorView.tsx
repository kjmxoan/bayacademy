import { Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { canAccessNavigationEditor, loadNavigationEditorData } from '@/lib/navigation-editor'

import { NavigationEditorClient } from './NavigationEditorClient'

export async function NavigationEditorView(props: DocumentViewServerProps) {
  const { initPageResult, payload, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  if (!canAccessNavigationEditor(effectiveUser)) {
    return (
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
    )
  }

  const initialData = await loadNavigationEditorData(payload, effectiveUser)

  return (
    <Gutter>
      <NavigationEditorClient
        initialData={initialData}
        canAccessAdvancedMode={isAdminUser(effectiveUser)}
      />
    </Gutter>
  )
}

export default NavigationEditorView
