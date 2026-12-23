import {
  BAY_WORLD_MAP_SCALE,
  type BayWorldPoint,
  type BayWorldZone,
  cardinal,
  type CardinalDirection,
  normalizeBayWorldPath,
  zoneForPath,
} from './bay-world'

export const FLIGHT_DESKTOP_MIN_MS = 800
export const FLIGHT_DESKTOP_MAX_MS = 1100
export const FLIGHT_DISTANCE_MS_PER_METER = 0.2
export const FLIGHT_MOBILE_BREAKPOINT_PX = 700
export const FLIGHT_MOBILE_DURATION_MS = 750
export const FLIGHT_POPSTATE_DURATION_MS = 450
export const FLIGHT_MAX_HOLD_MS = 2500

export const FLIGHT_TAKEOFF_END = 0.25
export const FLIGHT_NAVIGATE_PROGRESS = 0.5
export const FLIGHT_ARRIVAL_START = 0.7
export const FLIGHT_MAX_ROLL_DEG = 5

export const FLIGHT_MAX_DPR_DESKTOP = 1.5
export const FLIGHT_MAX_DPR_MOBILE = 1

export type FlightPhase = 'takeoff' | 'flight' | 'arrival'
export type FlightMode = 'flight' | 'popstate'

const EXCLUDED_SYSTEM_PREFIXES = ['/admin/', '/api/', '/preview/'] as const
const TRANSACTIONAL_ROUTE_PREFIXES = ['/login/', '/register/', '/account/', '/dang-ky/'] as const

function clampValue(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min
  }
  if (value < min) {
    return min
  }
  if (value > max) {
    return max
  }
  return value === 0 ? 0 : value
}

export function normalizeHeadingDeg(deg: number): number {
  if (!Number.isFinite(deg)) {
    return 0
  }
  const normalized = ((deg % 360) + 360) % 360
  return normalized === 0 ? 0 : normalized
}

export function easeInCubic(t: number): number {
  const x = clampValue(t, 0, 1)
  return x * x * x
}

export function easeOutCubic(t: number): number {
  const x = clampValue(t, 0, 1)
  return 1 - Math.pow(1 - x, 3)
}

export function easeInOutCubic(t: number): number {
  const x = clampValue(t, 0, 1)
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2
}

/**
 * Computes the straight-line flight distance in meters between two 400×300 map points
 * by dividing Euclidean viewBox separation by `K = 130 / 1500`.
 */
export function computeMapFlightDistanceMeters(from: BayWorldPoint, to: BayWorldPoint): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) {
    return 0
  }
  const distViewBox = Math.hypot(dx, dy)
  if (distViewBox <= 0) {
    return 0
  }
  return distViewBox / BAY_WORLD_MAP_SCALE
}

/**
 * Computes flight duration in milliseconds:
 * - `popstate` (Back/Forward): fixed 450ms compact overlay
 * - Mobile (`viewportWidth < 700`): fixed 750ms
 * - Desktop (`viewportWidth >= 700`): `clamp(800 + distanceM * 0.2, 800, 1100)`
 */
export function computeFlightDuration(
  distanceM: number,
  viewportWidth: number,
  mode: FlightMode = 'flight',
): number {
  if (mode === 'popstate') {
    return FLIGHT_POPSTATE_DURATION_MS
  }
  if (!Number.isFinite(viewportWidth) || viewportWidth < FLIGHT_MOBILE_BREAKPOINT_PX) {
    return FLIGHT_MOBILE_DURATION_MS
  }
  const safeDistance = Number.isFinite(distanceM) && distanceM > 0 ? distanceM : 0
  return Math.round(
    clampValue(
      FLIGHT_DESKTOP_MIN_MS + safeDistance * FLIGHT_DISTANCE_MS_PER_METER,
      FLIGHT_DESKTOP_MIN_MS,
      FLIGHT_DESKTOP_MAX_MS,
    ),
  )
}

/**
 * Computes compass bearing in `[0, 360)` from `from` to `to` in the 400×300 BAY World viewBox
 * where North is `-y` (`0°`) and East is `+x` (`90°`).
 */
