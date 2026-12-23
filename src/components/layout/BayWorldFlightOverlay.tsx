'use client'

import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { type BayWorldZone, cardinal, formatDistance, normalizeBayWorldPath } from '@/lib/bay-world'
import {
  computeFlightDpr,
  FLIGHT_ARRIVAL_START,
  FLIGHT_MAX_HOLD_MS,
  FLIGHT_NAVIGATE_PROGRESS,
  type FlightFrameSample,
  type FlightMode,
  publishFlightLiveFrame,
  sampleFlightFrame,
} from '@/lib/bay-world-flight'
import {
  buildBayWorldHorizonPalette,
  drawBayWorldHorizonFrame,
} from '@/lib/bay-world-horizon-renderer'
import { FPV_HORIZON_RATIO } from '@/lib/fpv-horizon'

export interface ActiveBayWorldFlight {
  id: number
  mode: FlightMode
  destination: string
  destinationPathname: string
  fromZone: BayWorldZone
  toZone: BayWorldZone
  durationMs: number
  flightDistanceM: number
  needsRouterPush: boolean
}

export interface BayWorldFlightOverlayProps {
  flight: ActiveBayWorldFlight
  committedPathname: string
  onMidpointNavigate: (flightId: number, destination: string) => void
  onArrivalStart?: (flightId: number) => void
  onComplete: (flightId: number) => void
}

const CRUISE_GRID_SPEED_UNITS_PER_SEC = 18
const COMPASS_PX_PER_DEG = 3.2

const COMPASS_TICKS: ReadonlyArray<{ deg: number; major: boolean; label: string | null }> = (() => {
  const list: Array<{ deg: number; major: boolean; label: string | null }> = []
  for (let deg = -180; deg <= 540; deg += 15) {
    const major = ((deg % 45) + 45) % 45 === 0
    list.push({
      deg,
      major,
      label: major ? cardinal(deg) : null,
    })
  }
  return list
})()

function formatCompassReadout(headingDeg: number): string {
  const rounded = ((Math.round(headingDeg) % 360) + 360) % 360
  return `${rounded}° ${cardinal(rounded)}`
}

function getZoneDisplayLabel(zone: BayWorldZone): string {
  return zone.isHome ? 'Trang chủ' : zone.label
}

function readDeterministicFreezeT(): number | null {
  if (typeof document === 'undefined') {
    return null
  }
  const raw = document.documentElement.dataset.bayFlightFreezeT
  if (raw === undefined || raw === '') {
    return null
  }
  const parsed = Number(raw)
  if (!Number.isFinite(parsed)) {
    return null
  }
  return Math.max(0, Math.min(1, parsed))
}

/**
 * NAV-03 / NAV-04: Full-screen BAY World cross-zone flight overlay.
 * - Loaded via `next/dynamic` (never part of initial bundle).
 * - Mounted ONLY during an active flight; unmounts & cancels RAF cleanly when done.
 * - Shares `drawBayWorldHorizonFrame` (built on `src/lib/fpv-horizon.ts`) with `BayWorldZoneHero`
 *   so flight arrival blends seamlessly into the destination Zone Hero with full-bleed ground grid
 *   on both desktop and tall portrait mobile viewports (390×844, 360×740).
 * - `aria-hidden="true"`, `pointer-events: none`, never steals keyboard focus.
 */
