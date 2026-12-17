'use client'

import React from 'react'

import { CLASS_PUBLISH_STATUS_LABELS } from '@/domain/class'
import { resolveDisplayedClassPublishStatus } from '@/lib/admin-ui-helpers'

export interface StatusPillCellProps {
  cellData?: unknown
  field?: { name?: string }
  rowData?: Record<string, unknown>
}

interface ResolvedStatusPill {
  label: string
  tone: 'success' | 'warning' | 'info' | 'danger' | 'neutral' | 'orange'
}

function resolveStatusPill(
  fieldName: string | undefined,
  cellData: unknown,
  rowData?: Record<string, unknown>,
): ResolvedStatusPill {
  if (fieldName === 'publishStatus') {
    const resolved = resolveDisplayedClassPublishStatus({
      publishStatus: cellData,
      _status: rowData?._status,
    })
    if (resolved === 'published') {
      return { label: CLASS_PUBLISH_STATUS_LABELS.published, tone: 'success' }
    }
    if (resolved === 'draft') {
      return { label: CLASS_PUBLISH_STATUS_LABELS.draft, tone: 'warning' }
    }
    if (resolved === 'cancelled') {
      return { label: CLASS_PUBLISH_STATUS_LABELS.cancelled, tone: 'danger' }
    }
    return { label: CLASS_PUBLISH_STATUS_LABELS.hidden, tone: 'neutral' }
  }

  const raw = typeof cellData === 'string' ? cellData.trim() : ''

  if (raw === 'published') {
    return { label: 'Đã xuất bản', tone: 'success' }
  }
  if (raw === 'draft') {
    return { label: 'Bản nháp', tone: 'warning' }
  }
  if (raw === 'changed') {
    return { label: 'Đã thay đổi', tone: 'info' }
  }
  if (raw === 'recorded') {
    return { label: 'Đã ghi nhận', tone: 'success' }
  }
  if (raw === 'cancelled') {
    return { label: 'Đã hủy', tone: 'danger' }
  }
  if (raw === 'new') {
    return { label: 'Mới tiếp nhận', tone: 'orange' }
  }
  if (raw === 'in_progress') {
    return { label: 'Đang xử lý', tone: 'info' }
  }
  if (raw === 'resolved') {
    return { label: 'Đã giải quyết', tone: 'success' }
  }
  if (raw === 'closed') {
    return { label: 'Đã đóng', tone: 'neutral' }
  }

  return { label: raw || '—', tone: 'neutral' }
}

/**
 * UX-10: Renders document/record status columns as clean dot pills across Admin list tables.
 */
export function StatusPillCell({ cellData, field, rowData }: StatusPillCellProps) {
  const { label, tone } = resolveStatusPill(field?.name, cellData, rowData)
  return (
    <span
      className={`bay-status-pill bay-status-pill--${tone}`}
      data-testid="status-pill-cell"
      data-status-tone={tone}
    >
      <span className="bay-status-pill-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export default StatusPillCell
