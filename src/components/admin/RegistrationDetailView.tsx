import { DefaultEditView, Gutter } from '@payloadcms/ui'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

import { getRegistrationDetailWorkspace } from '@/lib/registration-workspace'
import { getVnDateParts } from '@/lib/time'

import { RegistrationDetailWorkspaceClient } from './RegistrationDetailWorkspaceClient'

function formatVnDateTimeLocalInput(date: Date): string {
  const parts = getVnDateParts(date)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export async function RegistrationDetailView(props: DocumentViewServerProps) {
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
    doc,
    documentSubViewType,
    formState,
    initPageResult,
    payload,
    user,
    viewType,
  } = props

  const docId = doc?.id
  if (docId === undefined || docId === null || docId === '') {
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

  const effectiveUser = initPageResult?.req?.user ?? user
  const workspace = await getRegistrationDetailWorkspace(payload, {
    registrationId: docId,
    user: effectiveUser,
  })

  if (!workspace) {
    return (
      <Gutter>
        <div className="bay-reg-page">
          <div className="bay-reg-alert" role="alert">
            Không thể tải thông tin phiếu đăng ký hoặc bạn không có quyền xem phiếu này.
          </div>
        </div>
      </Gutter>
    )
  }

  const defaultPaidAtVn = formatVnDateTimeLocalInput(new Date())

  return (
    <Gutter>
      <RegistrationDetailWorkspaceClient data={workspace} defaultPaidAtVn={defaultPaidAtVn} />
    </Gutter>
  )
}

export default RegistrationDetailView
