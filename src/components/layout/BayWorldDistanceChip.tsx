'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useRef } from 'react'

import {
  BAY_WORLD_HOME_LABEL_DEFAULT,
  type BayWorldZone,
  buildZoneAriaLabel,
  formatDistance,
  zoneForPath,
} from '@/lib/bay-world'
import { subscribeFlightLiveFrame } from '@/lib/bay-world-flight'

import { useBayWorld } from './BayWorldContext'

export interface BayWorldDistanceChipProps {
  zones: readonly BayWorldZone[]
  homeLabel?: string
}

/**
 * NAV-01 / NAV-03: Telemetry distance chip beside the header logo (`D 450m TRAINING ZONE`).
 * - During an active BAY World flight displays live interpolated `D` and `"EN ROUTE"`,
 *   then automatically transitions to the destination zone name on arrival.
 * - Hidden on pages that do not match any configured zone (when idle).
 * - Below 1260px hides zone name (keeps `D 450m`); below 560px hides the chip entirely.
 */
export function BayWorldDistanceChip({
  zones,
  homeLabel = BAY_WORLD_HOME_LABEL_DEFAULT,
}: BayWorldDistanceChipProps) {
  const pathname = usePathname()
  const { activeFlight } = useBayWorld()
  const distRef = useRef<HTMLSpanElement | null>(null)

  const activeZone = zoneForPath(pathname, zones)
  const isEnRoute = activeFlight !== null

  useEffect(() => {
    if (!isEnRoute) {
      return
    }
    return subscribeFlightLiveFrame((frame) => {
      if (distRef.current) {
        distRef.current.textContent = formatDistance(frame.distanceM)
      }
    })
  }, [isEnRoute])

  if (!isEnRoute && !activeZone) {
    return null
  }

  const distanceText = isEnRoute
    ? formatDistance(activeFlight.fromZone.distanceM)
    : formatDistance(activeZone!.distanceM)
  const zoneText = isEnRoute ? 'EN ROUTE' : activeZone!.zoneCode
  const ariaLabel = isEnRoute
    ? `Đang bay tới khu vực ${activeFlight.toZone.zoneCode}`
    : buildZoneAriaLabel(activeZone!, homeLabel)

  return (
    <span
      className="bay-world-chip"
      data-testid="bay-world-chip"
      data-en-route={isEnRoute ? 'true' : undefined}
      aria-label={ariaLabel}
    >
      <span className="bay-world-chip-d" aria-hidden="true">
        D
      </span>{' '}
      <span ref={distRef} className="bay-world-chip-dist" aria-hidden="true">
        {distanceText}
      </span>{' '}
      <span className="bay-world-chip-zone" aria-hidden="true">
        {zoneText}
      </span>
    </span>
  )
}
