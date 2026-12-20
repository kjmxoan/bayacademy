'use client'

import React, { useEffect, useRef, useState } from 'react'

import {
  clampAngles,
  computeHudTelemetry,
  computeIdleDriftPose,
  computeVanishingPoint,
  damp,
  FPV_DAMPING_TIME_S,
  FPV_GRID_FAR_Z,
  FPV_GRID_NEAR_Z,
  FPV_HORIZON_RATIO,
  FPV_MOUNTAIN_LAYERS,
  type FpvPose,
  generateMountainPoints,
  parseRgbChannels,
  pointerToTargetPose,
  projectGridPoint,
  publishHeroHorizonTelemetry,
} from '@/lib/fpv-horizon'

export interface HeroFpvHorizonCanvasProps {
  hasBackdropMedia?: boolean
}

const DEFAULT_ACCENT_RGB: readonly [number, number, number] = [255, 72, 0]
const DEFAULT_BG_RGB: readonly [number, number, number] = [0, 0, 0]
const HUD_PUBLISH_INTERVAL_MS = 100
const POINTER_IDLE_RELEASE_MS = 3200
const GRID_SPEED_UNITS_PER_SEC = 2.6
const GRID_Z_SPACING = 1.65
const GRID_X_SPACING = 2.2
const GRID_X_HALF_COUNT = 11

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
 * Pure Canvas 2D interactive "FPV Horizon" background (UI-09):
 * - Sky gradient (pure black at top -> desaturated burnt orange/amber horizon glow derived from --accent-rgb)
 * - 3 undulating dark mountain silhouettes with per-layer horizontal/vertical parallax
 * - Hairline 1px red-orange 3D perspective grid flowing toward a dynamic vanishing point
 * - Minimalist center artificial-horizon reticle ticks
 * - DPR capped at 2, ResizeObserver, IntersectionObserver + document.hidden pause
 * - prefers-reduced-motion draws 1 static frame with zero RAF loop & zero pointer listeners
 * - Touch / no-hover devices run gentle low-amplitude auto-drift without gyroscope sensors
 */
