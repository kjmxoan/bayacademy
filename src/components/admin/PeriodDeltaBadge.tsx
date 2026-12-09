import React from 'react'

import type { PeriodDelta } from '@/domain/stats'

export interface PeriodDeltaBadgeProps {
  delta: PeriodDelta
  comparisonLabel: string
  testId?: string
  title?: string
}

export function PeriodDeltaBadge({ delta, comparisonLabel, testId, title }: PeriodDeltaBadgeProps) {
  return (
    <div className="bay-kpi-delta-row" title={title}>
      <span
        className={`bay-kpi-delta bay-kpi-delta--${delta.direction}`}
        data-testid={testId}
        aria-label={`${delta.displayLabel} ${comparisonLabel}`}
      >
        {delta.displayLabel}
      </span>
      <span className="bay-kpi-delta-caption">{comparisonLabel}</span>
    </div>
  )
}
