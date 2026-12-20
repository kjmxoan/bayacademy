import {
  FPV_BASE_ALTITUDE_M,
  FPV_BASE_HEADING_DEG,
  FPV_HORIZON_RATIO,
  type HudTelemetry,
  publishHeroHorizonTelemetry,
  publishHeroReticlePose,
  type ReticlePose,
  subscribeHeroHorizonTelemetry,
  subscribeHeroReticlePose,
} from './fpv-horizon-telemetry'

export {
  FPV_BASE_ALTITUDE_M,
  FPV_BASE_HEADING_DEG,
  FPV_HORIZON_RATIO,
  type HudTelemetry,
  publishHeroHorizonTelemetry,
  publishHeroReticlePose,
  type ReticlePose,
  subscribeHeroHorizonTelemetry,
  subscribeHeroReticlePose,
}

export interface FpvPose {
  /** Horizontal yaw angle in degrees (clamped to [-8, 8]). */
  yaw: number
  /** Vertical pitch angle in degrees (clamped to [-8, 8]). */
  pitch: number
  /** Bank roll angle in degrees (clamped to [-3, 3]). */
  roll: number
}

export interface FpvViewport {
  width: number
  height: number
}

export interface ProjectedPoint {
  x: number
  y: number
  /** Normalized depth visibility factor in [0, 1] (1 near camera -> 0 at horizon). */
  depthFactor: number
}

export interface MountainLayerSpec {
  readonly id: 'far' | 'mid' | 'near'
  readonly parallaxX: number
  readonly parallaxY: number
  readonly baseOffsetRatio: number
  readonly amplitudeRatio: number
  /** Atmospheric haze mix toward warm brown-amber (farther layers are lighter than nearer layers). */
  readonly shadeMix: number
  readonly fillAlpha: number
  readonly rimAlpha: number
  readonly phase: number
  readonly freqA: number
  readonly freqB: number
  readonly freqC: number
}

export const FPV_MAX_YAW_DEG = 8
export const FPV_MAX_PITCH_DEG = 8
export const FPV_MAX_ROLL_DEG = 3
export const FPV_DAMPING_TIME_S = 0.38
export const FPV_CAMERA_HEIGHT = 1.65
export const FPV_GRID_NEAR_Z = 2.2
export const FPV_GRID_FAR_Z = 82
export const FPV_GRID_X_SPACING = 0.5
export const FPV_GRID_X_HALF_COUNT = 38
export const FPV_GRID_Z_SPACING = 2.4
export const FPV_GRID_RHYTHM_STEP = 4

const DEG_TO_RAD = Math.PI / 180

export const FPV_MOUNTAIN_LAYERS: readonly MountainLayerSpec[] = [
  {
    id: 'far',
    parallaxX: 0.35,
    parallaxY: 0.25,
    baseOffsetRatio: -0.002,
    amplitudeRatio: 0.155,
    shadeMix: 0.24,
    fillAlpha: 0.98,
    rimAlpha: 0.5,
    phase: 0.65,
    freqA: 2.05,
    freqB: 4.5,
    freqC: 9.1,
  },
  {
    id: 'mid',
    parallaxX: 0.72,
    parallaxY: 0.55,
    baseOffsetRatio: 0.004,
    amplitudeRatio: 0.105,
    shadeMix: 0.14,
    fillAlpha: 0.99,
    rimAlpha: 0.32,
    phase: 2.15,
    freqA: 2.55,
    freqB: 5.4,
    freqC: 10.9,
  },
  {
    id: 'near',
    parallaxX: 1.18,
    parallaxY: 0.9,
    baseOffsetRatio: 0.01,
    amplitudeRatio: 0.062,
    shadeMix: 0.055,
    fillAlpha: 1,
    rimAlpha: 0.18,
    phase: 3.65,
    freqA: 3.05,
    freqB: 6.3,
    freqC: 12.6,
  },
] as const

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  if (value < min) {
    return min
  }
  if (value > max) {
    return max
  }
  return value === 0 ? 0 : value
}

export function clampAngles(pose: FpvPose): FpvPose {
  return {
    yaw: clamp(pose.yaw, -FPV_MAX_YAW_DEG, FPV_MAX_YAW_DEG),
    pitch: clamp(pose.pitch, -FPV_MAX_PITCH_DEG, FPV_MAX_PITCH_DEG),
    roll: clamp(pose.roll, -FPV_MAX_ROLL_DEG, FPV_MAX_ROLL_DEG),
  }
}

/**
 * Frame-rate independent exponential smoothing toward `target`.
 * `responseSeconds` is the ~95% settling window (3 * tau), tuned to 0.3–0.5s.
 */