export function computeBearingDeg(from: BayWorldPoint, to: BayWorldPoint): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
    return 0
  }
  const rad = Math.atan2(dx, -dy)
  return normalizeHeadingDeg((rad * 180) / Math.PI)
}

/**
 * Computes the shortest signed angular delta in `(-180, 180]` to rotate from `fromDeg` to `toDeg`.
 */
export function shortestHeadingDelta(fromDeg: number, toDeg: number): number {
  if (!Number.isFinite(fromDeg) || !Number.isFinite(toDeg)) {
    return 0
  }
  const diff = ((((toDeg - fromDeg) % 360) + 540) % 360) - 180
  if (diff === -180) {
    return 180
  }
  return diff === 0 ? 0 : diff
}

/**
 * Interpolates compass heading along the shortest angular arc using smooth cubic easing.
 */
export function interpolateHeadingDeg(fromDeg: number, toDeg: number, t: number): number {
  const eased = easeInOutCubic(t)
  const delta = shortestHeadingDelta(fromDeg, toDeg)
  return normalizeHeadingDeg(fromDeg + delta * eased)
}

/**
 * Maps normalized progress `t ∈ [0, 1]` to the active flight phase:
 * - `[0, 0.25)` -> `'takeoff'`
 * - `[0.25, 0.70)` -> `'flight'`
 * - `[0.70, 1]` -> `'arrival'`
 */
export function getFlightPhase(t: number): FlightPhase {
  const safeT = clampValue(t, 0, 1)
  if (safeT < FLIGHT_TAKEOFF_END) {
    return 'takeoff'
  }
  if (safeT < FLIGHT_ARRIVAL_START) {
    return 'flight'
  }
  return 'arrival'
}

/**
 * Computes smooth bank roll angle in degrees strictly clamped to `[-5, 5]`:
 * - Banks gently into the turn direction during TAKEOFF (0–25%)
 * - Holds a steady eased bank during FLIGHT (25–70%)
 * - Levels smoothly back to 0° during ARRIVAL (70–100%)
 * Zero jitter, zero screen shake.
 */
export function computeFlightRollDeg(t: number, headingDeltaDeg: number): number {
  const safeT = clampValue(t, 0, 1)
  if (!Number.isFinite(headingDeltaDeg) || headingDeltaDeg === 0 || safeT <= 0 || safeT >= 1) {
    return 0
  }

  const turnFactor = clampValue(headingDeltaDeg / 45, -1, 1)
  let envelope: number
  if (safeT < FLIGHT_TAKEOFF_END) {
    envelope = Math.sin((safeT / FLIGHT_TAKEOFF_END) * Math.PI * 0.5)
  } else if (safeT < FLIGHT_ARRIVAL_START) {
    const cruiseT = (safeT - FLIGHT_TAKEOFF_END) / (FLIGHT_ARRIVAL_START - FLIGHT_TAKEOFF_END)
    envelope = 1 - 0.45 * easeInOutCubic(cruiseT)
  } else {
    const arrivalT = (safeT - FLIGHT_ARRIVAL_START) / (1 - FLIGHT_ARRIVAL_START)
    envelope = 0.55 * (1 - easeOutCubic(arrivalT))
  }

  const roll = clampValue(
    turnFactor * FLIGHT_MAX_ROLL_DEG * envelope,
    -FLIGHT_MAX_ROLL_DEG,
    FLIGHT_MAX_ROLL_DEG,
  )
  return roll === 0 ? 0 : roll
}

/**
 * Computes overlay opacity for normal flights (fade in 0–25%, solid 25–70%, fade out 70–100%)
 * and compact popstate flights (immediate cover, smooth fade out 35–100%).
 */
export function computeFlightOverlayOpacity(t: number, mode: FlightMode = 'flight'): number {
  const safeT = clampValue(t, 0, 1)
  if (mode === 'popstate') {
    if (safeT <= 0.35) {
      return 1
    }
    return clampValue(1 - easeOutCubic((safeT - 0.35) / 0.65), 0, 1)
  }

  if (safeT < FLIGHT_TAKEOFF_END) {
    return clampValue(easeOutCubic(safeT / FLIGHT_TAKEOFF_END), 0, 1)
  }
  if (safeT <= FLIGHT_ARRIVAL_START) {
    return 1
  }
  return clampValue(
    1 - easeInOutCubic((safeT - FLIGHT_ARRIVAL_START) / (1 - FLIGHT_ARRIVAL_START)),
    0,
    1,
  )
}

