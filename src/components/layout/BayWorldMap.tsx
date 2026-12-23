'use client'

import { usePathname, useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  BAY_WORLD_GRID_LINES,
  BAY_WORLD_HOME_LABEL_DEFAULT,
  BAY_WORLD_MAP_VIEWBOX,
  BAY_WORLD_PING_MAX_RADIUS,
  BAY_WORLD_RANGE_RINGS,
  type BayWorldZone,
  formatDistance,
  formatRadarPingDelay,
  STATIC_BAY_WORLD_CONTOURS,
  zoneButtonPositionPercent,
  zoneForPath,
} from '@/lib/bay-world'

import { useBayWorld } from './BayWorldContext'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getClientRects().length > 0 &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hasAttribute('disabled'),
  )
}

function isFocusVisibleElement(
  element: HTMLElement,
  lastModality: 'keyboard' | 'pointer',
): boolean {
  try {
    if (element.matches(':focus-visible')) {
      return true
    }
  } catch {
    return lastModality === 'keyboard'
  }
  return lastModality === 'keyboard'
}

export interface BayWorldMapProps {
  open: boolean
  onClose: () => void
  zones: readonly BayWorldZone[]
  homeLabel?: string
  returnFocusRef?: React.RefObject<HTMLElement | null>
}

/**
 * NAV-02: Full-screen BAY World tactical navigation map dialog.
 * - Loaded lazily via `next/dynamic` only on first open.
 * - 400×300 SVG tactical radar (50px grid, static contours, 500m/1km/1.5km rings, radial lines)
 *   paired with real HTML `<button>` zone targets positioned at exact `% = x/4, y/3`.
 * - Below 620px: hides SVG stage and renders accessible list of buttons (min-height >= 48px).
 * - Traps focus, locks background scroll, closes on Esc, restores focus to opener.
 */
