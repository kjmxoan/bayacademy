'use client'

import React from 'react'

import { formatAdminBoolean } from '@/lib/admin-format'

export interface BooleanBadgeCellProps {
  cellData?: unknown
}

export function BooleanBadgeCell({ cellData }: BooleanBadgeCellProps) {
  const { label, active } = formatAdminBoolean(cellData)
  return (
    <span
      className={`bay-bool-badge ${active ? 'bay-bool-badge--on' : 'bay-bool-badge--off'}`}
      data-testid="boolean-badge-cell"
      data-active={active ? 'true' : 'false'}
    >
      <span className="bay-bool-badge__dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}