/**
 * Interpolates telemetry distance D (meters) smoothly from origin zone to destination zone.
 */
export function interpolateFlightDistanceM(
  fromDistanceM: number,
  toDistanceM: number,
  t: number,
): number {
  const start = Number.isFinite(fromDistanceM) ? fromDistanceM : 0
  const end = Number.isFinite(toDistanceM) ? toDistanceM : 0
  const eased = easeInOutCubic(t)
  return Math.max(0, Math.round(start + (end - start) * eased))
}

/**
 * Interpolates current drone position on the 400×300 BAY World map for the live minimap arrow.
 */
export function interpolateFlightPoint(
  from: BayWorldPoint,
  to: BayWorldPoint,
  t: number,
): BayWorldPoint {
  const eased = easeInOutCubic(t)
  return {
    x: Math.round((from.x + (to.x - from.x) * eased) * 10) / 10,
    y: Math.round((from.y + (to.y - from.y) * eased) * 10) / 10,
  }
}

/**
 * Caps canvas devicePixelRatio at 1.5 on desktop (>= 700px) and 1 on mobile (< 700px).
 */
export function computeFlightDpr(viewportWidth: number, devicePixelRatio: number): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1
  if (!Number.isFinite(viewportWidth) || viewportWidth < FLIGHT_MOBILE_BREAKPOINT_PX) {
    return FLIGHT_MAX_DPR_MOBILE
  }
  return Math.min(safeDpr, FLIGHT_MAX_DPR_DESKTOP)
}

export interface FlightFrameSample {
  t: number
  phase: FlightPhase
  opacity: number
  bearingDeg: number
  headingDeg: number
  cardinal: CardinalDirection
  headingDeltaDeg: number
  rollDeg: number
  distanceM: number
  point: BayWorldPoint
  forwardSpeedMultiplier: number
}

export function sampleFlightFrame(params: {
  fromZone: BayWorldZone
  toZone: BayWorldZone
  t: number
  mode?: FlightMode
}): FlightFrameSample {
  const mode = params.mode ?? 'flight'
  const safeT = clampValue(params.t, 0, 1)
  const bearingDeg = computeBearingDeg(params.fromZone.point, params.toZone.point)
  const startHeading = normalizeHeadingDeg(params.fromZone.headingDeg)
  const headingDeltaDeg = shortestHeadingDelta(startHeading, bearingDeg)
  const headingDeg = interpolateHeadingDeg(startHeading, bearingDeg, safeT)
  const phase = getFlightPhase(safeT)
  const rollDeg = computeFlightRollDeg(safeT, headingDeltaDeg)
  const opacity = computeFlightOverlayOpacity(safeT, mode)
  const distanceM = interpolateFlightDistanceM(
    params.fromZone.distanceM,
    params.toZone.distanceM,
    safeT,
  )
  const point = interpolateFlightPoint(params.fromZone.point, params.toZone.point, safeT)

  // Smooth cruise velocity profile: gentle ramp on takeoff, steady glide on flight, deceleration on arrival
  let forwardSpeedMultiplier = 1
  if (phase === 'takeoff') {
    forwardSpeedMultiplier = 0.55 + 0.45 * easeOutCubic(safeT / FLIGHT_TAKEOFF_END)
  } else if (phase === 'arrival') {
    const arrT = (safeT - FLIGHT_ARRIVAL_START) / (1 - FLIGHT_ARRIVAL_START)
    forwardSpeedMultiplier = 1 - 0.65 * easeOutCubic(arrT)
  }

  return {
    t: safeT,
    phase,
    opacity,
    bearingDeg,
    headingDeg,
    cardinal: cardinal(headingDeg),
    headingDeltaDeg,
    rollDeg,
    distanceM,
    point,
    forwardSpeedMultiplier,
  }
}