export function damp(
  current: number,
  target: number,
  dtSeconds: number,
  responseSeconds = FPV_DAMPING_TIME_S,
): number {
  if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) {
    return current
  }
  const tau = Math.max(1e-4, responseSeconds / 3)
  const factor = 1 - Math.exp(-dtSeconds / tau)
  return current + (target - current) * factor
}

/**
 * Converts normalized pointer coordinates in [-1, 1] relative to hero center
 * into clamped yaw (±8°), pitch (±8°), and horizontal-motion-driven roll (±3°).
 */
export function pointerToTargetPose(
  normX: number,
  normY: number,
  prevNormX: number,
  dtSeconds: number,
): FpvPose {
  const safeX = clamp(normX, -1, 1)
  const safeY = clamp(normY, -1, 1)
  const safePrevX = clamp(prevNormX, -1, 1)
  const safeDt = Math.max(0.008, Number.isFinite(dtSeconds) ? dtSeconds : 0.016)

  const velocityX = (safeX - safePrevX) / safeDt
  const rawRoll = safeX * 1.15 + clamp(velocityX * 0.65, -2.2, 2.2)

  return clampAngles({
    yaw: safeX * FPV_MAX_YAW_DEG,
    pitch: -safeY * FPV_MAX_PITCH_DEG,
    roll: rawRoll,
  })
}

/**
 * Gentle organic auto-drift pose when pointer is idle or on touch/no-hover devices.
 */
export function computeIdleDriftPose(elapsedSeconds: number, amplitudeScale = 1): FpvPose {
  const t = Number.isFinite(elapsedSeconds) ? elapsedSeconds : 0
  const scale = clamp(amplitudeScale, 0, 1.5)
  return clampAngles({
    yaw: Math.sin(t * 0.42) * 2.4 * scale + Math.sin(t * 0.19) * 0.7 * scale,
    pitch: Math.cos(t * 0.31) * 1.35 * scale,
    roll: Math.sin(t * 0.42 + 0.55) * 0.85 * scale,
  })
}

function getFocalLength(viewport: FpvViewport): number {
  return Math.max(260, Math.min(viewport.width, viewport.height) * 0.92)
}

/**
 * Projects the forward horizon vanishing point `(0, 0, +Infinity)` under camera yaw & pitch.
 */
export function computeVanishingPoint(
  pose: FpvPose,
  viewport: FpvViewport,
): { x: number; y: number } {
  const safe = clampAngles(pose)
  const focal = getFocalLength(viewport)
  const yawRad = safe.yaw * DEG_TO_RAD
  const pitchRad = safe.pitch * DEG_TO_RAD

  const x = viewport.width * 0.5 - Math.tan(yawRad) * focal
  const y = viewport.height * FPV_HORIZON_RATIO + Math.tan(pitchRad) * focal
  return { x, y }
}

/**
 * True 3D pinhole perspective projection of a point `(worldX, -FPV_CAMERA_HEIGHT, worldZ)`
 * on the ground plane under camera yaw, pitch, and roll rotations.
 */
export function projectGridPoint(
  worldX: number,
  worldZ: number,
  pose: FpvPose,
  viewport: FpvViewport,
  cameraHeight = FPV_CAMERA_HEIGHT,
): ProjectedPoint | null {
  if (!Number.isFinite(worldX) || !Number.isFinite(worldZ) || worldZ <= 0.15) {
    return null
  }

  const safe = clampAngles(pose)
  const yawRad = safe.yaw * DEG_TO_RAD
  const pitchRad = safe.pitch * DEG_TO_RAD
  const rollRad = safe.roll * DEG_TO_RAD

  const wx = worldX
  const wy = -cameraHeight
  const wz = worldZ

  // 1. Yaw rotation around Y axis
  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const x1 = wx * cosY - wz * sinY
  const z1 = wx * sinY + wz * cosY

  // 2. Pitch rotation around X axis
  const cosP = Math.cos(pitchRad)
  const sinP = Math.sin(pitchRad)
  const y2 = wy * cosP - z1 * sinP
  const z2 = wy * sinP + z1 * cosP

  if (z2 <= 0.2) {
    return null
  }

  // 3. Roll rotation around Z axis
  const cosR = Math.cos(rollRad)
  const sinR = Math.sin(rollRad)
  const x3 = x1 * cosR - y2 * sinR
  const y3 = x1 * sinR + y2 * cosR

  const focal = getFocalLength(viewport)
  const screenX = viewport.width * 0.5 + (x3 / z2) * focal
  const screenY = viewport.height * FPV_HORIZON_RATIO - (y3 / z2) * focal

  // Reciprocal-Z normalization maps linearly onto screen Y from bottom (1) to horizon (0)
  const invFar = 1 / FPV_GRID_FAR_Z
  const invNear = 1 / FPV_GRID_NEAR_Z
  const depthT = clamp((1 / z2 - invFar) / (invNear - invFar), 0, 1)

  return {
    x: screenX,
    y: screenY,
    depthFactor: depthT,
  }
}

