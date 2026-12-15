'use client'

import { useDocumentInfo, useFormFields } from '@payloadcms/ui'
import React from 'react'

import { formatAdminVnDateTime } from '@/lib/admin-format'

/**
 * UX-07: Compact read-only publication status & Vietnam-time timestamps card in the right sidebar.
 * Pure UI field — creates no database column or schema change.
 */
export function DocumentMetaSidebarField() {
  const { id, initialData } = useDocumentInfo()
  const liveStatus = useFormFields(([fields]) => fields?._status?.value)

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined

  const isSaved = id !== undefined && id !== null && String(id).trim() !== ''
  const statusValue =
    typeof liveStatus === 'string'
      ? liveStatus
      : typeof initialRecord?._status === 'string'
        ? initialRecord._status
        : undefined

  let statusLabel = 'Chưa lưu'
  let statusTone: 'published' | 'draft' | 'unsaved' = 'unsaved'
  if (isSaved) {
    if (statusValue === 'published') {
      statusLabel = 'Đã xuất bản'
      statusTone = 'published'
    } else if (statusValue === 'draft') {
      statusLabel = 'Bản nháp'
      statusTone = 'draft'
    } else {
      statusLabel = 'Đang hoạt động'
      statusTone = 'published'
    }
  }

  const updatedAtLabel = formatAdminVnDateTime(initialRecord?.updatedAt)
  const createdAtLabel = formatAdminVnDateTime(initialRecord?.createdAt)

  return (
    <div className="bay-sidebar-meta" data-testid="sidebar-doc-meta">
      <div className="bay-sidebar-meta__row">
        <span className="bay-sidebar-meta__label">Trạng thái xuất bản</span>
        <span
          className={`bay-sidebar-status bay-sidebar-status--${statusTone}`}
          data-testid="sidebar-publish-status"
        >
          <span className="bay-sidebar-status__dot" aria-hidden="true" />
          <span>{statusLabel}</span>
        </span>
      </div>

      {isSaved ? (
        <>
          <div className="bay-sidebar-meta__row">
            <span className="bay-sidebar-meta__label">Ngày cập nhật</span>
            <span className="bay-sidebar-meta__value" data-testid="sidebar-updated-at">
              {updatedAtLabel}
            </span>
          </div>
          <div className="bay-sidebar-meta__row">
            <span className="bay-sidebar-meta__label">Ngày tạo</span>
            <span className="bay-sidebar-meta__value">{createdAtLabel}</span>
          </div>
        </>
      ) : (
        <p className="bay-sidebar-meta__hint">
          Điền thông tin rồi bấm <strong>Lưu bản nháp</strong> hoặc <strong>Xuất bản</strong> ở góc
          trên phải.
        </p>
      )}
    </div>
  )
}