export default function HeroFpvHorizonCanvas({
  hasBackdropMedia = false,
}: HeroFpvHorizonCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [ready, setReady] = useState(false)
  const [reducedMotionAttr, setReducedMotionAttr] = useState(false)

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

    // Desaturated burnt-orange & deep amber horizon tones derived from brand accent token
    const warmNeutral: [number, number, number] = [138, 72, 34]
    const horizonAmber = mixRgb(accentRgb, warmNeutral, 0.42)
    const horizonDeep = mixRgb(bgRgb, horizonAmber, 0.34)
    const gridColor = mixRgb(accentRgb, [224, 96, 42], 0.25)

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
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    let isVisible = true
    let isPageHidden = document.hidden
    let rafId: number | null = null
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
      const nextDpr = Math.min(window.devicePixelRatio || 1, 2)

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

      // 1. Sky gradient: pure black at top -> desaturated burnt orange/amber glow at horizon
      const skyTopAlpha = hasBackdropMedia ? 0.72 : 1
      const skyMidAlpha = hasBackdropMedia ? 0.56 : 0.96
      const skyGlowAlpha = hasBackdropMedia ? 0.48 : 0.66

      const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(height * 0.78, vp.y + 120))
      skyGrad.addColorStop(0, rgba(bgRgb, skyTopAlpha))
      skyGrad.addColorStop(0.36, rgba(bgRgb, skyMidAlpha))
      skyGrad.addColorStop(0.68, rgba(horizonDeep, hasBackdropMedia ? 0.48 : 0.92))
      skyGrad.addColorStop(0.86, rgba(horizonAmber, skyGlowAlpha))
      skyGrad.addColorStop(1, rgba(bgRgb, hasBackdropMedia ? 0.88 : 1))
      ctx.fillStyle = skyGrad
      ctx.fillRect(0, 0, width, height)

      // Atmospheric horizon bloom centered dynamically on vanishing point X/Y
      const glowRadius = Math.max(width * 0.52, 340)
      const glowGrad = ctx.createRadialGradient(
        vp.x,
        vp.y,
        glowRadius * 0.02,
        vp.x,
        vp.y,
        glowRadius,
      )
      glowGrad.addColorStop(0, rgba(horizonAmber, hasBackdropMedia ? 0.34 : 0.44))
      glowGrad.addColorStop(0.42, rgba(horizonDeep, hasBackdropMedia ? 0.22 : 0.32))
      glowGrad.addColorStop(1, rgba(bgRgb, 0))
      ctx.fillStyle = glowGrad
      ctx.fillRect(0, 0, width, height)

      // 2. Undulating 3-layer dark mountain silhouettes hugging the horizon with distinct parallax
      const parallaxShiftX = (safePose.yaw / 8) * Math.min(84, width * 0.065)
      const parallaxShiftY = (safePose.pitch / 8) * Math.min(34, height * 0.045)
      const segmentCount = width < 640 ? 28 : 48

      ctx.save()
      ctx.translate(vp.x, vp.y)
      ctx.rotate(rollRad * 0.45)
      ctx.translate(-vp.x, -vp.y)

      for (let layerIdx = 0; layerIdx < FPV_MOUNTAIN_LAYERS.length; layerIdx += 1) {
        const layer = FPV_MOUNTAIN_LAYERS[layerIdx]!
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
        ctx.moveTo(pts[0]!.x, height + 160)
        ctx.lineTo(pts[0]!.x, pts[0]!.y)
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1]!
          const curr = pts[i]!
          const midX = (prev.x + curr.x) * 0.5
          const midY = (prev.y + curr.y) * 0.5
          ctx.quadraticCurveTo(prev.x, prev.y, midX, midY)
        }
        const lastPt = pts[pts.length - 1]!
        ctx.lineTo(lastPt.x, lastPt.y)
        ctx.lineTo(lastPt.x, height + 160)
        ctx.closePath()

        const layerShade = mixRgb(
          bgRgb,
          horizonDeep,
          layerIdx === 0 ? 0.14 : layerIdx === 1 ? 0.06 : 0,
        )
        ctx.fillStyle = rgba(layerShade, layer.fillAlpha)
        ctx.fill()

        // Whisper-thin burnt-orange atmospheric rim light on mountain crests
        ctx.beginPath()
        ctx.moveTo(pts[0]!.x, pts[0]!.y)
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1]!
          const curr = pts[i]!
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5)
        }
        ctx.strokeStyle = rgba(horizonAmber, layer.rimAlpha)
        ctx.lineWidth = 1
        ctx.stroke()
      }

      // Ground plane dark base below near horizon so the 3D perspective grid reads crisply
      const groundTopY = vp.y + height * 0.015
      const groundGrad = ctx.createLinearGradient(0, groundTopY, 0, height + 120)
      groundGrad.addColorStop(0, rgba(bgRgb, 0.88))
      groundGrad.addColorStop(0.35, rgba(bgRgb, 0.96))
      groundGrad.addColorStop(1, rgba(bgRgb, 1))
      ctx.fillStyle = groundGrad
      ctx.fillRect(-160, groundTopY, width + 320, height - groundTopY + 260)

      // Subtle ember horizon line
      ctx.beginPath()
      ctx.moveTo(-120, vp.y)
      ctx.lineTo(width + 120, vp.y)
      ctx.strokeStyle = rgba(horizonAmber, 0.24)
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.restore()

      // 3. Hairline 1px 3D perspective red-orange grid converging to the dynamic vanishing point
      const hairline = 1 / dpr < 1 ? 1 : 1
      ctx.lineWidth = hairline
      const zShift = forwardOffset % GRID_Z_SPACING
      const xDrift = (safePose.yaw / 8) * 1.4

      // Longitudinal grid rays fading smoothly toward horizon
      const zSteps = [FPV_GRID_NEAR_Z, 2.2, 5.2, 10.5, 18.0, FPV_GRID_FAR_Z]
      for (let gx = -GRID_X_HALF_COUNT; gx <= GRID_X_HALF_COUNT; gx += 1) {
        const worldX = gx * GRID_X_SPACING - xDrift
        const lateralFade = 1 - Math.min(0.75, (Math.abs(gx) / (GRID_X_HALF_COUNT + 1)) * 0.72)

        for (let s = 0; s < zSteps.length - 1; s += 1) {
          const p0 = projectGridPoint(worldX, zSteps[s]!, safePose, viewport)
          const p1 = projectGridPoint(worldX, zSteps[s + 1]!, safePose, viewport)
          if (!p0 || !p1) {
            continue
          }
          const avgDepth = (p0.depthFactor + p1.depthFactor) * 0.5
          const alpha = Math.pow(avgDepth, 1.4) * 0.38 * lateralFade
          if (alpha < 0.012) {
            continue
          }
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(p1.x, p1.y)
          ctx.strokeStyle = rgba(gridColor, alpha)
          ctx.stroke()
        }
      }

      // Transverse depth lines scrolling forward toward camera and fading into distance
      const maxSpanX = GRID_X_HALF_COUNT * GRID_X_SPACING
      for (let zBase = FPV_GRID_FAR_Z; zBase >= FPV_GRID_NEAR_Z; zBase -= GRID_Z_SPACING) {
        const worldZ = zBase - zShift
        if (worldZ <= FPV_GRID_NEAR_Z * 0.75) {
          continue
        }
        const leftPt = projectGridPoint(-maxSpanX - xDrift, worldZ, safePose, viewport)
        const rightPt = projectGridPoint(maxSpanX - xDrift, worldZ, safePose, viewport)
        if (!leftPt || !rightPt) {
          continue
        }
        const depth = (leftPt.depthFactor + rightPt.depthFactor) * 0.5
        const alpha = Math.pow(depth, 1.55) * 0.34
        if (alpha < 0.012) {
          continue
        }
        ctx.beginPath()
        ctx.moveTo(leftPt.x, leftPt.y)
        ctx.lineTo(rightPt.x, rightPt.y)
        ctx.strokeStyle = rgba(gridColor, alpha)
        ctx.stroke()
      }

      // 4. Minimalist center artificial-horizon reticle ticks (rolls & pitches gently with pose)
      const cx = width * 0.5
      const cy = height * 0.5 + (vp.y - baseHorizonY) * 0.22
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(rollRad)
      ctx.strokeStyle = rgba(accentRgb, 0.28)
      ctx.lineWidth = 1

      // Left & right artificial-horizon wings
      ctx.beginPath()
      ctx.moveTo(-58, 0)
      ctx.lineTo(-26, 0)
      ctx.moveTo(26, 0)
      ctx.lineTo(58, 0)
      // Tiny downward reference hooks
      ctx.moveTo(-26, 0)
      ctx.lineTo(-26, 5)
      ctx.moveTo(26, 0)
      ctx.lineTo(26, 5)
      // Subtle pitch ladder ticks above & below center
      ctx.moveTo(-14, -22)
      ctx.lineTo(14, -22)
      ctx.moveTo(-14, 22)
      ctx.lineTo(14, 22)
      ctx.stroke()
      ctx.restore()

      ctx.restore()
    }

    const stopLoop = (): void => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      canvas.setAttribute('data-raf-active', 'false')
    }

    const tick = (nowMs: number): void => {
      rafId = null
      if (prefersReducedMotion || !isVisible || isPageHidden) {
        canvas.setAttribute('data-raf-active', 'false')
        return
      }

      const rawDt = lastFrameMs > 0 ? (nowMs - lastFrameMs) / 1000 : 0.016
      const dt = Math.min(0.08, Math.max(0.001, rawDt))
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

      canvas.setAttribute('data-raf-active', 'true')
      rafId = window.requestAnimationFrame(tick)
    }

    const startLoop = (): void => {
      if (prefersReducedMotion || !isVisible || isPageHidden || rafId !== null) {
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
    }

    // Initial sizing & first frame draw (reduced-motion stops cleanly after this single static frame)
    syncCanvasSize()
    drawScene({ yaw: 0, pitch: 0, roll: 0 }, 0)
    setReady(true)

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
  }, [hasBackdropMedia])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      data-testid="hero-fpv-horizon-canvas"
      data-reduced-motion={reducedMotionAttr ? 'true' : 'false'}
      data-raf-active="false"
      className={`bay-horizon-canvas pointer-events-none absolute inset-0 h-full w-full select-none transition-opacity duration-500 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  )
}
