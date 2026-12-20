import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  clamp,
  clampAngles,
  computeGridLineAlpha,
  computeHudTelemetry,
  computeIdleDriftPose,
  computeVanishingPoint,
  damp,
  FPV_BASE_ALTITUDE_M,
  FPV_DAMPING_TIME_S,
  FPV_HORIZON_RATIO,
  FPV_MAX_PITCH_DEG,
  FPV_MAX_ROLL_DEG,
  FPV_MAX_YAW_DEG,
  FPV_MOUNTAIN_LAYERS,
  generateMountainPoints,
  parseRgbChannels,
  pointerToTargetPose,
  projectGridPoint,
} from '@/lib/fpv-horizon'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8')
}

describe('UI-09 — FPV Horizon pure math (clamp, dt lerp/damping, perspective projection, parallax, telemetry)', () => {
  it('clamps scalar values and FPV camera angles strictly to yaw ±8°, pitch ±8°, roll ±3°', () => {
    expect(clamp(12, -8, 8)).toBe(8)
    expect(clamp(-25, -8, 8)).toBe(-8)
    expect(clamp(Number.NaN, -8, 8)).toBe(0)
    expect(clamp(Number.POSITIVE_INFINITY, -8, 8)).toBe(0)

    expect(clampAngles({ yaw: 20, pitch: -15, roll: 9 })).toEqual({
      yaw: FPV_MAX_YAW_DEG,
      pitch: -FPV_MAX_PITCH_DEG,
      roll: FPV_MAX_ROLL_DEG,
    })
    expect(clampAngles({ yaw: -3.5, pitch: 4.2, roll: -1.5 })).toEqual({
      yaw: -3.5,
      pitch: 4.2,
      roll: -1.5,
    })
  })

  it('performs frame-rate independent delta-time exponential damping (0.3-0.5s settling) without overshooting', () => {
    expect(FPV_DAMPING_TIME_S).toBeGreaterThanOrEqual(0.3)
    expect(FPV_DAMPING_TIME_S).toBeLessThanOrEqual(0.5)

    // dt <= 0 preserves current value
    expect(damp(2, 8, 0)).toBe(2)
    expect(damp(2, 8, -0.05)).toBe(2)

    // Frame-rate invariance: two 16ms steps equal one 32ms step
    const oneStep = damp(0, 8, 0.032)
    const twoSteps = damp(damp(0, 8, 0.016), 8, 0.016)
    expect(twoSteps).toBeCloseTo(oneStep, 10)

    // Reaches ~95% within settling time without overshooting
    const settled = damp(0, 10, FPV_DAMPING_TIME_S)
    expect(settled).toBeGreaterThan(9.3)
    expect(settled).toBeLessThanOrEqual(10)

    // Very large dt never overshoots target
    expect(damp(0, -8, 10)).toBeCloseTo(-8, 6)
    expect(damp(0, -8, 10)).toBeGreaterThanOrEqual(-8)
  })

  it('maps pointer position and lateral movement into clamped target yaw, pitch, and roll', () => {
    const neutral = pointerToTargetPose(0, 0, 0, 0.016)
    expect(neutral).toEqual({ yaw: 0, pitch: 0, roll: 0 })

    // Pointer top-right moving rightward -> positive yaw, positive pitch, positive/bounded roll
    const rightUp = pointerToTargetPose(1, -1, 0.7, 0.016)
    expect(rightUp.yaw).toBe(FPV_MAX_YAW_DEG)
    expect(rightUp.pitch).toBe(FPV_MAX_PITCH_DEG)
    expect(Math.abs(rightUp.roll)).toBeGreaterThan(0)
    expect(Math.abs(rightUp.roll)).toBeLessThanOrEqual(FPV_MAX_ROLL_DEG)

    // Extreme pointer velocity still strictly clamps roll to ±3°
    const extreme = pointerToTargetPose(5, 5, -5, 0.001)
    expect(extreme.yaw).toBe(FPV_MAX_YAW_DEG)
    expect(extreme.pitch).toBe(-FPV_MAX_PITCH_DEG)
    expect(Math.abs(extreme.roll)).toBeLessThanOrEqual(FPV_MAX_ROLL_DEG)
  })

  it('computes bounded idle auto-drift poses and scales amplitude down for touch/no-hover devices', () => {
    const samplesDesktop = [0, 0.7, 1.5, 2.9, 4.2, 6.1].map((t) => computeIdleDriftPose(t, 1))
    const samplesTouch = [0, 0.7, 1.5, 2.9, 4.2, 6.1].map((t) => computeIdleDriftPose(t, 0.45))

    let maxDesktopYaw = 0
    let maxTouchYaw = 0
    for (let i = 0; i < samplesDesktop.length; i += 1) {
      const d = samplesDesktop[i]!
      const tc = samplesTouch[i]!
      expect(Math.abs(d.yaw)).toBeLessThanOrEqual(FPV_MAX_YAW_DEG)
      expect(Math.abs(d.pitch)).toBeLessThanOrEqual(FPV_MAX_PITCH_DEG)
      expect(Math.abs(d.roll)).toBeLessThanOrEqual(FPV_MAX_ROLL_DEG)
      maxDesktopYaw = Math.max(maxDesktopYaw, Math.abs(d.yaw))
      maxTouchYaw = Math.max(maxTouchYaw, Math.abs(tc.yaw))
    }

    expect(maxDesktopYaw).toBeGreaterThan(0.5)
    expect(maxTouchYaw).toBeLessThan(maxDesktopYaw)
  })

  it('projects 3D ground grid points toward a dynamic vanishing point with perspective foreshortening, roll tilt, and distance fade', () => {
    const viewport = { width: 1440, height: 900 }
    const neutralPose = { yaw: 0, pitch: 0, roll: 0 }
    const vpNeutral = computeVanishingPoint(neutralPose, viewport)
    expect(vpNeutral.x).toBeCloseTo(viewport.width / 2, 1)

    // Yaw shifts vanishing point horizontally; pitch shifts vanishing point vertically
    const vpYawRight = computeVanishingPoint({ yaw: 6, pitch: 0, roll: 0 }, viewport)
    expect(vpYawRight.x).not.toBeCloseTo(vpNeutral.x, 0)

    const vpPitchUp = computeVanishingPoint({ yaw: 0, pitch: 6, roll: 0 }, viewport)
    expect(vpPitchUp.y).not.toBeCloseTo(vpNeutral.y, 0)

    // Behind-camera point clips to null
    expect(projectGridPoint(0, -1, neutralPose, viewport)).toBeNull()
    expect(projectGridPoint(0, 0.05, neutralPose, viewport)).toBeNull()

    // Perspective convergence: same worldX at farther Z is closer to vanishing point X and fades more
    const nearPt = projectGridPoint(4, 3, neutralPose, viewport)
    const farPt = projectGridPoint(4, 18, neutralPose, viewport)
    expect(nearPt).not.toBeNull()
    expect(farPt).not.toBeNull()
    expect(Math.abs(farPt!.x - vpNeutral.x)).toBeLessThan(Math.abs(nearPt!.x - vpNeutral.x))
    expect(farPt!.y).toBeLessThan(nearPt!.y)
    expect(farPt!.depthFactor).toBeLessThan(nearPt!.depthFactor)

    // Roll tilts symmetric left/right ground points to different screen Y coordinates
    const rolledPose = { yaw: 0, pitch: 0, roll: 3 }
    const leftRolled = projectGridPoint(-4, 4, rolledPose, viewport)
    const rightRolled = projectGridPoint(4, 4, rolledPose, viewport)
    expect(leftRolled).not.toBeNull()
    expect(rightRolled).not.toBeNull()
    expect(Math.abs(leftRolled!.y - rightRolled!.y)).toBeGreaterThan(8)
  })

  it('places horizon at 43-45%, brightens perspective grid toward horizon with rhythm pulses, and shades far mountains lighter than near', () => {
    expect(FPV_HORIZON_RATIO).toBeGreaterThanOrEqual(0.43)
    expect(FPV_HORIZON_RATIO).toBeLessThanOrEqual(0.45)

    // Grid opacity increases near the horizon (depthFactor -> 0) and fades toward the viewer (depthFactor -> 1)
    const alphaNearViewer = computeGridLineAlpha(0.9, 1, false)
    const alphaMid = computeGridLineAlpha(0.45, 1, false)
    const alphaNearHorizon = computeGridLineAlpha(0.08, 1, false)
    expect(alphaNearHorizon).toBeGreaterThan(alphaMid)
    expect(alphaMid).toBeGreaterThan(alphaNearViewer)

    // Rhythm lines are strictly brighter than standard lines at the same depth
    const rhythmMid = computeGridLineAlpha(0.45, 1, true)
    expect(rhythmMid).toBeGreaterThan(alphaMid)

    // 3 mountain layers: far layer has higher shadeMix (lighter brown-black) than mid, mid higher than near
    expect(FPV_MOUNTAIN_LAYERS).toHaveLength(3)
    expect(FPV_MOUNTAIN_LAYERS[0]!.parallaxX).toBeLessThan(FPV_MOUNTAIN_LAYERS[1]!.parallaxX)
    expect(FPV_MOUNTAIN_LAYERS[1]!.parallaxX).toBeLessThan(FPV_MOUNTAIN_LAYERS[2]!.parallaxX)
    expect(FPV_MOUNTAIN_LAYERS[0]!.shadeMix).toBeGreaterThan(FPV_MOUNTAIN_LAYERS[1]!.shadeMix)
    expect(FPV_MOUNTAIN_LAYERS[1]!.shadeMix).toBeGreaterThan(FPV_MOUNTAIN_LAYERS[2]!.shadeMix)

    const pts = generateMountainPoints(1440, 396, 0, 0, 0, 16)
    expect(pts.length).toBeGreaterThanOrEqual(17)
    expect(pts[0]!.x).toBeLessThanOrEqual(0)
    expect(pts[pts.length - 1]!.x).toBeGreaterThanOrEqual(1440)

    const neutralHud = computeHudTelemetry({ yaw: 0, pitch: 0, roll: 0 })
    expect(neutralHud.altitudeMeters).toBe(FPV_BASE_ALTITUDE_M)
    expect(neutralHud.altitudeText).toBe('ALT 12m')
    expect(neutralHud.headingText).toMatch(/^HDG \d{3}°$/)

    const pitchedHud = computeHudTelemetry({ yaw: 6, pitch: 6, roll: 2 })
    expect(pitchedHud.altitudeMeters).toBeGreaterThan(FPV_BASE_ALTITUDE_M)
    expect(pitchedHud.headingDeg).not.toBe(neutralHud.headingDeg)

    expect(parseRgbChannels('255 72 0', [0, 0, 0])).toEqual([255, 72, 0])
    expect(parseRgbChannels('rgb(10, 20, 30)', [0, 0, 0])).toEqual([10, 20, 30])
    expect(parseRgbChannels('invalid', [255, 72, 0])).toEqual([255, 72, 0])
  })

  it('enforces UI-09 performance guards, SSR parity, and poster opacity <= 0.25 while preserving video opacity', () => {
    const pkgRaw = readRepoFile('package.json')
    expect(pkgRaw).not.toMatch(/"three"|"gsap"|"framer-motion"|"@react-three/)

    const loaderSrc = readRepoFile('src/blocks/HeroFpvHorizon.tsx')
    expect(loaderSrc).toContain("import dynamic from 'next/dynamic'")
    expect(loaderSrc).toContain('ssr: false')
    expect(loaderSrc).toContain('requestIdleCallback')
    expect(loaderSrc).toContain('setTimeout')
    expect(loaderSrc).toContain('aria-hidden="true"')
    expect(loaderSrc).toContain('pointer-events-none')
    expect(loaderSrc).toContain('y1="396"')
    expect(loaderSrc).toContain('bay-horizon-static-grid-rhythm')

    const canvasSrc = readRepoFile('src/blocks/HeroFpvHorizonCanvas.tsx')
    expect(canvasSrc).toContain('ResizeObserver')
    expect(canvasSrc).toContain('IntersectionObserver')
    expect(canvasSrc).toContain('visibilitychange')
    expect(canvasSrc).toContain('document.hidden')
    expect(canvasSrc).toContain('prefers-reduced-motion')
    expect(canvasSrc).toContain('Math.min(window.devicePixelRatio || 1, 2)')
    expect(canvasSrc).not.toContain('deviceorientation')
    expect(canvasSrc).not.toContain('DeviceOrientationEvent')
    // Guard against software-renderer CPU starvation (NO_TTI_CPU_IDLE_PERIOD in headless CI)
    expect(canvasSrc).not.toContain('ctx.clip()')
    expect(canvasSrc).toContain('TOUCH_MIN_FRAME_INTERVAL_MS')

    // Poster stays <= 0.25 opacity; video stays opacity-100 when ready
    const heroBlockSrc = readRepoFile('src/blocks/HeroBlock.tsx')
    const showreelSrc = readRepoFile('src/blocks/HeroShowreelMedia.tsx')
    expect(heroBlockSrc).toContain('opacity-15')
    expect(showreelSrc).toContain('opacity-15')
    expect(showreelSrc).toContain("videoReady ? 'opacity-100' : 'opacity-0'")
  })
})
