'use client'

import React, { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

import { type BayWorldZone, cardinal, formatDistance, normalizeBayWorldPath } from '@/lib/bay-world'
import {
  computeFlightDpr,
  FLIGHT_ARRIVAL_START,
  FLIGHT_MAX_HOLD_MS,
  FLIGHT_MOBILE_BREAKPOINT_PX,
  FLIGHT_NAVIGATE_PROGRESS,
  type FlightFrameSample,
  type FlightMode,
  publishFlightLiveFrame,
  sampleFlightFrame,
} from '@/lib/bay-world-flight'
import {
  clampAngles,
  computeGridLineAlpha,
  computeVanishingPoint,
  FPV_GRID_FAR_Z,
  FPV_GRID_NEAR_Z,
  FPV_GRID_RHYTHM_STEP,
  FPV_GRID_X_HALF_COUNT,
  FPV_GRID_X_SPACING,
  FPV_GRID_Z_SPACING,
  FPV_HORIZON_RATIO,
  FPV_MOUNTAIN_LAYERS,
  type FpvPose,
  generateMountainPoints,
  parseRgbChannels,
  projectGridPoint,
} from '@/lib/fpv-horizon'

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
  onComplete: (flightId: number) => void
}

const DEFAULT_ACCENT_RGB: readonly [number, number, number] = [255, 72, 0]
const DEFAULT_BG_RGB: readonly [number, number, number] = [0, 0, 0]
const RAY_FAR_Z = 180
const RAY_NEAR_Z = 1.8
const MOBILE_RAY_HALF_COUNT = 14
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

