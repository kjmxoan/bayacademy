'use client'

import React, { useEffect, useRef, useState } from 'react'

import {
  clampAngles,
  computeGridLineAlpha,
  computeHudTelemetry,
  computeIdleDriftPose,
  computeVanishingPoint,
  damp,
  FPV_DAMPING_TIME_S,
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
  pointerToTargetPose,
  projectGridPoint,
  publishHeroHorizonTelemetry,
  publishHeroReticlePose,
} from '@/lib/fpv-horizon'

export interface HeroFpvHorizonCanvasProps {
  hasBackdropMedia?: boolean
  onReady?: () => void
}

const DEFAULT_ACCENT_RGB: readonly [number, number, number] = [255, 72, 0]
const DEFAULT_BG_RGB: readonly [number, number, number] = [0, 0, 0]
const HUD_PUBLISH_INTERVAL_MS = 100
const POINTER_IDLE_RELEASE_MS = 3200
const GRID_SPEED_UNITS_PER_SEC = 3.1
const RAY_FAR_Z = 180
const RAY_NEAR_Z = 1.8
const MOBILE_BREAKPOINT_PX = 768
const MOBILE_RAY_HALF_COUNT = 14
const TOUCH_MIN_FRAME_INTERVAL_MS = 84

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

/**
 * Pure Canvas 2D interactive "FPV Horizon" foreground overlay (UI-09):
 * - Transparent canvas layered over the persistent CSS `.bay-horizon-sky` sky/ground gradient so
 *   zero full-screen sky or ground fillRects are rasterized per frame.
 * - Draws 3 undulating brown-black mountain silhouette bands capped strictly at the horizon line
 *   (farther lighter, nearer darker) with distinct horizontal/vertical parallax.
 * - Draws a dense hairline 1px red-orange 3D perspective grid batched into 4 gradient-stroked
 *   paths (bright near horizon, fading toward viewer, brighter horizontal rhythm lines) with zero
 *   stencil clipping so software-rendered headless CI & mobile CPUs stay completely unblocked.
 * - Caps DPR at 1 on narrow/touch viewports and <= 2 on desktop; uses timer-paced gentle drift on
 *   narrow/touch devices so main-thread idle windows stay wide open.
 * - Publishes dynamic vanishing-point offsets to HeroFpvHud's drone reticle via DOM refs.
 * - ResizeObserver, IntersectionObserver + document.hidden pause, full cleanup on unmount.
 * - prefers-reduced-motion draws 1 static frame with zero RAF loop & zero pointer listeners.
 * - Touch / no-hover devices run gentle low-amplitude auto-drift without gyroscope sensors.
 */