/**
 * Returns true when `pathname` is a transactional or course-detail route that MUST NEVER
 * trigger a full-screen BAY World flight overlay as a destination.
 */
export function isTransactionalFlightDestination(pathname: string | null | undefined): boolean {
  const normalized = normalizeBayWorldPath(pathname)
  if (!normalized) {
    return false
  }
  for (const prefix of TRANSACTIONAL_ROUTE_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix)) {
      return true
    }
  }
  // Course detail pages (/courses/<slug>/) are transactional / inside TRAINING ZONE
  if (normalized.startsWith('/courses/') && normalized !== '/courses/') {
    return true
  }
  return false
}

/**
 * Single source of truth for BAY World light ("clean") transactional mode (NAV-05):
 * reuses `isTransactionalFlightDestination` directly and applies ONLY when `enabled === true`.
 */
export function isCleanModeRoute(pathname: string | null | undefined, enabled: boolean): boolean {
  if (!enabled) {
    return false
  }
  return isTransactionalFlightDestination(pathname)
}

export type FlightSkipReason =
  | 'disabled'
  | 'reduced-motion'
  | 'non-primary-button'
  | 'modifier-key'
  | 'download'
  | 'external-target'
  | 'non-navigable-href'
  | 'external-origin'
  | 'excluded-route'
  | 'same-page-hash'
  | 'transactional-destination'
  | 'no-origin-zone'
  | 'no-destination-zone'
  | 'same-zone'

export interface FlightDecisionInput {
  enabled: boolean
  zones: readonly BayWorldZone[]
  href: string | null | undefined
  currentOrigin: string
  currentPathname: string
  currentSearch?: string
  prefersReducedMotion: boolean
  button?: number
  ctrlKey?: boolean
  metaKey?: boolean
  shiftKey?: boolean
  altKey?: boolean
  target?: string | null
  hasDownload?: boolean
}

export type FlightDecisionResult =
  | {
      shouldFly: true
      destination: string
      destinationPathname: string
      fromZone: BayWorldZone
      toZone: BayWorldZone
    }
  | {
      shouldFly: false
      reason: FlightSkipReason
    }

/**
 * Pure decision gate determining whether an internal navigation click should trigger
 * the full-screen BAY World cross-zone flight overlay.
 */
export function evaluateZoneFlight(input: FlightDecisionInput): FlightDecisionResult {
  if (!input.enabled) {
    return { shouldFly: false, reason: 'disabled' }
  }
  if (input.prefersReducedMotion) {
    return { shouldFly: false, reason: 'reduced-motion' }
  }
  if (input.button !== undefined && input.button !== 0) {
    return { shouldFly: false, reason: 'non-primary-button' }
  }
  if (input.ctrlKey || input.metaKey || input.shiftKey || input.altKey) {
    return { shouldFly: false, reason: 'modifier-key' }
  }
  if (input.hasDownload) {
    return { shouldFly: false, reason: 'download' }
  }
  const normalizedTarget = (input.target ?? '').trim().toLowerCase()
  if (normalizedTarget && normalizedTarget !== '_self') {
    return { shouldFly: false, reason: 'external-target' }
  }

  const rawHref = (input.href ?? '').trim()
  if (!rawHref || rawHref.startsWith('#')) {
    return { shouldFly: false, reason: 'non-navigable-href' }
  }
  if (/^(mailto:|tel:|javascript:|blob:|data:)/i.test(rawHref)) {
    return { shouldFly: false, reason: 'non-navigable-href' }
  }

  let parsed: URL
  try {
    parsed = new URL(rawHref, input.currentOrigin)
  } catch {
    return { shouldFly: false, reason: 'non-navigable-href' }
  }

  if (parsed.origin !== input.currentOrigin) {
    return { shouldFly: false, reason: 'external-origin' }
  }

  const destPath = normalizeBayWorldPath(parsed.pathname)
  const currPath = normalizeBayWorldPath(input.currentPathname)
  if (!destPath || !currPath) {
    return { shouldFly: false, reason: 'non-navigable-href' }
  }

  for (const prefix of EXCLUDED_SYSTEM_PREFIXES) {
    if (destPath === prefix || destPath.startsWith(prefix)) {
      return { shouldFly: false, reason: 'excluded-route' }
    }
  }

  // Same-page hash navigation or identical URL -> never fly
  if (destPath === currPath && parsed.search === (input.currentSearch ?? '')) {
    return { shouldFly: false, reason: 'same-page-hash' }
  }

  if (isTransactionalFlightDestination(destPath)) {
    return { shouldFly: false, reason: 'transactional-destination' }
  }

  const fromZone = zoneForPath(currPath, input.zones)
  if (!fromZone) {
    return { shouldFly: false, reason: 'no-origin-zone' }
  }

  const toZone = zoneForPath(destPath, input.zones)
  if (!toZone) {
    return { shouldFly: false, reason: 'no-destination-zone' }
  }

  if (fromZone.zoneCode === toZone.zoneCode) {
    return { shouldFly: false, reason: 'same-zone' }
  }

  return {
    shouldFly: true,
    destination: `${parsed.pathname}${parsed.search}${parsed.hash}`,
    destinationPathname: destPath,
    fromZone,
    toZone,
  }
}

