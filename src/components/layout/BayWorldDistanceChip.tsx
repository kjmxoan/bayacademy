'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import {
  BAY_WORLD_HOME_LABEL_DEFAULT,
  type BayWorldZone,
  buildZoneAriaLabel,
  formatDistance,
  zoneForPath,
} from '@/lib/bay-world'
import {
  FLIGHT_ARRIVAL_START,
  type FlightLiveFrame,
  getLatestFlightLiveFrame,
  subscribeFlightLiveFrame,
} from '@/lib/bay-world-flight'

import { useBayWorld } from './BayWorldContext'

export interface BayWorldDistanceChipProps {
  zones: readonly BayWorldZone[]
  homeLabel?: string
}

/**
 * NAV-01 / NAV-03 / NAV-04: Telemetry distance chip beside the header logo (`D 450m TRAINING ZONE`).
 * - During TAKEOFF / FLIGHT (`t < 0.7`) displays live interpolated `D` and `"EN ROUTE"`.
 * - Immediately upon entering ARRIVAL (`t >= 0.7`) switches from `"EN ROUTE"` to the destination
 *   zone name (`toZoneCode`) without waiting for the overlay fade-out to complete.
 * - Hidden on pages that do not match any configured zone (when idle).
 * - Below 1260px hides zone name (keeps `D 450m`); below 560px hides the chip entirely.
 */
export function BayWorldDistanceChip({
  zones,
  homeLabel = BAY_WORLD_HOME_LABEL_DEFAULT,
}: BayWorldDistanceChipProps) {
  const pathname = usePathname()
  const { activeFlight, landingState } = useBayWorld()
  const distRef = useRef<HTMLSpanElement | null>(null)
  const [arrivedFlightId, setArrivedFlightId] = useState<number | null>(null)

  const activeZone = zoneForPath(pathname, zones)
  const isFlightActive = activeFlight !== null
  const isFlightArrived = Boolean(
    activeFlight &&
    (arrivedFlightId === activeFlight.id || landingState?.flightId === activeFlight.id),
  )

  useEffect(() => {
    if (!activeFlight) {
      return
    }

    const flightId = activeFlight.id
    const applyFrame = (frame: FlightLiveFrame) => {
      if (distRef.current) {
        distRef.current.textContent = formatDistance(frame.distanceM)
      }
      if (frame.phase === 'arrival' || frame.progress >= FLIGHT_ARRIVAL_START) {
        setArrivedFlightId((prev) => (prev === flightId ? prev : flightId))
      }
    }

    const latest = getLatestFlightLiveFrame()
    if (latest && latest.active) {
      applyFrame(latest)
    }

    return subscribeFlightLiveFrame(applyFrame)
  }, [activeFlight])

  if (!isFlightActive && !activeZone) {
    return null
  }

  const latestActiveFrame = isFlightActive ? getLatestFlightLiveFrame() : null
  const distanceText = isFlightActive
    ? formatDistance(
        latestActiveFrame && latestActiveFrame.active
          ? latestActiveFrame.distanceM
          : activeFlight.fromZone.distanceM,
      )
    : formatDistance(activeZone!.distanceM)

  const zoneText = isFlightActive
    ? isFlightArrived
      ? activeFlight.toZone.zoneCode
      : 'EN ROUTE'
    : activeZone!.zoneCode

  const isEnRoute = isFlightActive && !isFlightArrived
  const ariaLabel = isFlightActive
    ? isFlightArrived
      ? buildZoneAriaLabel(activeFlight.toZone, homeLabel)
      : `Đang bay tới khu vực ${activeFlight.toZone.zoneCode}`
    : buildZoneAriaLabel(activeZone!, homeLabel)

  return (
    <span
      className="bay-world-chip"
      data-testid="bay-world-chip"
      data-en-route={isEnRoute ? 'true' : undefined}
      data-arrived={isFlightActive && isFlightArrived ? 'true' : undefined}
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