export function BayWorldFlightOverlay({
  flight,
  committedPathname,
  onMidpointNavigate,
  onArrivalStart,
  onComplete,
}: BayWorldFlightOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const compassTrackRef = useRef<HTMLDivElement | null>(null)
  const headingTextRef = useRef<HTMLDivElement | null>(null)
  const distanceValueRef = useRef<HTMLSpanElement | null>(null)
  const progressFillRef = useRef<HTMLDivElement | null>(null)

  const committedRef = useRef(
    normalizeBayWorldPath(committedPathname) === flight.destinationPathname,
  )
  const onMidpointRef = useRef(onMidpointNavigate)
  const onArrivalStartRef = useRef(onArrivalStart)
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    committedRef.current = normalizeBayWorldPath(committedPathname) === flight.destinationPathname
  }, [committedPathname, flight.destinationPathname])

  useEffect(() => {
    onMidpointRef.current = onMidpointNavigate
  }, [onMidpointNavigate])

  useEffect(() => {
    onArrivalStartRef.current = onArrivalStart
  }, [onArrivalStart])

  useEffect(() => {
    onCompleteRef.current = onComplete
  }, [onComplete])

  useEffect(() => {
    const overlay = overlayRef.current
    const canvas = canvasRef.current
    if (!overlay || !canvas || typeof window === 'undefined') {
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      if (flight.needsRouterPush) {
        onMidpointRef.current(flight.id, flight.destination)
      }
      onArrivalStartRef.current?.(flight.id)
      onCompleteRef.current(flight.id)
      return
    }

    const palette = buildBayWorldHorizonPalette(overlay)

    let width = Math.max(1, Math.round(window.innerWidth))
    let height = Math.max(1, Math.round(window.innerHeight))
    let dpr = computeFlightDpr(width, window.devicePixelRatio || 1)

    const syncCanvasSize = (): void => {
      const nextWidth = Math.max(1, Math.round(window.innerWidth))
      const nextHeight = Math.max(1, Math.round(window.innerHeight))
      const nextDpr = computeFlightDpr(nextWidth, window.devicePixelRatio || 1)
      if (
        nextWidth === width &&
        nextHeight === height &&
        nextDpr === dpr &&
        canvas.width === Math.round(nextWidth * nextDpr) &&
        canvas.height === Math.round(nextHeight * nextDpr)
      ) {
        return
      }
      width = nextWidth
      height = nextHeight
      dpr = nextDpr
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
    }

    const drawScene = (sample: FlightFrameSample, forwardOffset: number): void => {
      const yawLead = Math.max(
        -8,
        Math.min(8, (sample.headingDeltaDeg / 18) * Math.sin(sample.t * Math.PI)),
      )
      const pitchCruise = -1.6 * Math.sin(sample.t * Math.PI)

      drawBayWorldHorizonFrame(ctx, palette, {
        width,
        height,
        dpr,
        headingDeg: sample.headingDeg,
        yawDeg: yawLead,
        pitchDeg: pitchCruise,
        rollDeg: sample.rollDeg,
        forwardOffset,
      })
    }

    let arrivalNotified = false
    const notifyArrivalOnce = (sample: FlightFrameSample): void => {
      if (!arrivalNotified && (sample.phase === 'arrival' || sample.t >= FLIGHT_ARRIVAL_START)) {
        arrivalNotified = true
        onArrivalStartRef.current?.(flight.id)
      }
    }

    const applyHudAndTelemetry = (sample: FlightFrameSample): void => {
      overlay.style.opacity = sample.opacity.toFixed(3)
      overlay.setAttribute('data-flight-phase', sample.phase)
      overlay.setAttribute('data-flight-progress', sample.t.toFixed(3))

      if (compassTrackRef.current) {
        const shiftPx = -(sample.headingDeg * COMPASS_PX_PER_DEG)
        compassTrackRef.current.style.transform = `translate3d(${shiftPx.toFixed(2)}px, 0, 0)`
      }
      if (headingTextRef.current) {
        headingTextRef.current.textContent = formatCompassReadout(sample.headingDeg)
      }
      if (distanceValueRef.current) {
        distanceValueRef.current.textContent = formatDistance(sample.distanceM)
      }
      if (progressFillRef.current) {
        progressFillRef.current.style.transform = `scaleX(${sample.t.toFixed(4)})`
      }

      notifyArrivalOnce(sample)

      publishFlightLiveFrame({
        active: true,
        progress: sample.t,
        phase: sample.phase,
        distanceM: sample.distanceM,
        headingDeg: sample.headingDeg,
        bearingDeg: sample.bearingDeg,
        point: sample.point,
        fromPoint: flight.fromZone.point,
        toPoint: flight.toZone.point,
        toZoneCode: flight.toZone.zoneCode,
      })
    }

    syncCanvasSize()

    // Deterministic single-frame freeze mode for screenshot verification (unused in normal production runs)
    const freezeT = readDeterministicFreezeT()
    if (freezeT !== null) {
      const frozenSample = sampleFlightFrame({
        fromZone: flight.fromZone,
        toZone: flight.toZone,
        t: freezeT,
        mode: flight.mode,
      })
      if (
        flight.needsRouterPush &&
        freezeT >= FLIGHT_NAVIGATE_PROGRESS &&
        document.documentElement.dataset.bayFlightFreezePush === '1'
      ) {
        onMidpointRef.current(flight.id, flight.destination)
      }
      drawScene(frozenSample, freezeT * CRUISE_GRID_SPEED_UNITS_PER_SEC)
      applyHudAndTelemetry(frozenSample)
      return () => {
        publishFlightLiveFrame({
          active: false,
          progress: 1,
          phase: 'arrival',
          distanceM: flight.toZone.distanceM,
          headingDeg: flight.toZone.headingDeg,
          bearingDeg: frozenSample.bearingDeg,
          point: flight.toZone.point,
          fromPoint: flight.fromZone.point,
          toPoint: flight.toZone.point,
          toZoneCode: flight.toZone.zoneCode,
        })
      }
    }

    let rafId: number | null = null
    let cancelled = false
    let pushed = !flight.needsRouterPush
    let startMs = 0
    let lastFrameMs = 0
    let holdStartMs: number | null = null
    let arrivalResumeMs: number | null = null
    let zScroll = 0

    const durationMs = Math.max(120, flight.durationMs)
    const arrivalDurationMs = durationMs * (1 - FLIGHT_ARRIVAL_START)

    const finishFlight = (): void => {
      if (cancelled) {
        return
      }
      cancelled = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      onCompleteRef.current(flight.id)
    }

    const tick = (nowMs: number): void => {
      rafId = null
      if (cancelled) {
        return
      }

      if (startMs === 0) {
        startMs = nowMs
        lastFrameMs = nowMs
      }

      const dtSec = Math.min(0.08, Math.max(0.001, (nowMs - lastFrameMs) / 1000))
      lastFrameMs = nowMs

      const elapsedMs = nowMs - startMs
      const rawT = elapsedMs / durationMs

      // Trigger Next.js navigation right at 50% of flight (prefetched on click)
      if (!pushed && rawT >= FLIGHT_NAVIGATE_PROGRESS) {
        pushed = true
        onMidpointRef.current(flight.id, flight.destination)
      }

      let t: number
      if (rawT < FLIGHT_ARRIVAL_START) {
        t = Math.max(0, rawT)
      } else if (!committedRef.current) {
        // Destination route has not committed yet at 70%: hold smoothly in FLIGHT up to 2.5s max
        if (holdStartMs === null) {
          holdStartMs = nowMs
        }
        const holdElapsedMs = nowMs - holdStartMs
        if (holdElapsedMs >= FLIGHT_MAX_HOLD_MS) {
          finishFlight()
          return
        }
        t = FLIGHT_ARRIVAL_START - 0.001
      } else if (holdStartMs !== null) {
        // Route committed after holding -> smoothly resume ARRIVAL from 70% to 100%
        if (arrivalResumeMs === null) {
          arrivalResumeMs = nowMs
        }
        const arrProgress = (nowMs - arrivalResumeMs) / Math.max(60, arrivalDurationMs)
        t =
          FLIGHT_ARRIVAL_START + Math.min(1, Math.max(0, arrProgress)) * (1 - FLIGHT_ARRIVAL_START)
      } else {
        t = Math.min(1, rawT)
      }

      const sample = sampleFlightFrame({
        fromZone: flight.fromZone,
        toZone: flight.toZone,
        t,
        mode: flight.mode,
      })

      zScroll += dtSec * CRUISE_GRID_SPEED_UNITS_PER_SEC * sample.forwardSpeedMultiplier
      drawScene(sample, zScroll)
      applyHudAndTelemetry(sample)

      if (t >= 1) {
        finishFlight()
        return
      }

      rafId = window.requestAnimationFrame(tick)
    }

    const handleResize = (): void => {
      syncCanvasSize()
    }
    window.addEventListener('resize', handleResize, { passive: true })

    // Draw initial frame synchronously so the overlay mounts without a blank flash
    const initialSample = sampleFlightFrame({
      fromZone: flight.fromZone,
      toZone: flight.toZone,
      t: 0,
      mode: flight.mode,
    })
    drawScene(initialSample, 0)
    applyHudAndTelemetry(initialSample)

    rafId = window.requestAnimationFrame(tick)

    return () => {
      cancelled = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      window.removeEventListener('resize', handleResize)
      publishFlightLiveFrame({
        active: false,
        progress: 1,
        phase: 'arrival',
        distanceM: flight.toZone.distanceM,
        headingDeg: flight.toZone.headingDeg,
        bearingDeg: initialSample.bearingDeg,
        point: flight.toZone.point,
        fromPoint: flight.fromZone.point,
        toPoint: flight.toZone.point,
        toZoneCode: flight.toZone.zoneCode,
      })
    }
  }, [flight])

  if (typeof document === 'undefined') {
    return null
  }

  const initialSample = sampleFlightFrame({
    fromZone: flight.fromZone,
    toZone: flight.toZone,
    t: 0,
    mode: flight.mode,
  })
  const destinationLabel = getZoneDisplayLabel(flight.toZone)
  const reticleTopPct = Math.round(FPV_HORIZON_RATIO * 100) + 4

  return createPortal(
    <div
      ref={overlayRef}
      aria-hidden="true"
      tabIndex={-1}
      data-theme="dark"
      data-testid="bay-world-flight-overlay"
      data-flight-mode={flight.mode}
      data-flight-phase={initialSample.phase}
      data-flight-from={flight.fromZone.zoneCode}
      data-flight-to={flight.toZone.zoneCode}
      className="bay-world-flight-overlay"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        tabIndex={-1}
        data-testid="bay-world-flight-canvas"
        className="bay-world-flight-canvas"
      />

      {/* Tactical JetBrains Mono HUD layered cleanly over the FPV Horizon canvas */}
      <div className="bay-world-flight-hud" aria-hidden="true">
        {/* Horizontal compass tape at 18% viewport height */}
        <div className="bay-world-flight-compass-wrap">
          <span className="bay-world-flight-compass-arrow">
            <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
              <path d="M6 8L0 0H12L6 8Z" fill="var(--accent)" />
            </svg>
          </span>
          <div className="bay-world-flight-compass-window" data-testid="bay-world-flight-compass">
            <div ref={compassTrackRef} className="bay-world-flight-compass-track">
              {COMPASS_TICKS.map((tick) => (
                <span
                  key={tick.deg}
                  className={
                    tick.major
                      ? 'bay-world-flight-compass-tick bay-world-flight-compass-tick--major'
                      : 'bay-world-flight-compass-tick'
                  }
                  style={{ left: `calc(50% + ${tick.deg * COMPASS_PX_PER_DEG}px)` }}
                >
                  <span className="bay-world-flight-compass-mark" />
                  {tick.label ? (
                    <span className="bay-world-flight-compass-cardinal">{tick.label}</span>
                  ) : null}
                </span>
              ))}
            </div>
          </div>
          <div
            ref={headingTextRef}
            className="bay-world-flight-heading"
            data-testid="bay-world-flight-heading"
          >
            {formatCompassReadout(initialSample.headingDeg)}
          </div>
        </div>

        {/* Center orange crosshair reticle aligned cleanly at viewport center */}
        <div
          className="bay-world-flight-reticle"
          data-testid="bay-world-flight-reticle"
          style={{ top: `${reticleTopPct}%` }}
        >
          <svg width="72" height="36" viewBox="0 0 72 36" fill="none">
            <line
              x1="4"
              y1="18"
              x2="24"
              y2="18"
              stroke="var(--chrome)"
              strokeWidth="4.5"
              strokeOpacity="0.65"
            />
            <line
              x1="48"
              y1="18"
              x2="68"
              y2="18"
              stroke="var(--chrome)"
              strokeWidth="4.5"
              strokeOpacity="0.65"
            />
            <path
              d="M30 14L36 22L42 14"
              stroke="var(--chrome)"
              strokeWidth="4.5"
              strokeOpacity="0.7"
              strokeLinecap="square"
            />
            <line x1="4" y1="18" x2="24" y2="18" stroke="var(--accent)" strokeWidth="2" />
            <line x1="48" y1="18" x2="68" y2="18" stroke="var(--accent)" strokeWidth="2" />
            <path
              d="M30 14L36 22L42 14"
              stroke="var(--accent)"
              strokeWidth="2.2"
              strokeLinecap="square"
            />
            <circle cx="36" cy="18" r="2" fill="var(--accent)" />
          </svg>
        </div>

        {/* Large live D telemetry + destination zone below reticle */}
        <div
          className="bay-world-flight-telemetry"
          style={{ top: `calc(${reticleTopPct}% + 44px)` }}
        >
          <div className="bay-world-flight-distance" data-testid="bay-world-flight-distance">
            <span className="bay-world-flight-d-prefix">D</span>{' '}
            <span ref={distanceValueRef}>{formatDistance(initialSample.distanceM)}</span>
          </div>
          <div className="bay-world-flight-destination" data-testid="bay-world-flight-destination">
            <span className="bay-world-flight-dest-arrow">→</span>
            <span className="bay-world-flight-dest-code">{flight.toZone.zoneCode}</span>
            <span className="bay-world-flight-dest-label">{destinationLabel}</span>
          </div>
        </div>

        {/* Thin flight progress bar at 12% from bottom */}
        <div className="bay-world-flight-progress" data-testid="bay-world-flight-progress">
          <div ref={progressFillRef} className="bay-world-flight-progress-fill" />
        </div>
      </div>
    </div>,
    document.body,
  )
}