export function BayWorldMap({
  open,
  onClose,
  zones,
  homeLabel = BAY_WORLD_HOME_LABEL_DEFAULT,
  returnFocusRef,
}: BayWorldMapProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { enabled: bayWorldContextEnabled, flyTo } = useBayWorld()

  const dialogRef = useRef<HTMLDivElement>(null)
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const wasOpenRef = useRef(false)
  const skipFocusRestoreRef = useRef(false)
  const focusModalityRef = useRef<'keyboard' | 'pointer'>('keyboard')
  const [hoveredZoneCode, setHoveredZoneCode] = useState<string | null>(null)
  const [focusedZoneCode, setFocusedZoneCode] = useState<string | null>(null)
  const [isDocumentHidden, setIsDocumentHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  )

  const activeZone = zoneForPath(pathname, zones)
  const activeRadialZoneCode = hoveredZoneCode ?? focusedZoneCode

  const handleClose = useCallback(() => {
    skipFocusRestoreRef.current = false
    setHoveredZoneCode(null)
    setFocusedZoneCode(null)
    onClose()
  }, [onClose])

  const handleSelectZone = useCallback(
    (zone: BayWorldZone) => {
      skipFocusRestoreRef.current = true
      setHoveredZoneCode(null)
      setFocusedZoneCode(null)
      onClose()
      if (bayWorldContextEnabled) {
        flyTo(zone.href)
        return
      }
      if (zone.href.startsWith('http://') || zone.href.startsWith('https://')) {
        window.open(zone.href, '_blank', 'noopener,noreferrer')
        return
      }
      router.push(zone.href)
    },
    [bayWorldContextEnabled, flyTo, onClose, router],
  )

  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        if (!skipFocusRestoreRef.current) {
          returnFocusRef?.current?.focus()
        }
        skipFocusRestoreRef.current = false
      }
      return
    }

    wasOpenRef.current = true
    skipFocusRestoreRef.current = false
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()

    const syncVisibility = () => {
      setIsDocumentHidden(document.hidden)
    }
    document.addEventListener('visibilitychange', syncVisibility)

    const onPointerDown = () => {
      focusModalityRef.current = 'pointer'
    }

    const onKeyDown = (event: KeyboardEvent) => {
      focusModalityRef.current = 'keyboard'
      if (event.key === 'Escape') {
        event.preventDefault()
        handleClose()
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const container = dialogRef.current
      if (!container) {
        return
      }

      const focusables = getFocusableElements(container)
      if (focusables.length === 0) {
        event.preventDefault()
        container.focus()
        return
      }

      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement as HTMLElement | null

      if (event.shiftKey) {
        if (!active || active === first || !container.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !container.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('visibilitychange', syncVisibility)
      document.body.style.overflow = previousOverflow
    }
  }, [open, handleClose, returnFocusRef])

  if (!open || typeof document === 'undefined') {
    return null
  }

  const activeMarkerPos = activeZone ? zoneButtonPositionPercent(activeZone.point) : null
  const nonHomeZones = zones.filter((z) => !z.isHome)

  return createPortal(
    <div
      ref={dialogRef}
      id="bay-world-map-dialog"
      data-testid="bay-world-map-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bay-world-map-title"
      aria-describedby="bay-world-map-subtitle"
      tabIndex={-1}
      data-theme="dark"
      data-animations-paused={isDocumentHidden ? 'true' : undefined}
      className="bay-world-map-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose()
        }
      }}
    >
      <div className="bay-world-map-shell">
        <div className="bay-world-map-header">
          <div className="min-w-0">
            <h2 id="bay-world-map-title" className="bay-world-map-title">
              BAY World
            </h2>
            <p id="bay-world-map-subtitle" className="bay-world-map-subtitle">
              Bấm một khu vực để bay tới. Phím M để mở hoặc đóng.
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            data-testid="bay-world-map-close"
            onClick={handleClose}
            className="bay-world-map-close-btn"
          >
            <span>Đóng bản đồ</span>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M6 18 18 6" />
            </svg>
          </button>
        </div>

        {/* Desktop & tablet tactical 4:3 radar map (>= 620px) */}
        <div className="bay-world-map-stage-wrap">
          <div className="bay-world-map-stage" data-testid="bay-world-map-stage">
            <svg
              viewBox={`0 0 ${BAY_WORLD_MAP_VIEWBOX.width} ${BAY_WORLD_MAP_VIEWBOX.height}`}
              className="bay-world-map-svg"
              aria-hidden="true"
              preserveAspectRatio="xMidYMid meet"
            >
              {/* Faint 50px tactical grid */}
              <g className="bay-world-map-grid">
                {BAY_WORLD_GRID_LINES.vertical.map((x) => (
                  <line
                    key={`gx-${x}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={BAY_WORLD_MAP_VIEWBOX.height}
                    stroke="rgba(255, 255, 255, 0.06)"
                    strokeWidth="0.6"
                  />
                ))}
                {BAY_WORLD_GRID_LINES.horizontal.map((y) => (
                  <line
                    key={`gy-${y}`}
                    x1={0}
                    y1={y}
                    x2={BAY_WORLD_MAP_VIEWBOX.width}
                    y2={y}
                    stroke="rgba(255, 255, 255, 0.06)"
                    strokeWidth="0.6"
                  />
                ))}
              </g>

              {/* Static deterministic topographic contours */}
              <g className="bay-world-map-contours">
                {STATIC_BAY_WORLD_CONTOURS.map((contour) => (
                  <path
                    key={contour.id}
                    d={contour.d}
                    data-testid="bay-world-map-contour"
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.1)"
                    strokeWidth={contour.level === 3 ? '0.9' : '0.65'}
                  />
                ))}
              </g>

              {/* 3 dashed orange range rings around Homepoint: 500m, 1km, 1.5km */}
              <g className="bay-world-map-rings">
                {BAY_WORLD_RANGE_RINGS.map((ring) => (
                  <g key={ring.distanceM}>
                    <circle
                      data-testid="bay-world-map-ring"
                      cx={BAY_WORLD_MAP_VIEWBOX.homeX}
                      cy={BAY_WORLD_MAP_VIEWBOX.homeY}
                      r={ring.radius}
                      fill="none"
                      stroke="rgba(255, 72, 0, 0.34)"
                      strokeWidth="0.8"
                      strokeDasharray="3 4"
                    />
                    <text
                      x={BAY_WORLD_MAP_VIEWBOX.homeX + 4}
                      y={BAY_WORLD_MAP_VIEWBOX.homeY - ring.radius + 9}
                      fill="rgba(255, 122, 69, 0.85)"
                      fontSize="7"
                      fontFamily="var(--font-technical)"
                    >
                      {ring.label}
                    </text>
                  </g>
                ))}
              </g>

              {/* Faint dashed radial lines from Homepoint to each zone */}
              <g className="bay-world-map-radials">
                {nonHomeZones.map((zone) => {
                  const isRadialActive = activeRadialZoneCode === zone.zoneCode
                  return (
                    <line
                      key={`radial-${zone.zoneCode}`}
                      data-testid="bay-world-map-radial"
                      data-zone-code={zone.zoneCode}
                      x1={BAY_WORLD_MAP_VIEWBOX.homeX}
                      y1={BAY_WORLD_MAP_VIEWBOX.homeY}
                      x2={zone.point.x}
                      y2={zone.point.y}
                      className={`bay-world-map-radial${isRadialActive ? ' active' : ''}`}
                    />
                  )
                })}
              </g>

              {/* UI-12: Single radar ping wave expanding from Homepoint to 1.5km ring (3.5s cycle) */}
              <g
                className="bay-world-map-ping-group"
                transform={`translate(${BAY_WORLD_MAP_VIEWBOX.homeX} ${BAY_WORLD_MAP_VIEWBOX.homeY})`}
                aria-hidden="true"
              >
                <circle
                  data-testid="bay-world-map-ping"
                  className="bay-world-map-ping"
                  cx={0}
                  cy={0}
                  r={BAY_WORLD_PING_MAX_RADIUS}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  aria-hidden="true"
                />
              </g>

              {/* Subtle compass axis markers */}
              <g
                fill="rgba(255, 255, 255, 0.35)"
                fontSize="7"
                fontFamily="var(--font-technical)"
                textAnchor="middle"
              >
                <text x={200} y={11}>
                  N
                </text>
                <text x={200} y={295}>
                  S
                </text>
                <text x={391} y={152}>
                  E
                </text>
                <text x={9} y={152}>
                  W
                </text>
              </g>
            </svg>

            {/* Current-location orange arrow marker */}
            {activeZone && activeMarkerPos ? (
              <span
                className="bay-world-map-current-marker"
                data-testid="bay-world-map-current-marker"
                data-zone-code={activeZone.zoneCode}
                aria-hidden="true"
                style={{
                  left: `${activeMarkerPos.leftPct}%`,
                  top: `${activeMarkerPos.topPct}%`,
                }}
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                  <path d="M8 14L2.5 3.5L8 6.2L13.5 3.5L8 14Z" fill="var(--accent)" />
                </svg>
              </span>
            ) : null}

            {/* Interactive HTML zone buttons positioned by exact % = x/4, y/3 */}
            {zones.map((zone) => {
              const { leftPct, topPct } = zoneButtonPositionPercent(zone.point)
              const isCurrent = activeZone?.zoneCode === zone.zoneCode
              const displayLabel = zone.isHome ? 'Trang chủ' : zone.label
              const metaLine = `${zone.zoneCode} · D ${formatDistance(zone.distanceM)}`
              const pingDelay = zone.isHome ? undefined : formatRadarPingDelay(zone.point)

              return (
                <button
                  key={`${zone.zoneCode}-${zone.href}`}
                  type="button"
                  data-testid="bay-world-map-zone"
                  data-zone-code={zone.zoneCode}
                  data-label-side={zone.mapLabelSide}
                  data-active={isCurrent ? 'true' : undefined}
                  aria-current={isCurrent ? 'page' : undefined}
                  aria-label={`${displayLabel} — ${metaLine}${isCurrent ? ' (trang hiện tại)' : ''}`}
                  onClick={() => handleSelectZone(zone)}
                  onMouseEnter={!zone.isHome ? () => setHoveredZoneCode(zone.zoneCode) : undefined}
                  onMouseLeave={
                    !zone.isHome
                      ? () => setHoveredZoneCode((prev) => (prev === zone.zoneCode ? null : prev))
                      : undefined
                  }
                  onFocus={
                    !zone.isHome
                      ? (event) => {
                          if (
                            isFocusVisibleElement(event.currentTarget, focusModalityRef.current)
                          ) {
                            setFocusedZoneCode(zone.zoneCode)
                          }
                        }
                      : undefined
                  }
                  onBlur={
                    !zone.isHome
                      ? () => setFocusedZoneCode((prev) => (prev === zone.zoneCode ? null : prev))
                      : undefined
                  }
                  className={`bay-world-map-node bay-world-map-node--${zone.mapLabelSide}${
                    isCurrent ? ' bay-world-map-node--active' : ''
                  }`}
                  style={
                    {
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      ...(pingDelay ? { '--ping-delay': pingDelay } : {}),
                    } as React.CSSProperties
                  }
                >
                  {zone.isHome ? (
                    <span className="bay-world-map-home-sq" aria-hidden="true">
                      H
                    </span>
                  ) : (
                    <span className="bay-world-map-diamond" aria-hidden="true" />
                  )}

                  <span className="bay-world-map-node-label">
                    <span className="bay-world-map-node-name">{displayLabel}</span>
                    <span className="bay-world-map-node-meta">{metaLine}</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Mobile list fallback (< 620px): buttons >= 48px height */}
        <nav aria-label={`Danh sách khu vực ${homeLabel}`} className="bay-world-map-mobile-list">
          {zones.map((zone) => {
            const isCurrent = activeZone?.zoneCode === zone.zoneCode
            const displayLabel = zone.isHome ? 'Trang chủ' : zone.label
            const distText = `D ${formatDistance(zone.distanceM)}`

            return (
              <button
                key={`mobile-${zone.zoneCode}-${zone.href}`}
                type="button"
                data-testid="bay-world-map-mobile-zone"
                data-zone-code={zone.zoneCode}
                data-active={isCurrent ? 'true' : undefined}
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => handleSelectZone(zone)}
                className={`bay-world-map-mobile-btn${
                  isCurrent ? ' bay-world-map-mobile-btn--active' : ''
                }`}
              >
                <span className="bay-world-map-mobile-btn-left">
                  {zone.isHome ? (
                    <span className="bay-world-map-home-sq" aria-hidden="true">
                      H
                    </span>
                  ) : (
                    <span className="bay-world-map-diamond" aria-hidden="true" />
                  )}
                  <span className="bay-world-map-mobile-btn-text">
                    <span className="bay-world-map-mobile-btn-name">{displayLabel}</span>
                    <span className="bay-world-map-mobile-btn-code">{zone.zoneCode}</span>
                  </span>
                </span>
                <span className="bay-world-map-mobile-btn-dist">{distText}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </div>,
    document.body,
  )
}
