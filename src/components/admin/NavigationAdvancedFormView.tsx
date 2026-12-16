import { DefaultEditView, Gutter } from '@payloadcms/ui'
import Link from 'next/link'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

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
    viewType,
  } = props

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
