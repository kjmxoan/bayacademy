'use client'

import React from 'react'

import { formatAdminVnDateTime } from '@/lib/admin-format'

export interface VnDateCellProps {
  cellData?: unknown
}

export function VnDateCell({ cellData }: VnDateCellProps) {
  const formatted = formatAdminVnDateTime(cellData)
  return (
    <span className="bay-cell-vn-date" data-testid="vn-date-cell">
      {formatted}
    </span>
  )
}
