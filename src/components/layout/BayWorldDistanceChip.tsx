'use client'

import { usePathname } from 'next/navigation'
import React from 'react'

import {
  BAY_WORLD_HOME_LABEL_DEFAULT,
  type BayWorldZone,
  buildZoneAriaLabel,
  formatDistance,
  zoneForPath,
} from '@/lib/bay-world'

export interface BayWorldDistanceChipProps {
  zones: readonly BayWorldZone[]
  homeLabel?: string
}

/**
 * NAV-01: Telemetry distance chip beside the header logo (`D 450m TRAINING ZONE`).
 * - Hidden on pages that do not match any configured zone
 * - Below 1260px hides zone name (keeps `D 450m`)
 * - Below 560px hides the chip entirely (CSS media queries in styles.css)
 */
export function BayWorldDistanceChip({
  zones,
  homeLabel = BAY_WORLD_HOME_LABEL_DEFAULT,
}: BayWorldDistanceChipProps) {
  const pathname = usePathname()
  const activeZone = zoneForPath(pathname, zones)

  if (!activeZone) {
    return null
  }

  const distanceText = formatDistance(activeZone.distanceM)
  const ariaLabel = buildZoneAriaLabel(activeZone, homeLabel)

  return (
    <div
      className="bay-world-chip"
      data-testid="bay-world-chip"
      role="status"
      aria-label={ariaLabel}
    >
      <span className="bay-world-chip-d" aria-hidden="true">
        D
      </span>{' '}
      <span className="bay-world-chip-dist" aria-hidden="true">
        {distanceText}
      </span>{' '}
      <span className="bay-world-chip-zone" aria-hidden="true">
        {activeZone.zoneCode}
      </span>
    </div>
  )
}