export interface PopstateFlightDecisionInput {
  enabled: boolean
  zones: readonly BayWorldZone[]
  fromPathname: string | null | undefined
  toPathname: string | null | undefined
  prefersReducedMotion: boolean
}

export type PopstateFlightDecisionResult =
  | {
      shouldFly: true
      destinationPathname: string
      fromZone: BayWorldZone
      toZone: BayWorldZone
    }
  | {
      shouldFly: false
      reason: FlightSkipReason
    }

/**
 * Pure decision gate for browser Back/Forward (`popstate`) compact 450ms flight overlays.
 */
export function evaluatePopstateZoneFlight(
  input: PopstateFlightDecisionInput,
): PopstateFlightDecisionResult {
  if (!input.enabled) {
    return { shouldFly: false, reason: 'disabled' }
  }
  if (input.prefersReducedMotion) {
    return { shouldFly: false, reason: 'reduced-motion' }
  }

  const fromPath = normalizeBayWorldPath(input.fromPathname)
  const toPath = normalizeBayWorldPath(input.toPathname)
  if (!fromPath || !toPath || fromPath === toPath) {
    return { shouldFly: false, reason: 'same-page-hash' }
  }

  if (isTransactionalFlightDestination(toPath)) {
    return { shouldFly: false, reason: 'transactional-destination' }
  }

  const fromZone = zoneForPath(fromPath, input.zones)
  if (!fromZone) {
    return { shouldFly: false, reason: 'no-origin-zone' }
  }

  const toZone = zoneForPath(toPath, input.zones)
  if (!toZone) {
    return { shouldFly: false, reason: 'no-destination-zone' }
  }

  if (fromZone.zoneCode === toZone.zoneCode) {
    return { shouldFly: false, reason: 'same-zone' }
  }

  return {
    shouldFly: true,
    destinationPathname: toPath,
    fromZone,
    toZone,
  }
}

export interface FlightLiveFrame {
  active: boolean
  progress: number
  phase: FlightPhase
  distanceM: number
  headingDeg: number
  bearingDeg: number
  point: BayWorldPoint
  fromPoint: BayWorldPoint
  toPoint: BayWorldPoint
  toZoneCode: string
}

type FlightLiveFrameListener = (frame: FlightLiveFrame) => void

const liveFrameListeners = new Set<FlightLiveFrameListener>()
let latestLiveFrame: FlightLiveFrame | null = null

export function getLatestFlightLiveFrame(): FlightLiveFrame | null {
  return latestLiveFrame
}

export function subscribeFlightLiveFrame(listener: FlightLiveFrameListener): () => void {
  liveFrameListeners.add(listener)
  return () => {
    liveFrameListeners.delete(listener)
  }
}

export function publishFlightLiveFrame(frame: FlightLiveFrame): void {
  latestLiveFrame = frame.active ? frame : null
  for (const listener of liveFrameListeners) {
    listener(frame)
  }
}
