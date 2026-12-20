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
}

const DEFAULT_ACCENT_RGB: readonly [number, number, number] = [255, 72, 0]
const DEFAULT_BG_RGB: readonly [number, number, number] = [0, 0, 0]
const HUD_PUBLISH_INTERVAL_MS = 100
const POINTER_IDLE_RELEASE_MS = 3200
const GRID_SPEED_UNITS_PER_SEC = 3.1
const LONGITUDINAL_Z_STEPS = [1.8, 2.8, 4.4, 7.2, 12.5, 22, 42, 96, 190] as const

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
 * - Deep pure black upper sky warming smoothly through dark umber and burnt amber into a
 *   luminous burnt-orange horizon glow at 44% hero height (matching the SSR static SVG).
 * - 3 undulating brown-black mountain silhouette layers (farther lighter, nearer darker)
 *   with distinct horizontal/vertical parallax.
 * - Dense hairline 1px red-orange 3D perspective grid brighter near the horizon and fading
 *   softly toward the viewer, with brighter horizontal rhythm lines scrolling forward.
 * - Publishes dynamic vanishing-point offsets to HeroFpvHud's drone reticle via DOM refs.
 * - DPR capped at 2, ResizeObserver, IntersectionObserver + document.hidden pause.
 * - prefers-reduced-motion draws 1 static frame with zero RAF loop & zero pointer listeners.
 * - Touch / no-hover devices run gentle low-amplitude auto-drift without gyroscope sensors.
 */
