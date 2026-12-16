'use client'

import { useField } from '@payloadcms/ui'
import React from 'react'

import { formatVndInputPreview } from '@/lib/admin-ui-helpers'

export interface VndInputPreviewProps {
  path: string
}

/**
 * UX-10: Live formatted VND hint rendered directly under money inputs (`= 24.000.000 ₫`),
 * updating instantaneously as the user types without changing any stored value or schema.
 */
export function VndInputPreview({ path }: VndInputPreviewProps) {
  const { value } = useField<number | string | null | undefined>({ path })
  const preview = formatVndInputPreview(value)

  if (!preview) {
    return null
  }

  return (
    <div
      className="bay-vnd-live-preview"
      data-testid="vnd-live-preview"
      data-field-path={path}
      aria-live="polite"
    >
      {preview}
    </div>
  )
}

export default VndInputPreview
