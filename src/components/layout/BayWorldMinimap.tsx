'use client'

import { usePathname } from 'next/navigation'
import React from 'react'

import {
  BAY_WORLD_MAP_VIEWBOX,
  BAY_WORLD_RANGE_RINGS,
  type BayWorldZone,
  shouldShowBayWorldMinimap,
  STATIC_BAY_WORLD_CONTOURS,
  zoneForPath,
} from '@/lib/bay-world'

import { useBayWorld } from './BayWorldContext'

export interface BayWorldMinimapProps {
  zones: readonly BayWorldZone[]
}

/**
 * NAV-02: Compact bottom-right tactical minimap trigger (`width: 168px`, `right: 12px`, `bottom: 60px`).
 * - Hidden on `/login`, `/register`, `/account`, and course detail/registration routes.
 * - Below 700px hides the miniature SVG and displays only the compact text label.
 */
export function BayWorldMinimap({ zones }: BayWorldMinimapProps) {
  const pathname = usePathname()
  const { enabled, isMapOpen, openBayWorldMap } = useBayWorld()

  if (!enabled || !shouldShowBayWorldMinimap(pathname)) {
    return null
  }

  const activeZone = zoneForPath(pathname, zones)
  const nonHomeZones = zones.filter((z) => !z.isHome)

  return (
    <button
      type="button"
      data-testid="bay-world-minimap"
      data-theme="dark"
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

        {/* Homepoint square */}
        <rect
          x={BAY_WORLD_MAP_VIEWBOX.homeX - 5}
          y={BAY_WORLD_MAP_VIEWBOX.homeY - 5}
          width={10}
          height={10}
          fill={activeZone?.isHome ? 'var(--accent)' : 'var(--chrome)'}
          stroke={activeZone?.isHome ? 'var(--accent)' : 'var(--text)'}
          strokeWidth="2"
        />

        {/* Non-home zone markers */}
        {nonHomeZones.map((zone) => {
          const isCurrent = activeZone?.zoneCode === zone.zoneCode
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
      </svg>

      <span className="bay-world-minimap-label">
        <span className="bay-world-minimap-dot" aria-hidden="true" />
        <span>BAY WORLD · Mở bản đồ</span>
      </span>
    </button>
  )
}