export default function HeroFpvHorizonCanvas(_props: HeroFpvHorizonCanvasProps) {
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

    // Palette derived strictly from brand accent & background RGB tokens (zero hex literals)
    const skyWarmDark = mixRgb(bgRgb, accentRgb, 0.09)
    const skyUmberMid = mixRgb(bgRgb, accentRgb, 0.165)
    const skyBurntNear = mixRgb(bgRgb, accentRgb, 0.29)
    const horizonBand = mixRgb(bgRgb, mixRgb(accentRgb, [255, 114, 28], 0.22), 0.58)
    const horizonBloomCore = mixRgb(accentRgb, [255, 124, 42], 0.34)
    const horizonBloomMid = mixRgb(bgRgb, accentRgb, 0.78)
    const mountainUmber = mixRgb(accentRgb, [145, 76, 42], 0.52)
    const groundReflect = mixRgb(bgRgb, accentRgb, 0.19)
    const groundDeep = mixRgb(bgRgb, accentRgb, 0.055)
    const gridColor = mixRgb(accentRgb, [255, 96, 28], 0.3)
    const gridRhythmColor = mixRgb(accentRgb, [255, 162, 84], 0.48)
    const rimHighlight = mixRgb(accentRgb, [255, 138, 64], 0.42)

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
      const horizonStop = Math.min(0.62, Math.max(0.28, vp.y / Math.max(1, height)))

      ctx.save()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, width, height)

      // 1. Sky gradient: pure black top -> warm dark umber -> vivid burnt orange at 44% horizon
      const skyGrad = ctx.createLinearGradient(0, 0, 0, height)
      skyGrad.addColorStop(0, rgba(bgRgb, 1))
      skyGrad.addColorStop(Math.max(0.06, horizonStop * 0.25), rgba(bgRgb, 1))
      skyGrad.addColorStop(Math.max(0.14, horizonStop * 0.5), rgba(skyWarmDark, 1))
      skyGrad.addColorStop(Math.max(0.2, horizonStop * 0.68), rgba(skyUmberMid, 1))
      skyGrad.addColorStop(Math.max(0.26, horizonStop * 0.84), rgba(skyBurntNear, 1))
      skyGrad.addColorStop(horizonStop, rgba(horizonBand, 1))
      skyGrad.addColorStop(Math.min(0.95, horizonStop + 0.05), rgba(groundReflect, 1))
      skyGrad.addColorStop(Math.min(0.97, horizonStop + 0.17), rgba(groundDeep, 1))
      skyGrad.addColorStop(Math.min(0.99, horizonStop + 0.38), rgba(bgRgb, 1))
      skyGrad.addColorStop(1, rgba(bgRgb, 1))
      ctx.fillStyle = skyGrad
      ctx.fillRect(0, 0, width, height)

      // Wide elliptical horizon bloom centered dynamically on vanishing point X/Y
      const glowRadiusX = Math.max(width * 0.72, 380)
      const glowScaleY = Math.max(0.26, Math.min(0.5, (height * 0.32) / glowRadiusX))
      ctx.save()
      ctx.translate(vp.x, vp.y)
      ctx.scale(1, glowScaleY)
      const glowGrad = ctx.createRadialGradient(0, 0, glowRadiusX * 0.02, 0, 0, glowRadiusX)
      glowGrad.addColorStop(0, rgba(horizonBloomCore, 0.56))
      glowGrad.addColorStop(0.38, rgba(horizonBloomMid, 0.32))
      glowGrad.addColorStop(0.72, rgba(skyBurntNear, 0.14))
      glowGrad.addColorStop(1, rgba(bgRgb, 0))
      ctx.fillStyle = glowGrad
      ctx.fillRect(-glowRadiusX, -glowRadiusX, glowRadiusX * 2, glowRadiusX * 2)
      ctx.restore()

      // 2. Three undulating brown-black mountain silhouettes (farther lighter, nearer darker)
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
        ctx.moveTo(pts[0]!.x, height + 180)
        ctx.lineTo(pts[0]!.x, pts[0]!.y)
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1]!
          const curr = pts[i]!
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5)
        }
        const lastPt = pts[pts.length - 1]!
        ctx.lineTo(lastPt.x, lastPt.y)
        ctx.lineTo(lastPt.x, height + 180)
        ctx.closePath()

        const layerShade = mixRgb(bgRgb, mountainUmber, layer.shadeMix)
        ctx.fillStyle = rgba(layerShade, layer.fillAlpha)
        ctx.fill()

        // Crisp backlit horizon rim on each mountain crest to reinforce silhouette separation
        ctx.beginPath()
        ctx.moveTo(pts[0]!.x, pts[0]!.y)
        for (let i = 1; i < pts.length; i += 1) {
          const prev = pts[i - 1]!
          const curr = pts[i]!
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) * 0.5, (prev.y + curr.y) * 0.5)
        }
        ctx.strokeStyle = rgba(rimHighlight, layer.rimAlpha)
        ctx.lineWidth = 1
        ctx.stroke()
      }

      // Ground plane base cleanly anchored at horizon Y
      const groundGrad = ctx.createLinearGradient(0, vp.y, 0, height + 140)
      groundGrad.addColorStop(0, rgba(groundReflect, 0.96))
      groundGrad.addColorStop(0.22, rgba(groundDeep, 0.98))
      groundGrad.addColorStop(0.58, rgba(bgRgb, 1))
      groundGrad.addColorStop(1, rgba(bgRgb, 1))
      ctx.fillStyle = groundGrad
      ctx.fillRect(-180, vp.y, width + 360, height - vp.y + 280)

      // Luminous horizon rim stroke separating mountain foothills from the 3D ground grid
      ctx.beginPath()
      ctx.moveTo(-160, vp.y)
      ctx.lineTo(width + 160, vp.y)
      ctx.strokeStyle = rgba(horizonBloomCore, 0.62)
      ctx.lineWidth = 1
      ctx.stroke()

      ctx.restore()

      // 3. Dense 1px 3D perspective red-orange grid (bright near horizon, fading toward viewer)
      ctx.save()
      ctx.beginPath()
      ctx.translate(vp.x, vp.y)
      ctx.rotate(rollRad)
      ctx.rect(-width * 1.5, 0, width * 3, height * 2)
      ctx.clip()
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      ctx.lineWidth = 1
      const baseRowIndex = Math.floor(forwardOffset / FPV_GRID_Z_SPACING)
      const zShift = forwardOffset - baseRowIndex * FPV_GRID_Z_SPACING
      const xDrift = (safePose.yaw / 8) * 1.15

      // Dense converging longitudinal rays brightening toward the horizon and fading near the viewer
      for (let gx = -FPV_GRID_X_HALF_COUNT; gx <= FPV_GRID_X_HALF_COUNT; gx += 1) {
        const worldX = gx * FPV_GRID_X_SPACING - xDrift
        const lateralRatio = Math.abs(gx) / (FPV_GRID_X_HALF_COUNT + 1)
        const lateralFade = 1 - Math.min(0.62, lateralRatio * 0.58)

        for (let s = 0; s < LONGITUDINAL_Z_STEPS.length - 1; s += 1) {
          const p0 = projectGridPoint(worldX, LONGITUDINAL_Z_STEPS[s]!, safePose, viewport)
          const p1 = projectGridPoint(worldX, LONGITUDINAL_Z_STEPS[s + 1]!, safePose, viewport)
          if (!p0 || !p1) {
            continue
          }
          const avgDepth = (p0.depthFactor + p1.depthFactor) * 0.5
          const alpha = computeGridLineAlpha(avgDepth, lateralFade, false)
          if (alpha < 0.015) {
            continue
          }
          ctx.beginPath()
          ctx.moveTo(p0.x, p0.y)
          ctx.lineTo(p1.x, p1.y)
          ctx.strokeStyle = rgba(gridColor, alpha)
          ctx.stroke()
        }
      }

      // Transverse depth lines scrolling forward with brighter rhythm pulse lines every Nth row
      const maxSpanX = (FPV_GRID_X_HALF_COUNT + 2) * FPV_GRID_X_SPACING
      const totalRows = Math.ceil((FPV_GRID_FAR_Z - FPV_GRID_NEAR_Z) / FPV_GRID_Z_SPACING)
      for (let k = totalRows; k >= 0; k -= 1) {
        const worldZ = FPV_GRID_NEAR_Z + k * FPV_GRID_Z_SPACING - zShift
        if (worldZ <= FPV_GRID_NEAR_Z * 0.72) {
          continue
        }
        const leftPt = projectGridPoint(-maxSpanX - xDrift, worldZ, safePose, viewport)
        const rightPt = projectGridPoint(maxSpanX - xDrift, worldZ, safePose, viewport)
        if (!leftPt || !rightPt) {
          continue
        }
        const depth = (leftPt.depthFactor + rightPt.depthFactor) * 0.5
        const absoluteRowIndex = baseRowIndex + k
        const isRhythmLine =
          ((absoluteRowIndex % FPV_GRID_RHYTHM_STEP) + FPV_GRID_RHYTHM_STEP) %
            FPV_GRID_RHYTHM_STEP ===
          0
        const alpha = computeGridLineAlpha(depth, 1, isRhythmLine)
        if (alpha < 0.015) {
          continue
        }
        ctx.beginPath()
        ctx.moveTo(leftPt.x, leftPt.y)
        ctx.lineTo(rightPt.x, rightPt.y)
        ctx.strokeStyle = rgba(isRhythmLine ? gridRhythmColor : gridColor, alpha)
        ctx.stroke()
      }

      ctx.restore()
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
      className={`bay-horizon-canvas pointer-events-none absolute inset-0 h-full w-full select-none transition-opacity duration-500 ${
        ready ? 'opacity-100' : 'opacity-0'
      }`}
    />
  )
}
