export interface HudTelemetry {
  altitudeMeters: number
  headingDeg: number
  altitudeText: string
  headingText: string
}

export interface ReticlePose {
  /** Horizontal pixel offset from hero center (tracks dynamic vanishing point X). */
  offsetX: number
  /** Vertical pixel offset from baseline horizon Y (tracks dynamic vanishing point Y). */
  offsetY: number
  /** Bank roll angle in degrees (clamped to [-3, 3]). */
  rollDeg: number
}

export const FPV_BASE_ALTITUDE_M = 12
export const FPV_BASE_HEADING_DEG = 45
/** Baseline horizon line position as a fraction of hero height (43-45%). */
export const FPV_HORIZON_RATIO = 0.44

type TelemetrySubscriber = (telemetry: HudTelemetry) => void
type ReticleSubscriber = (pose: ReticlePose) => void

const telemetrySubscribers = new Set<TelemetrySubscriber>()
const reticleSubscribers = new Set<ReticleSubscriber>()

/**
 * Lightweight zero-React-rerender telemetry channel from FPV Horizon Canvas -> HeroFpvHud refs.
 */
export function subscribeHeroHorizonTelemetry(listener: TelemetrySubscriber): () => void {
  telemetrySubscribers.add(listener)
  return () => {
    telemetrySubscribers.delete(listener)
  }
}

export function publishHeroHorizonTelemetry(telemetry: HudTelemetry): void {
  for (const listener of telemetrySubscribers) {
    listener(telemetry)
  }
}

/**
 * High-frequency DOM-ref transform channel keeping the drone HUD reticle locked onto the vanishing point.
 */
export function subscribeHeroReticlePose(listener: ReticleSubscriber): () => void {
  reticleSubscribers.add(listener)
  return () => {
    reticleSubscribers.delete(listener)
  }
}

export function publishHeroReticlePose(pose: ReticlePose): void {
  for (const listener of reticleSubscribers) {
    listener(pose)
  }
}
