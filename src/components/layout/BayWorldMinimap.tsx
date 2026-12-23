'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import {
  BAY_WORLD_MAP_VIEWBOX,
  BAY_WORLD_RANGE_RINGS,
  type BayWorldZone,
  STATIC_BAY_WORLD_CONTOURS,
  zoneForPath,
} from '@/lib/bay-world'
import {
  computeBearingDeg,
  FLIGHT_ARRIVAL_START,
  type FlightLiveFrame,
  getLatestFlightLiveFrame,
  isCleanModeRoute,
  subscribeFlightLiveFrame,
} from '@/lib/bay-world-flight'

import { useBayWorld } from './BayWorldContext'

export interface BayWorldMinimapProps {
  zones: readonly BayWorldZone[]
}

/**
 * NAV-02 / NAV-03 / NAV-04 / NAV-05: Compact bottom-right tactical minimap trigger
 * (`width: 168px`, `right: 12px`, `bottom: 60px`).
 * - Hidden on clean transactional routes (`/login/`, `/register/`, `/account/`, `/dang-ky/`,
 *   `/courses/<slug>/`) via `isCleanModeRoute` (single source of truth).
 * - Below 700px hides the miniature SVG and displays only the compact text label.
 * - During active cross-zone flight animates the orange arrow along the trajectory and switches
 *   its label from `"BAY WORLD · EN ROUTE"` to the destination zone name right at ARRIVAL (`t >= 0.7`),
 *   synchronized with the header distance chip.
 */
export function BayWorldMinimap({ zones }: BayWorldMinimapProps) {
  const pathname = usePathname()
  const { enabled, isMapOpen, activeFlight, landingState, openBayWorldMap } = useBayWorld()
  const arrowGroupRef = useRef<SVGGElement | null>(null)
  const [arrivedFlightId, setArrivedFlightId] = useState<number | null>(null)

  const isFlying = activeFlight !== null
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
      const el = arrowGroupRef.current
      if (el) {
        el.setAttribute(
          'transform',
          `translate(${frame.point.x.toFixed(1)} ${frame.point.y.toFixed(1)}) rotate(${Math.round(frame.bearingDeg)})`,
        )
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

  if (!enabled || isCleanModeRoute(pathname, enabled)) {
    return null
  }

  const activeZone = zoneForPath(pathname, zones)
  const nonHomeZones = zones.filter((z) => !z.isHome)
  const latestActiveFrame = isFlying ? getLatestFlightLiveFrame() : null
  const initialArrowPoint = activeFlight
    ? latestActiveFrame && latestActiveFrame.active
      ? latestActiveFrame.point
      : activeFlight.fromZone.point
    : (activeZone?.point ?? null)
  const initialArrowDeg = activeFlight
    ? Math.round(computeBearingDeg(activeFlight.fromZone.point, activeFlight.toZone.point))
    : Math.round(activeZone?.headingDeg ?? 0)

  const minimapStatus = isFlying ? (isFlightArrived ? 'arrived' : 'en-route') : 'idle'
  const minimapLabelText = isFlying
    ? isFlightArrived
      ? activeFlight.toZone.zoneCode
      : 'BAY WORLD · EN ROUTE'
    : 'BAY WORLD · Mở bản đồ'

  return (
    <button
      type="button"
      data-testid="bay-world-minimap"
      data-theme="dark"
      data-flight-active={isFlying ? 'true' : undefined}
      data-minimap-status={minimapStatus}
      aria-haspopup="dialog"
      aria-expanded={isMapOpen}
      aria-controls="bay-world-map-dialog"
      onClick={(event) => openBayWorldMap(event.currentTarget)}
      className="bay-world-minimap"
    >
      <svg
        viewBox={`0 0 ${BAY_WORLD_MAP_VIEWBOX.width} ${BAY_WORLD_MAP_VIEWBOX.height}`}
        className="bay-world-minimap-svg"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
      >
        {STATIC_BAY_WORLD_CONTOURS.map((contour) => (
          <path
            key={contour.id}
            d={contour.d}
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="1"
          />
        ))}

        {BAY_WORLD_RANGE_RINGS.map((ring) => (
          <circle
            key={ring.distanceM}
            cx={BAY_WORLD_MAP_VIEWBOX.homeX}
            cy={BAY_WORLD_MAP_VIEWBOX.homeY}
            r={ring.radius}
            fill="none"
            stroke="rgba(255, 72, 0, 0.32)"
            strokeWidth="1"
            strokeDasharray="4 5"
          />
        ))}

        {nonHomeZones.map((zone) => (
          <line
            key={`mini-line-${zone.zoneCode}`}
            x1={BAY_WORLD_MAP_VIEWBOX.homeX}
            y1={BAY_WORLD_MAP_VIEWBOX.homeY}
            x2={zone.point.x}
            y2={zone.point.y}
            stroke="rgba(255, 255, 255, 0.22)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
        ))}

        {/* Active flight trajectory vector */}
        {activeFlight ? (
          <line
            data-testid="bay-world-minimap-flight-path"
            x1={activeFlight.fromZone.point.x}
            y1={activeFlight.fromZone.point.y}
            x2={activeFlight.toZone.point.x}
            y2={activeFlight.toZone.point.y}
            stroke="var(--accent)"
            strokeWidth="2.5"
            strokeDasharray="5 4"
          />
        ) : null}

        {/* Homepoint square */}
        <rect
          x={BAY_WORLD_MAP_VIEWBOX.homeX - 5}
          y={BAY_WORLD_MAP_VIEWBOX.homeY - 5}
          width={10}
          height={10}
          fill={activeZone?.isHome && !isFlying ? 'var(--accent)' : 'var(--chrome)'}
          stroke={activeZone?.isHome && !isFlying ? 'var(--accent)' : 'var(--text)'}
          strokeWidth="2"
        />

        {/* Non-home zone markers */}
        {nonHomeZones.map((zone) => {
          const isCurrent = isFlying
            ? activeFlight.toZone.zoneCode === zone.zoneCode
            : activeZone?.zoneCode === zone.zoneCode
          return (
            <g
              key={`mini-pt-${zone.zoneCode}`}
              transform={`translate(${zone.point.x} ${zone.point.y})`}
            >
              {isCurrent ? (
                <circle
                  r={13}
                  fill="rgba(255, 72, 0, 0.22)"
                  stroke="var(--accent)"
                  strokeWidth="1.5"
                />
              ) : null}
              <rect
                x={-4.5}
                y={-4.5}
                width={9}
                height={9}
                transform="rotate(45)"
                fill={isCurrent ? 'var(--accent)' : 'var(--chrome)'}
                stroke="var(--accent)"
                strokeWidth="2"
              />
            </g>
          )
        })}

        {/* Current-position / en-route orange arrow marker */}
        {initialArrowPoint ? (
          <g
            ref={arrowGroupRef}
            data-testid="bay-world-minimap-arrow"
            transform={`translate(${initialArrowPoint.x} ${initialArrowPoint.y}) rotate(${initialArrowDeg})`}
          >
            <path
              d="M0 -13L7 6L0 2L-7 6L0 -13Z"
              fill="var(--accent)"
              stroke="var(--chrome)"
              strokeWidth="1.5"
            />
          </g>
        ) : null}
      </svg>

      <span className="bay-world-minimap-label">
        <span className="bay-world-minimap-dot" aria-hidden="true" />
        <span className="truncate">{minimapLabelText}</span>
      </span>
    </button>
  )
}