export default function HeroFpvHorizonCanvas({ onReady }: HeroFpvHorizonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const onReadyRef = useRef(onReady)
  const [ready, setReady] = useState(false)
  const [reducedMotionAttr, setReducedMotionAttr] = useState(false)

  useEffect(() => {
    onReadyRef.current = onReady
  }, [onReady])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || typeof window === 'undefined') {
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }

    const hostSection =
      canvas.closest<HTMLElement>('section#hero') ?? canvas.parentElement ?? document.body

    const computed = window.getComputedStyle(canvas)
    const accentRgb = parseRgbChannels(
      computed.getPropertyValue('--accent-rgb'),
      DEFAULT_ACCENT_RGB,
    )
    const bgRgb = parseRgbChannels(computed.getPropertyValue('--bg-rgb'), DEFAULT_BG_RGB)

    // Pre-computed palette strings derived strictly from brand accent & bg tokens (zero per-frame allocs)
    const horizonBloomCoreRgb = mixRgb(accentRgb, [255, 124, 42], 0.34)
    const horizonLineStr = rgba(horizonBloomCoreRgb, 0.62)

    const mountainUmber = mixRgb(accentRgb, [145, 76, 42], 0.52)
    const rimHighlight = mixRgb(accentRgb, [255, 138, 64], 0.42)
    const mountainStyles = FPV_MOUNTAIN_LAYERS.map((layer) => ({
      fill: rgba(mixRgb(bgRgb, mountainUmber, layer.shadeMix), layer.fillAlpha),
      rim: rgba(rimHighlight, layer.rimAlpha),
    }))

    const gridColor = mixRgb(accentRgb, [255, 96, 28], 0.3)
    const gridRhythmColor = mixRgb(accentRgb, [255, 162, 84], 0.48)

    // Pre-computed vertical gradient stop colors driven by computeGridLineAlpha
    const innerGridTop = rgba(gridColor, computeGridLineAlpha(0.02, 1, false))
    const innerGridMid = rgba(gridColor, computeGridLineAlpha(0.45, 1, false))
    const innerGridBot = rgba(gridColor, computeGridLineAlpha(0.92, 1, false))
    const outerGridTop = rgba(gridColor, computeGridLineAlpha(0.02, 0.62, false))
    const outerGridMid = rgba(gridColor, computeGridLineAlpha(0.45, 0.62, false))
    const outerGridBot = rgba(gridColor, computeGridLineAlpha(0.92, 0.62, false))
    const rhythmGridTop = rgba(gridRhythmColor, computeGridLineAlpha(0.02, 1, true))
    const rhythmGridMid = rgba(gridRhythmColor, computeGridLineAlpha(0.45, 1, true))
    const rhythmGridBot = rgba(gridRhythmColor, computeGridLineAlpha(0.92, 1, true))

    const reducedMotionMq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null
    const noHoverMq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(hover: none), (pointer: coarse)')
        : null

    let prefersReducedMotion = reducedMotionMq?.matches ?? false
    let isTouchOrNoHover = noHoverMq?.matches ?? false
    setReducedMotionAttr(prefersReducedMotion)

    let width = Math.max(1, Math.round(hostSection.clientWidth || window.innerWidth))
    let height = Math.max(1, Math.round(canvas.parentElement?.clientHeight || 640))
    const isLowPowerViewport = (): boolean => isTouchOrNoHover || width < MOBILE_BREAKPOINT_PX
    let dpr = isLowPowerViewport() ? 1 : Math.min(window.devicePixelRatio || 1, 2)

    let isVisible = true
    let isPageHidden = document.hidden
    let rafId: number | null = null
    let paceTimerId: ReturnType<typeof setTimeout> | null = null
    let lastFrameMs = 0
    let elapsedSec = 0
    let zScroll = 0

    let pointerActive = false
    let lastPointerMoveMs = 0
    let prevNormX = 0

    const currentPose: FpvPose = { yaw: 0, pitch: 0, roll: 0 }
    let targetPose: FpvPose = { yaw: 0, pitch: 0, roll: 0 }

    let lastHudPublishMs = 0
    let lastAltText = ''
    let lastHdgText = ''

    const syncCanvasSize = (): void => {
      const box = canvas.parentElement?.getBoundingClientRect()
      const nextWidth = Math.max(1, Math.round(box?.width || hostSection.clientWidth || 375))
      const nextHeight = Math.max(1, Math.round(box?.height || 600))
      const nextDpr =
        isTouchOrNoHover || nextWidth < MOBILE_BREAKPOINT_PX
          ? 1
          : Math.min(window.devicePixelRatio || 1, 2)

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

    const drawScene = (pose: FpvPose, forwardOffset: number): void => {
      const safePose = clampAngles(pose)
      const viewport = { width, height }
      const vp = computeVanishingPoint(safePose, viewport)
      const rollRad = (safePose.roll * Math.PI) / 180
      const baseHorizonY = height * FPV_HORIZON_RATIO

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // 1. Three undulating brown-black mountain silhouette bands capped at horizon Y (minimal pixel fill)
      const lowPower = isLowPowerViewport()
      const parallaxShiftX = (safePose.yaw / 8) * Math.min(84, width * 0.065)
      const parallaxShiftY = (safePose.pitch / 8) * Math.min(34, height * 0.045)
      const segmentCount = lowPower ? 14 : 38
      const mountainFloorY = vp.y + 4

      ctx.save()
      ctx.translate(vp.x, vp.y)
      ctx.rotate(rollRad * 0.45)
      ctx.translate(-vp.x, -vp.y)

      for (let layerIdx = 0; layerIdx < FPV_MOUNTAIN_LAYERS.length; layerIdx += 1) {
        const style = mountainStyles[layerIdx]!
        const pts = generateMountainPoints(
          width,
          vp.y,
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

      // Luminous horizon rim stroke separating mountain foothills from the 3D ground grid
      ctx.beginPath()
      ctx.moveTo(-120, vp.y)
      ctx.lineTo(width + 120, vp.y)
      ctx.strokeStyle = horizonLineStr
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.restore()

      // 2. Batched 1px 3D perspective red-orange grid (4 gradient strokes total, zero stencil clip)
      ctx.lineWidth = 1
      const gridGradBottom = Math.max(vp.y + 80, height)

      const innerGrad = ctx.createLinearGradient(0, vp.y, 0, gridGradBottom)
      innerGrad.addColorStop(0, innerGridTop)
      innerGrad.addColorStop(0.45, innerGridMid)
      innerGrad.addColorStop(1, innerGridBot)

      const rhythmGrad = ctx.createLinearGradient(0, vp.y, 0, gridGradBottom)
      rhythmGrad.addColorStop(0, rhythmGridTop)
      rhythmGrad.addColorStop(0.45, rhythmGridMid)
      rhythmGrad.addColorStop(1, rhythmGridBot)

      const rayHalfCount = lowPower ? MOBILE_RAY_HALF_COUNT : FPV_GRID_X_HALF_COUNT
      const innerLimit = Math.min(14, rayHalfCount)
      const rowSpacing = lowPower ? FPV_GRID_Z_SPACING * 1.45 : FPV_GRID_Z_SPACING
      const baseRowIndex = Math.floor(forwardOffset / rowSpacing)
      const zShift = forwardOffset - baseRowIndex * rowSpacing
      const xDrift = (safePose.yaw / 8) * 1.15

      // Batch 1: center converging rays (full brightness curve)
      ctx.beginPath()
      for (let gx = -innerLimit; gx <= innerLimit; gx += 1) {
        const worldX = gx * FPV_GRID_X_SPACING - xDrift
        const pNear = projectGridPoint(worldX, RAY_NEAR_Z, safePose, viewport)
        const pFar = projectGridPoint(worldX, RAY_FAR_Z, safePose, viewport)
        if (!pNear || !pFar) {
          continue
        }
        ctx.moveTo(pNear.x, pNear.y)
        ctx.lineTo(pFar.x, pFar.y)
      }
      ctx.strokeStyle = innerGrad
      ctx.stroke()

      // Batch 2: outer converging rays (lateral-faded brightness curve, desktop only)
      if (rayHalfCount > innerLimit) {
        const outerGrad = ctx.createLinearGradient(0, vp.y, 0, gridGradBottom)
        outerGrad.addColorStop(0, outerGridTop)
        outerGrad.addColorStop(0.45, outerGridMid)
        outerGrad.addColorStop(1, outerGridBot)
        ctx.beginPath()
        for (let gx = -rayHalfCount; gx <= rayHalfCount; gx += 1) {
          if (Math.abs(gx) <= innerLimit) {
            continue
          }
          const worldX = gx * FPV_GRID_X_SPACING - xDrift
          const pNear = projectGridPoint(worldX, RAY_NEAR_Z, safePose, viewport)
          const pFar = projectGridPoint(worldX, RAY_FAR_Z, safePose, viewport)
          if (!pNear || !pFar) {
            continue
          }
          ctx.moveTo(pNear.x, pNear.y)
          ctx.lineTo(pFar.x, pFar.y)
        }
        ctx.strokeStyle = outerGrad
        ctx.stroke()
      }

      // Batches 3 & 4: standard transverse rows + brighter rhythm pulse rows
      const maxSpanX = (rayHalfCount + 2) * FPV_GRID_X_SPACING
      const totalRows = Math.ceil((FPV_GRID_FAR_Z - FPV_GRID_NEAR_Z) / rowSpacing)
      const standardSegments: Array<readonly [number, number, number, number]> = []
      const rhythmSegments: Array<readonly [number, number, number, number]> = []

      for (let k = totalRows; k >= 0; k -= 1) {
        const worldZ = FPV_GRID_NEAR_Z + k * rowSpacing - zShift
        if (worldZ <= FPV_GRID_NEAR_Z * 0.72) {
          continue
        }
        const leftPt = projectGridPoint(-maxSpanX - xDrift, worldZ, safePose, viewport)
        const rightPt = projectGridPoint(maxSpanX - xDrift, worldZ, safePose, viewport)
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

      // Keep HeroFpvHud's drone reticle locked onto the live vanishing point via DOM ref transform
      publishHeroReticlePose({
        offsetX: vp.x - width * 0.5,
        offsetY: vp.y - baseHorizonY,
        rollDeg: safePose.roll,
      })
    }

    const stopLoop = (): void => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      if (paceTimerId !== null) {
        clearTimeout(paceTimerId)
        paceTimerId = null
      }
      canvas.setAttribute('data-raf-active', 'false')
    }

    const scheduleNextFrame = (): void => {
      if (prefersReducedMotion || !isVisible || isPageHidden) {
        canvas.setAttribute('data-raf-active', 'false')
        return
      }
      canvas.setAttribute('data-raf-active', 'true')
      if (isLowPowerViewport()) {
        // Timer-paced ambient drift on narrow/touch devices leaves clean CPU idle windows
        paceTimerId = setTimeout(() => {
          paceTimerId = null
          if (!prefersReducedMotion && isVisible && !isPageHidden && rafId === null) {
            rafId = window.requestAnimationFrame(tick)
          }
        }, TOUCH_MIN_FRAME_INTERVAL_MS)
      } else {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    const tick = (nowMs: number): void => {
      rafId = null
      if (prefersReducedMotion || !isVisible || isPageHidden) {
        canvas.setAttribute('data-raf-active', 'false')
        return
      }

      const rawDt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 0.016
      const dt = Math.min(0.1, Math.max(0.001, rawDt))
      lastFrameMs = nowMs
      elapsedSec += dt
      zScroll += dt * GRID_SPEED_UNITS_PER_SEC

      const pointerTimedOut = pointerActive && nowMs - lastPointerMoveMs > POINTER_IDLE_RELEASE_MS
      if (pointerTimedOut) {
        pointerActive = false
      }

      if (!pointerActive || isTouchOrNoHover) {
        const driftScale = isTouchOrNoHover ? 0.45 : 1
        targetPose = computeIdleDriftPose(elapsedSec, driftScale)
      }

      currentPose.yaw = damp(currentPose.yaw, targetPose.yaw, dt, FPV_DAMPING_TIME_S)
      currentPose.pitch = damp(currentPose.pitch, targetPose.pitch, dt, FPV_DAMPING_TIME_S)
      currentPose.roll = damp(currentPose.roll, targetPose.roll, dt, FPV_DAMPING_TIME_S)

      drawScene(currentPose, zScroll)

      // Throttled HUD ALT/HDG update via DOM ref subscribers (zero React re-render)
      if (nowMs - lastHudPublishMs >= HUD_PUBLISH_INTERVAL_MS) {
        lastHudPublishMs = nowMs
        const telemetry = computeHudTelemetry(currentPose)
        if (telemetry.altitudeText !== lastAltText || telemetry.headingText !== lastHdgText) {
          lastAltText = telemetry.altitudeText
          lastHdgText = telemetry.headingText
          publishHeroHorizonTelemetry(telemetry)
        }
      }

      scheduleNextFrame()
    }

    const startLoop = (): void => {
      if (
        prefersReducedMotion ||
        !isVisible ||
        isPageHidden ||
        rafId !== null ||
        paceTimerId !== null
      ) {
        return
      }
      lastFrameMs = 0
      canvas.setAttribute('data-raf-active', 'true')
      rafId = window.requestAnimationFrame(tick)
    }

    const handlePointerMove = (event: PointerEvent): void => {
      if (prefersReducedMotion || isTouchOrNoHover || event.pointerType === 'touch') {
        return
      }
      const rect = hostSection.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        return
      }
      const normX = ((event.clientX - rect.left) / rect.width) * 2 - 1
      const normY = ((event.clientY - rect.top) / rect.height) * 2 - 1
      const nowMs = performance.now()
      const dtSec = lastPointerMoveMs > 0 ? (nowMs - lastPointerMoveMs) / 1000 : 0.016

      targetPose = pointerToTargetPose(normX, normY, prevNormX, dtSec)
      prevNormX = normX
      lastPointerMoveMs = nowMs
      pointerActive = true
    }

    const handlePointerLeave = (): void => {
      pointerActive = false
    }

    let pointerListenersBound = false
    const syncPointerListeners = (): void => {
      const shouldListen = !prefersReducedMotion && !isTouchOrNoHover
      if (shouldListen && !pointerListenersBound) {
        hostSection.addEventListener('pointermove', handlePointerMove, { passive: true })
        hostSection.addEventListener('pointerleave', handlePointerLeave, { passive: true })
        pointerListenersBound = true
      } else if (!shouldListen && pointerListenersBound) {
        hostSection.removeEventListener('pointermove', handlePointerMove)
        hostSection.removeEventListener('pointerleave', handlePointerLeave)
        pointerListenersBound = false
        pointerActive = false
      }
    }

    const handleVisibilityChange = (): void => {
      isPageHidden = document.hidden
      if (isPageHidden) {
        stopLoop()
      } else {
        startLoop()
      }
    }

    const handleReducedMotionChange = (): void => {
      prefersReducedMotion = reducedMotionMq?.matches ?? false
      setReducedMotionAttr(prefersReducedMotion)
      syncPointerListeners()
      if (prefersReducedMotion) {
        stopLoop()
        drawScene({ yaw: 0, pitch: 0, roll: 0 }, 0)
      } else {
        startLoop()
      }
    }

    const handleHoverMediaChange = (): void => {
      isTouchOrNoHover = noHoverMq?.matches ?? false
      syncPointerListeners()
      syncCanvasSize()
    }

    // Initial sizing & first frame draw (reduced-motion stops cleanly after this single static frame)
    syncCanvasSize()
    drawScene({ yaw: 0, pitch: 0, roll: 0 }, 0)
    setReady(true)
    onReadyRef.current?.()

    syncPointerListeners()

    const resizeObserver =
      typeof ResizeObserver === 'function'
        ? new ResizeObserver(() => {
            syncCanvasSize()
            if (prefersReducedMotion || !isVisible || isPageHidden) {
              drawScene(currentPose, zScroll)
            }
          })
        : null
    if (resizeObserver && canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement)
    }

    const intersectionObserver =
      typeof IntersectionObserver === 'function'
        ? new IntersectionObserver(
            (entries) => {
              const entry = entries[0]
              if (!entry) {
                return
              }
              isVisible = entry.isIntersecting
              if (isVisible) {
                startLoop()
              } else {
                stopLoop()
              }
            },
            { threshold: 0.01 },
          )
        : null
    if (intersectionObserver) {
      intersectionObserver.observe(hostSection)
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    reducedMotionMq?.addEventListener('change', handleReducedMotionChange)
    noHoverMq?.addEventListener('change', handleHoverMediaChange)

    if (!prefersReducedMotion) {
      startLoop()
    } else {
      canvas.setAttribute('data-raf-active', 'false')
    }

    return () => {
      stopLoop()
      publishHeroReticlePose({ offsetX: 0, offsetY: 0, rollDeg: 0 })
      if (pointerListenersBound) {
        hostSection.removeEventListener('pointermove', handlePointerMove)
        hostSection.removeEventListener('pointerleave', handlePointerLeave)
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      reducedMotionMq?.removeEventListener('change', handleReducedMotionChange)
      noHoverMq?.removeEventListener('change', handleHoverMediaChange)
      resizeObserver?.disconnect()
      intersectionObserver?.disconnect()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      data-testid="hero-fpv-horizon-canvas"
      data-reduced-motion={reducedMotionAttr ? 'true' : 'false'}
      data-raf-active="false"
      className={`bay-horizon-canvas pointer-events-none absolute inset-0 h-full w-full select-none transition-opacity duration-300 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  )
}
