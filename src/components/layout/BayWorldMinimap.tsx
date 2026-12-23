'use client'

import { usePathname } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import {
  BAY_WORLD_MAP_VIEWBOX,
  BAY_WORLD_PING_MAX_RADIUS,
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
  /** Optional tabIndex forwarded when unified mobile floating cluster is hidden */
  buttonTabIndex?: number
}

/**
 * NAV-02 / NAV-03 / NAV-04 / NAV-05 / FIX-06: Tactical BAY World minimap trigger:
 * - Desktop (`>= 700px`): compact bottom-right tactical SVG minimap (`width: 168px`, `right: 12px`, `bottom: 60px`)
 *   with footer-avoidance lift via IntersectionObserver.
 * - Mobile (`< 700px`): 48x48 circular icon-only button (`aria-label="Mở bản đồ BAY World"`) inside
 *   the unified `FloatingCluster` container (no text bar, no separate footer lift).
 * - Hidden on clean transactional routes (`/login/`, `/register/`, `/account/`, `/dang-ky/`,
 *   `/courses/<slug>/`) via `isCleanModeRoute` (single source of truth).
 */
export function BayWorldMinimap({ zones, buttonTabIndex }: BayWorldMinimapProps) {
  const pathname = usePathname()
  const { enabled, isMapOpen, activeFlight, landingState, openBayWorldMap } = useBayWorld()
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const arrowGroupRef = useRef<SVGGElement | null>(null)
  const [arrivedFlightId, setArrivedFlightId] = useState<number | null>(null)
  const [isDocumentHidden, setIsDocumentHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden,
  )
  const [footerAvoidance, setFooterAvoidance] = useState<{
    offsetY: number
    compact: boolean
    avoiding: boolean
  }>({ offsetY: 0, compact: false, avoiding: false })

  const isFlying = activeFlight !== null
  const isFlightArrived = Boolean(
    activeFlight &&
    (arrivedFlightId === activeFlight.id || landingState?.flightId === activeFlight.id),
  )

  const isVisible = enabled && !isCleanModeRoute(pathname, enabled)

  useEffect(() => {
    if (!isVisible || typeof document === 'undefined') {
      return
    }
    const syncVisibility = () => {
      setIsDocumentHidden(document.hidden)
    }
    document.addEventListener('visibilitychange', syncVisibility)
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility)
    }
  }, [isVisible])

  // HOME-01 Fix 4 (NAV-05): Observe footer#footer with IntersectionObserver so the fixed minimap
  // (and FloatingContacts above it) lift cleanly above the footer via GPU translate3d (zero CLS)
  // and never overlap the footer contact block on desktop (1440px) or mobile (390px).
  useEffect(() => {
    if (!isVisible || typeof window === 'undefined') {
      return
    }
    const footer = document.getElementById('footer')
    if (!footer || typeof IntersectionObserver !== 'function') {
      return
    }

    let isFooterInView = false
    let rafId: number | null = null

    const clearAvoidance = () => {
      document.documentElement.style.removeProperty('--bay-minimap-offset-y')
      document.documentElement.style.removeProperty('--bay-floating-offset-y')
      setFooterAvoidance((prev) =>
        prev.offsetY === 0 && !prev.compact && !prev.avoiding
          ? prev
          : { offsetY: 0, compact: false, avoiding: false },
      )
    }

    const computeAvoidance = () => {
      rafId = null
      if (!isFooterInView) {
        clearAvoidance()
        return
      }

      const footerRect = footer.getBoundingClientRect()
      const vh = window.innerHeight
      const vw = window.innerWidth

      // FIX-06: Mobile (< 700px) uses the unified FloatingCluster scroll/avoid logic instead of
      // lifting a separate text-bar minimap above the footer.
      if (vw < 700 || footerRect.top >= vh) {
        clearAvoidance()
        return
      }

      const defaultBottomY = vh - 60
      let offsetY = 0
      let floatingOffsetY = 0
      let compact = false

      const desiredBottomY = footerRect.top - 16
      const maxUpwardTravel = Math.max(0, defaultBottomY - 124)

      if (desiredBottomY < defaultBottomY) {
        const rawLift = Math.ceil(defaultBottomY - desiredBottomY)
        // Collapse minimap to its compact text bar when footer enters view so it sits
        // cleanly between ClosingCtaBand's CTA and footer#footer with zero overlap on either.
        compact = true
        offsetY = -Math.min(rawLift, maxUpwardTravel)
        const maxFloatingLift = Math.max(0, vh - 232 - 124)
        floatingOffsetY = -Math.min(rawLift, maxFloatingLift)
      }

      document.documentElement.style.setProperty('--bay-minimap-offset-y', `${offsetY}px`)
      document.documentElement.style.setProperty('--bay-floating-offset-y', `${floatingOffsetY}px`)
      setFooterAvoidance((prev) =>
        prev.offsetY === offsetY && prev.compact === compact && prev.avoiding
          ? prev
          : { offsetY, compact, avoiding: true },
      )
    }

    const scheduleCompute = () => {
      if (rafId !== null) {
        return
      }
      rafId = window.requestAnimationFrame(computeAvoidance)
    }

    const attachScrollListeners = () => {
      window.addEventListener('scroll', scheduleCompute, { passive: true })
      window.addEventListener('resize', scheduleCompute, { passive: true })
    }

    const detachScrollListeners = () => {
      window.removeEventListener('scroll', scheduleCompute)
      window.removeEventListener('resize', scheduleCompute)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (!entry) return
        if (entry.isIntersecting) {
          if (!isFooterInView) {
            isFooterInView = true
            attachScrollListeners()
          }
          scheduleCompute()
        } else {
          if (isFooterInView) {
            isFooterInView = false
            detachScrollListeners()
          }
          clearAvoidance()
        }
      },
      { threshold: 0 },
    )

    observer.observe(footer)

    return () => {
      observer.disconnect()
      detachScrollListeners()
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      document.documentElement.style.removeProperty('--bay-minimap-offset-y')
      document.documentElement.style.removeProperty('--bay-floating-offset-y')
    }
  }, [isVisible, pathname])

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

  if (!isVisible) {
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
      ref={buttonRef}
      type="button"
      data-testid="bay-world-minimap"
      data-theme="dark"
      data-flight-active={isFlying ? 'true' : undefined}
      data-minimap-status={minimapStatus}
      data-footer-avoiding={footerAvoidance.avoiding ? 'true' : undefined}
      data-footer-compact={footerAvoidance.compact ? 'true' : undefined}
      data-animations-paused={isDocumentHidden ? 'true' : undefined}
      aria-label="Mở bản đồ BAY World"
      aria-haspopup="dialog"
      aria-expanded={isMapOpen}
      aria-controls="bay-world-map-dialog"
      tabIndex={buttonTabIndex}
      onClick={(event) => openBayWorldMap(event.currentTarget)}
      className="bay-world-minimap"
    >
      {/* Mobile (<700px) circular icon-only map trigger — same icon as SiteHeader */}
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="bay-world-minimap-mobile-icon"
      >
        <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
        <line x1="9" y1="3" x2="9" y2="18" />
        <line x1="15" y1="6" x2="15" y2="21" />
      </svg>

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

        {/* UI-12: Subtle minimap radar ping (opacity max 0.35, 8s cycle, no diamond catch-wave) */}
        <g
          className="bay-world-minimap-ping-group"
          transform={`translate(${BAY_WORLD_MAP_VIEWBOX.homeX} ${BAY_WORLD_MAP_VIEWBOX.homeY})`}
          aria-hidden="true"
        >
          <circle
            data-testid="bay-world-minimap-ping"
            className="bay-world-minimap-ping"
            cx={0}
            cy={0}
            r={BAY_WORLD_PING_MAX_RADIUS}
            fill="none"
            vectorEffect="non-scaling-stroke"
            aria-hidden="true"
          />
        </g>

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
