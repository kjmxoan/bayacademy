import { DefaultEditView, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'

export function NavigationAdvancedFormView(props: DocumentViewServerProps) {
  const {
    BeforeDocumentControls,
    Description,
    EditMenuItems,
    LivePreview,
    PreviewButton,
    PublishButton,
    SaveButton,
    SaveDraftButton,
    Status,
    UnpublishButton,
    Upload,
    UploadControls,
    documentSubViewType,
    formState,
    initPageResult,
    user,
    viewType,
  } = props

  const effectiveUser = initPageResult?.req?.user ?? user

  // UX-14: Only Admin may access the raw Payload form (/form). Editors use the visual tree editor.
  if (!isAdminUser(effectiveUser)) {
    return (
      <Gutter>
        <section
          className="bay-sys-forbidden"
          data-testid="nav-advanced-forbidden"
          aria-label="Không có quyền truy cập chế độ nâng cao"
        >
          <div className="bay-sys-forbidden-code">403</div>
          <h1>Chế độ nâng cao chỉ dành cho Quản trị viên</h1>
          <p>
            Biên tập viên vui lòng sử dụng <strong>Trình sửa dạng cây</strong> để chỉnh sửa Menu
            điều hướng.
          </p>
          <Link href="/admin/globals/navigation" className="bay-reg-btn bay-reg-btn--primary">
            ← Quay lại trình sửa dạng cây
          </Link>
        </section>
      </Gutter>
    )
  }

  return (
    <>
      <Gutter>
        <div className="bay-nav-advanced-banner" data-testid="nav-advanced-back-banner">
          <span>Bạn đang ở chế độ biểu mẫu gốc của Payload.</span>
          <Link href="/admin/globals/navigation" className="bay-nav-advanced-back-link">
            ← Quay lại trình sửa dạng cây
          </Link>
        </div>
      </Gutter>
      <DefaultEditView
        BeforeDocumentControls={BeforeDocumentControls}
        Description={Description}
        EditMenuItems={EditMenuItems}
        LivePreview={LivePreview}
        PreviewButton={PreviewButton}
        PublishButton={PublishButton}
        SaveButton={SaveButton}
        SaveDraftButton={SaveDraftButton}
        Status={Status}
        UnpublishButton={UnpublishButton}
        Upload={Upload}
        UploadControls={UploadControls}
        documentSubViewType={documentSubViewType}
        formState={formState}
        viewType={viewType}
      />
    </>
  )
}

export default NavigationAdvancedFormView
