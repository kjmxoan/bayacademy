'use client'

import React from 'react'

import { formatAdminVnd } from '@/lib/admin-format'

export interface VndCellProps {
  cellData?: unknown
}

export function VndCell({ cellData }: VndCellProps) {
  const formatted = formatAdminVnd(cellData)
  return (
    <span className="bay-cell-vnd" data-testid="vnd-cell">
      {formatted}
    </span>
  )
}