/**
 * Computes 3D perspective grid line opacity:
 * - Increases smoothly near the horizon (`depthFactor -> 0`) where the burnt-orange glow peaks.
 * - Fades gently toward the viewer (`depthFactor -> 1`) so foreground copy stays uncluttered.
 * - Optional `isRhythmLine` boosts select transverse lines to create forward-motion cadence.
 */
export function computeGridLineAlpha(
  depthFactor: number,
  lateralFade = 1,
  isRhythmLine = false,
): number {
  const proximityToHorizon = clamp(1 - depthFactor, 0, 1)
  const baseCurve = 0.05 + Math.pow(proximityToHorizon, 1.8) * 0.48
  const rhythmBoost = isRhythmLine ? 1.65 : 1
  return clamp(baseCurve * rhythmBoost * clamp(lateralFade, 0, 1), 0, 0.88)
}

/**
 * Evaluates a smooth multi-harmonic silhouette height offset (in [0, 1]) for a mountain layer.
 */
export function sampleMountainRidgeNormalized(u: number, layer: MountainLayerSpec): number {
  const waveA = Math.sin(u * Math.PI * layer.freqA + layer.phase) * 0.52
  const waveB = Math.sin(u * Math.PI * layer.freqB + layer.phase * 1.7) * 0.3
  const waveC = Math.sin(u * Math.PI * layer.freqC + layer.phase * 2.3) * 0.14
  // Dramatic valley saddle around the center vanishing point so horizon glow & reticle read cleanly
  const saddle = -Math.exp(-Math.pow((u - 0.5) / 0.23, 2)) * 0.34
  const raw = 0.54 + waveA * 0.44 + waveB * 0.44 + waveC * 0.38 + saddle
  return clamp(raw, 0.05, 1)
}

/**
 * Generates screen-space ridge points for one parallax mountain silhouette layer,
 * overscanned horizontally so roll & parallax never expose canvas edges.
 */
export function generateMountainPoints(
  width: number,
  horizonY: number,
  layerIndex: number,
  parallaxOffsetX: number,
  parallaxOffsetY: number,
  segments = 48,
): Array<{ x: number; y: number }> {
  const layer = FPV_MOUNTAIN_LAYERS[layerIndex] ?? FPV_MOUNTAIN_LAYERS[0]!
  const safeSegments = Math.max(8, Math.floor(segments))
  const overscan = Math.max(96, width * 0.14)
  const startX = -overscan
  const spanX = width + overscan * 2
  const heightRef = Math.max(360, horizonY / FPV_HORIZON_RATIO)
  const baseY = horizonY + heightRef * layer.baseOffsetRatio + parallaxOffsetY * layer.parallaxY
  const peakAmp = heightRef * layer.amplitudeRatio

  const points: Array<{ x: number; y: number }> = []
  for (let i = 0; i <= safeSegments; i += 1) {
    const t = i / safeSegments
    const x = startX + t * spanX
    const u = (x - parallaxOffsetX * layer.parallaxX) / Math.max(320, width)
    const ridge = sampleMountainRidgeNormalized(u, layer)
    points.push({
      x,
      y: baseY - ridge * peakAmp,
    })
  }
  return points
}

/**
 * Formats subtle HUD ALT & heading telemetry derived from the live camera pose.
 */
export function computeHudTelemetry(pose: FpvPose): HudTelemetry {
  const safe = clampAngles(pose)
  const altitudeMeters = Math.round(FPV_BASE_ALTITUDE_M + safe.pitch * 0.5)
  const headingDeg = ((Math.round(FPV_BASE_HEADING_DEG + safe.yaw * 2.5) % 360) + 360) % 360
  return {
    altitudeMeters,
    headingDeg,
    altitudeText: `ALT ${altitudeMeters}m`,
    headingText: `HDG ${String(headingDeg).padStart(3, '0')}°`,
  }
}

/**
 * Parses space- or comma-separated RGB channel values from CSS custom properties
 * (e.g. `"255 72 0"` or `"rgb(255, 72, 0)"`) without hardcoding hex literals in TSX.
 */
export function parseRgbChannels(
  raw: string | null | undefined,
  fallback: readonly [number, number, number],
): [number, number, number] {
  if (!raw) {
    return [fallback[0], fallback[1], fallback[2]]
  }
  const matches = raw.match(/\d+/g)
  if (!matches || matches.length < 3) {
    return [fallback[0], fallback[1], fallback[2]]
  }
  const r = clamp(Number(matches[0]), 0, 255)
  const g = clamp(Number(matches[1]), 0, 255)
  const b = clamp(Number(matches[2]), 0, 255)
  return [r, g, b]
}
