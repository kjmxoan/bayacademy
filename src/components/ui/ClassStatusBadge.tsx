import React from 'react'

import type { ClassEnrollmentStatus } from '@/domain/class'
import { type ClassStatusBadgeTone, getClassStatusBadgeSpec } from '@/lib/layout-props'

export interface ClassStatusBadgeProps {
  status: ClassEnrollmentStatus | 'waitlist'
  seatsLeft?: number | null
  postponed?: boolean | null
  className?: string
}

const TONE_CLASSES: Record<ClassStatusBadgeTone, string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  orange: 'bg-accent-soft text-accent-text',
  info: 'border border-accent/45 bg-bg text-accent-text',
}

/**
 * Semantic enrollment status badge for classes (BR-CLS-03/04/05 & docs/07-design-system.md).
 */
export function ClassStatusBadge({
  status,
  seatsLeft,
  postponed,
  className = '',
}: ClassStatusBadgeProps) {
  const spec = getClassStatusBadgeSpec({ status, seatsLeft, postponed })
  const mergedClass =
    `inline-flex h-7 items-center whitespace-nowrap rounded-chip px-3 text-xs font-bold ${TONE_CLASSES[spec.tone]} ${className}`.trim()

  return (
    <span data-badge-tone={spec.tone} className={mergedClass}>
      {spec.label}
    </span>
  )
}
