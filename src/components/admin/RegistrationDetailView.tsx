import { Gutter } from '@payloadcms/ui'
import type { DocumentViewServerProps } from 'payload'
import React from 'react'

import { loadManualRegistrationFormOptions } from '@/lib/registration-manual'
import { getRegistrationDetailWorkspace } from '@/lib/registration-workspace'
import { getVnDateParts } from '@/lib/time'

import { RegistrationDetailWorkspaceClient } from './RegistrationDetailWorkspaceClient'
import { RegistrationManualCreateClient } from './RegistrationManualCreateClient'

function formatVnDateTimeLocalInput(date: Date): string {
  const parts = getVnDateParts(date)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export async function RegistrationDetailView(props: DocumentViewServerProps) {
  const { doc, initPageResult, payload, user } = props
  const effectiveUser = initPageResult?.req?.user ?? user

  const docId = doc?.id
  if (docId === undefined || docId === null || docId === '') {
    const manualOptions = await loadManualRegistrationFormOptions(payload, effectiveUser)
    if (!manualOptions) {
      return (
        <Gutter>
          <div className="bay-reg-page">
            <div className="bay-reg-alert" role="alert">
              Bạn không có quyền tạo phiếu đăng ký thủ công.
            </div>
          </div>
        </Gutter>
      )
    }

    return (
      <Gutter>
        <RegistrationManualCreateClient options={manualOptions} />
      </Gutter>
    )
  }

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
