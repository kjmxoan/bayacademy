export interface HudTelemetry {
  altitudeMeters: number
  headingDeg: number
  altitudeText: string
  headingText: string
}

export const FPV_BASE_ALTITUDE_M = 12
export const FPV_BASE_HEADING_DEG = 45

type TelemetrySubscriber = (telemetry: HudTelemetry) => void

const telemetrySubscribers = new Set<TelemetrySubscriber>()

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
