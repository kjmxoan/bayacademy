import React from 'react'

import type { ClassEnrollmentStatus } from '@/domain/class'
import { type ClassStatusBadgeTone, getClassStatusBadgeSpec } from '@/lib/layout-props'

export interface ClassStatusBadgeProps {
  status: ClassEnrollmentStatus | 'waitlist'
  seatsLeft?: number | null
  postponed?: boolean | null
  variant?: 'default' | 'schedule'
  className?: string
}

const TONE_CLASSES: Record<ClassStatusBadgeTone, string> = {
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  orange: 'bg-accent-soft text-accent-text',
  info: 'border border-accent/45 bg-bg text-accent-text',
}

type SchedulePillState = 'almost_full' | 'enrolling' | 'full' | 'postponed'

function resolveSchedulePill(params: {
  status: ClassEnrollmentStatus | 'waitlist'
  postponed?: boolean | null
}): { state: SchedulePillState; className: string } {
  if (params.postponed) {
    return { state: 'postponed', className: 'bay-schedule-pill-postponed' }
  }
  switch (params.status) {
    case 'almost_full':
      return { state: 'almost_full', className: 'bay-schedule-pill-almost-full' }
    case 'open':
    case 'waitlist':
      return { state: 'enrolling', className: 'bay-schedule-pill-enrolling' }
    case 'full':
    case 'closed':
      return { state: 'full', className: 'bay-schedule-pill-full' }
  }
}

/**
 * Semantic enrollment status badge for classes (BR-CLS-03/04/05 & docs/07-design-system.md).
 * `variant="schedule"` applies the BAY Return Home pill styling (orange/black almost full,
 * outlined enrolling, neutral gray full) for the light homepage schedule table.
 */
export function ClassStatusBadge({
  status,
  seatsLeft,
  postponed,
  variant = 'default',
  className = '',
}: ClassStatusBadgeProps) {
  const spec = getClassStatusBadgeSpec({ status, seatsLeft, postponed })

  if (variant === 'schedule') {
    const pill = resolveSchedulePill({ status, postponed })
    const mergedClass =
      `inline-flex h-7 items-center whitespace-nowrap rounded-chip px-3 font-mono text-xs font-bold ${pill.className} ${className}`.trim()

    return (
      <span data-badge-tone={spec.tone} data-pill-state={pill.state} className={mergedClass}>
        {spec.label}
      </span>
    )
  }

  const mergedClass =
    `inline-flex h-7 items-center whitespace-nowrap rounded-chip px-3 text-xs font-bold ${TONE_CLASSES[spec.tone]} ${className}`.trim()

  return (
    <span data-badge-tone={spec.tone} className={mergedClass}>
      {spec.label}
    </span>
  )
}
