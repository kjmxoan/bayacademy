import { DefaultEditView } from '@payloadcms/ui'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

export function RegistrationFullFormView(props: DocumentViewServerProps) {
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
  )
}

export default RegistrationFullFormView