function rgba(rgb: readonly [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`
}

function mixRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ]
}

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
 * NAV-03: Full-screen BAY World cross-zone flight overlay.
 * - Loaded via `next/dynamic` (never part of initial bundle).
 * - Mounted ONLY during an active flight; unmounts & cancels RAF cleanly when done.
 * - Reuses `src/lib/fpv-horizon.ts` sky/mountain/3D-grid projection math with smooth <= 5° bank roll,
 *   zero shake, zero speed lines, DPR capped at 1.5 desktop / 1 mobile.
 * - `aria-hidden="true"`, `pointer-events: none`, never steals keyboard focus.
 */
export function BayWorldFlightOverlay({
  flight,
  committedPathname,
  onMidpointNavigate,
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
  const onCompleteRef = useRef(onComplete)

  useEffect(() => {
    committedRef.current = normalizeBayWorldPath(committedPathname) === flight.destinationPathname
  }, [committedPathname, flight.destinationPathname])

  useEffect(() => {
    onMidpointRef.current = onMidpointNavigate
  }, [onMidpointNavigate])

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
      onCompleteRef.current(flight.id)
      return
    }

    const computed = window.getComputedStyle(overlay)
    const accentRgb = parseRgbChannels(
      computed.getPropertyValue('--accent-rgb'),
      DEFAULT_ACCENT_RGB,
    )
    const bgRgb = parseRgbChannels(computed.getPropertyValue('--bg-rgb'), DEFAULT_BG_RGB)

    // Pre-computed palette strings strictly derived from CSS design tokens (zero per-frame allocs)
    const skyDeepAmber = rgba(mixRgb(bgRgb, accentRgb, 0.14), 1)
    const skyWarmAmber = rgba(mixRgb(bgRgb, accentRgb, 0.34), 1)
    const skyHorizonHot = rgba(mixRgb(accentRgb, [255, 118, 36], 0.3), 1)
    const groundDeep = rgba(mixRgb(bgRgb, accentRgb, 0.08), 1)
    const bgSolid = rgba(bgRgb, 1)
    const bloomCore = rgba(mixRgb(accentRgb, [255, 110, 32], 0.32), 0.52)
    const bloomMid = rgba(mixRgb(accentRgb, [199, 58, 8], 0.4), 0.24)
    const bloomEdge = rgba(bgRgb, 0)
    const horizonLineStr = rgba(mixRgb(accentRgb, [255, 124, 42], 0.34), 0.68)

    const mountainUmber = mixRgb(accentRgb, [145, 76, 42], 0.52)
    const rimHighlight = mixRgb(accentRgb, [255, 138, 64], 0.42)
    const mountainStyles = FPV_MOUNTAIN_LAYERS.map((layer) => ({
      fill: rgba(mixRgb(bgRgb, mountainUmber, layer.shadeMix), layer.fillAlpha),
      rim: rgba(rimHighlight, layer.rimAlpha),
    }))

    const gridColor = mixRgb(accentRgb, [255, 96, 28], 0.3)
    const gridRhythmColor = mixRgb(accentRgb, [255, 162, 84], 0.48)

    const innerGridTop = rgba(gridColor, computeGridLineAlpha(0.02, 1, false))
    const innerGridMid = rgba(gridColor, computeGridLineAlpha(0.45, 1, false))
    const innerGridBot = rgba(gridColor, computeGridLineAlpha(0.92, 1, false))
    const outerGridTop = rgba(gridColor, computeGridLineAlpha(0.02, 0.62, false))
    const outerGridMid = rgba(gridColor, computeGridLineAlpha(0.45, 0.62, false))
    const outerGridBot = rgba(gridColor, computeGridLineAlpha(0.92, 0.62, false))
    const rhythmGridTop = rgba(gridRhythmColor, computeGridLineAlpha(0.02, 1, true))
    const rhythmGridMid = rgba(gridRhythmColor, computeGridLineAlpha(0.45, 1, true))
    const rhythmGridBot = rgba(gridRhythmColor, computeGridLineAlpha(0.92, 1, true))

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
      const viewport = { width, height }
      const lowPower = width < FLIGHT_MOBILE_BREAKPOINT_PX

      // Subtle yaw lead & forward cruise pitch strictly inside fpv-horizon limits; roll applied cohesively below
      const yawLead = Math.max(
        -8,
        Math.min(8, (sample.headingDeltaDeg / 18) * Math.sin(sample.t * Math.PI)),
      )
      const pitchCruise = -1.6 * Math.sin(sample.t * Math.PI)
      const scenePose: FpvPose = clampAngles({
        yaw: yawLead,
        pitch: pitchCruise,
        roll: 0,
      })

      const vp = computeVanishingPoint(scenePose, viewport)
      const rollRad = (sample.rollDeg * Math.PI) / 180
      const horizonY = vp.y

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // Rotate full sky + mountains + 3D ground grid cleanly together (max ±5° bank, overscanned to prevent corner gaps)
      ctx.translate(width * 0.5, horizonY)
      ctx.rotate(rollRad)
      ctx.translate(-width * 0.5, -horizonY)

      const overscan = Math.ceil(Math.max(width, height) * 0.24)
      const skyTop = -overscan
      const skyBottom = height + overscan
      const totalSpan = skyBottom - skyTop
      const horizonStop = Math.max(0.15, Math.min(0.85, (horizonY - skyTop) / totalSpan))

      // 1. Sky + Horizon + Ground atmospheric gradient (matching BAY Return Home FPV Horizon palette)
      const skyGrad = ctx.createLinearGradient(0, skyTop, 0, skyBottom)
      skyGrad.addColorStop(0, bgSolid)
      skyGrad.addColorStop(Math.max(0, horizonStop - 0.22), skyDeepAmber)
      skyGrad.addColorStop(Math.max(0, horizonStop - 0.08), skyWarmAmber)
      skyGrad.addColorStop(horizonStop, skyHorizonHot)
      skyGrad.addColorStop(Math.min(1, horizonStop + 0.06), groundDeep)
      skyGrad.addColorStop(Math.min(1, horizonStop + 0.24), bgSolid)
      skyGrad.addColorStop(1, bgSolid)
      ctx.fillStyle = skyGrad
      ctx.fillRect(-overscan, skyTop, width + overscan * 2, totalSpan)

      // Horizon atmospheric bloom centered at vanishing point
      const bloomRadius = Math.max(width, height) * 0.44
      const bloomGrad = ctx.createRadialGradient(vp.x, horizonY, 4, vp.x, horizonY, bloomRadius)
      bloomGrad.addColorStop(0, bloomCore)
      bloomGrad.addColorStop(0.42, bloomMid)
      bloomGrad.addColorStop(1, bloomEdge)
      ctx.fillStyle = bloomGrad
      ctx.fillRect(-overscan, skyTop, width + overscan * 2, totalSpan)

      // 2. Three parallax mountain silhouette bands via `generateMountainPoints` from `src/lib/fpv-horizon.ts`
      const headingPanPx = -(sample.headingDeg / 360) * Math.max(480, width * 1.15)
      const parallaxShiftX = headingPanPx + (scenePose.yaw / 8) * Math.min(84, width * 0.065)
      const parallaxShiftY = (scenePose.pitch / 8) * Math.min(34, height * 0.045)
      const segmentCount = lowPower ? 16 : 38
      const mountainFloorY = horizonY + 4

      for (let layerIdx = 0; layerIdx < FPV_MOUNTAIN_LAYERS.length; layerIdx += 1) {
        const style = mountainStyles[layerIdx]!
        const pts = generateMountainPoints(
          width,
          horizonY,
          layerIdx,
          parallaxShiftX,
          parallaxShiftY,
          segmentCount,
        )
        if (pts.length < 2) {
          continue
        }

        ctx.beginPath()
        ctx.moveTo(pts[0]!.x, mountainFloorY)
        ctx.lineTo(pts[0]!.x, Math.min(mountainFloorY, pts[0]!.y))
        if (lowPower) {
          for (let i = 1; i < pts.length; i += 1) {
            ctx.lineTo(pts[i]!.x, Math.min(mountainFloorY, pts[i]!.y))
          }
        } else {
          for (let i = 1; i < pts.length; i += 1) {
            const prev = pts[i - 1]!
            const curr = pts[i]!
            const prevY = Math.min(mountainFloorY, prev.y)
            const currY = Math.min(mountainFloorY, curr.y)
            ctx.quadraticCurveTo(prev.x, prevY, (prev.x + curr.x) * 0.5, (prevY + currY) * 0.5)
          }
        }
        const lastPt = pts[pts.length - 1]!
        ctx.lineTo(lastPt.x, Math.min(mountainFloorY, lastPt.y))
        ctx.lineTo(lastPt.x, mountainFloorY)
        ctx.closePath()
        ctx.fillStyle = style.fill
        ctx.fill()

        if (!lowPower || layerIdx < 2) {
          ctx.beginPath()
          ctx.moveTo(pts[0]!.x, Math.min(mountainFloorY, pts[0]!.y))
          if (lowPower) {
            for (let i = 1; i < pts.length; i += 1) {
              ctx.lineTo(pts[i]!.x, Math.min(mountainFloorY, pts[i]!.y))
            }
          } else {
            for (let i = 1; i < pts.length; i += 1) {
              const prev = pts[i - 1]!
              const curr = pts[i]!
              const prevY = Math.min(mountainFloorY, prev.y)
              const currY = Math.min(mountainFloorY, curr.y)
              ctx.quadraticCurveTo(prev.x, prevY, (prev.x + curr.x) * 0.5, (prevY + currY) * 0.5)
            }
          }
          ctx.strokeStyle = style.rim
          ctx.lineWidth = 1
          ctx.stroke()
        }
      }

      // Luminous horizon line separating mountain foothills from the 3D ground grid
      ctx.beginPath()
      ctx.moveTo(-overscan, horizonY)
      ctx.lineTo(width + overscan, horizonY)
      ctx.strokeStyle = horizonLineStr
      ctx.lineWidth = 1
      ctx.stroke()

      // 3. Batched 3D perspective orange grid via `projectGridPoint` & `computeGridLineAlpha` from `src/lib/fpv-horizon.ts`
      ctx.lineWidth = 1
      const gridGradBottom = Math.max(horizonY + 80, height + overscan * 0.5)

      const innerGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
      innerGrad.addColorStop(0, innerGridTop)
      innerGrad.addColorStop(0.45, innerGridMid)
      innerGrad.addColorStop(1, innerGridBot)

      const rhythmGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
      rhythmGrad.addColorStop(0, rhythmGridTop)
      rhythmGrad.addColorStop(0.45, rhythmGridMid)
      rhythmGrad.addColorStop(1, rhythmGridBot)

      const rayHalfCount = lowPower ? MOBILE_RAY_HALF_COUNT : FPV_GRID_X_HALF_COUNT
      const innerLimit = Math.min(14, rayHalfCount)
      const rowSpacing = lowPower ? FPV_GRID_Z_SPACING * 1.45 : FPV_GRID_Z_SPACING
      const baseRowIndex = Math.floor(forwardOffset / rowSpacing)
      const zShift = forwardOffset - baseRowIndex * rowSpacing
      const xDrift = (scenePose.yaw / 8) * 1.15

      ctx.beginPath()
      for (let gx = -innerLimit; gx <= innerLimit; gx += 1) {
        const worldX = gx * FPV_GRID_X_SPACING - xDrift
        const pNear = projectGridPoint(worldX, RAY_NEAR_Z, scenePose, viewport)
        const pFar = projectGridPoint(worldX, RAY_FAR_Z, scenePose, viewport)
        if (!pNear || !pFar) {
          continue
        }
        ctx.moveTo(pNear.x, pNear.y)
        ctx.lineTo(pFar.x, pFar.y)
      }
      ctx.strokeStyle = innerGrad
      ctx.stroke()

      if (rayHalfCount > innerLimit) {
        const outerGrad = ctx.createLinearGradient(0, horizonY, 0, gridGradBottom)
        outerGrad.addColorStop(0, outerGridTop)
        outerGrad.addColorStop(0.45, outerGridMid)
        outerGrad.addColorStop(1, outerGridBot)
        ctx.beginPath()
        for (let gx = -rayHalfCount; gx <= rayHalfCount; gx += 1) {
          if (Math.abs(gx) <= innerLimit) {
            continue
          }
          const worldX = gx * FPV_GRID_X_SPACING - xDrift
          const pNear = projectGridPoint(worldX, RAY_NEAR_Z, scenePose, viewport)
          const pFar = projectGridPoint(worldX, RAY_FAR_Z, scenePose, viewport)
          if (!pNear || !pFar) {
            continue
          }
          ctx.moveTo(pNear.x, pNear.y)
          ctx.lineTo(pFar.x, pFar.y)
        }
        ctx.strokeStyle = outerGrad
        ctx.stroke()
      }

      const maxSpanX = (rayHalfCount + 2) * FPV_GRID_X_SPACING
      const totalRows = Math.ceil((FPV_GRID_FAR_Z - FPV_GRID_NEAR_Z) / rowSpacing)
      const standardSegments: Array<readonly [number, number, number, number]> = []
      const rhythmSegments: Array<readonly [number, number, number, number]> = []

      for (let k = totalRows; k >= 0; k -= 1) {
        const worldZ = FPV_GRID_NEAR_Z + k * rowSpacing - zShift
        if (worldZ <= FPV_GRID_NEAR_Z * 0.72) {
          continue
        }
        const leftPt = projectGridPoint(-maxSpanX - xDrift, worldZ, scenePose, viewport)
        const rightPt = projectGridPoint(maxSpanX - xDrift, worldZ, scenePose, viewport)
        if (!leftPt || !rightPt) {
          continue
        }
        const absoluteRowIndex = baseRowIndex + k
        const isRhythmLine =
          ((absoluteRowIndex % FPV_GRID_RHYTHM_STEP) + FPV_GRID_RHYTHM_STEP) %
            FPV_GRID_RHYTHM_STEP ===
          0
        const seg = [leftPt.x, leftPt.y, rightPt.x, rightPt.y] as const
        if (isRhythmLine) {
          rhythmSegments.push(seg)
        } else {
          standardSegments.push(seg)
        }
      }

      if (standardSegments.length > 0) {
        ctx.beginPath()
        for (let i = 0; i < standardSegments.length; i += 1) {
          const seg = standardSegments[i]!
          ctx.moveTo(seg[0], seg[1])
          ctx.lineTo(seg[2], seg[3])
        }
        ctx.strokeStyle = innerGrad
        ctx.stroke()
      }

      if (rhythmSegments.length > 0) {
        ctx.beginPath()
        for (let i = 0; i < rhythmSegments.length; i += 1) {
          const seg = rhythmSegments[i]!
          ctx.moveTo(seg[0], seg[1])
          ctx.lineTo(seg[2], seg[3])
        }
        ctx.strokeStyle = rhythmGrad
        ctx.stroke()
      }

      ctx.restore()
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
