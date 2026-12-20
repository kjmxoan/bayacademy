'use client'

import React, { useEffect, useRef, useState } from 'react'

import {
  FPV_BASE_ALTITUDE_M,
  FPV_BASE_HEADING_DEG,
  subscribeHeroHorizonTelemetry,
} from '@/lib/fpv-horizon-telemetry'

export interface HeroFpvHudProps {
  telemetryLabel?: string | null
}

function formatRecTimer(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

/**
 * Pure HTML/CSS decorative FPV camera HUD overlay for the Homepage Hero (UI-02).
 * - Strictly decorative (`aria-hidden="true"`, `pointer-events-none`, zero `<canvas>`).
 * - JetBrains Mono 13px with subtle dark text shadow for legibility over photo/video.
 * - Top-left: HOMEPOINT + ALT 12m; top-right: GPS 18 + battery icon;
 *   bottom-left: blinking red REC dot + timer; center: orange crosshair reticle.
 * - Bottom corners automatically hide on narrow viewports (< 700px).
 * - Honors `prefers-reduced-motion: reduce`: disables blinking and stops the REC timer.
 */
export function HeroFpvHud({ telemetryLabel }: HeroFpvHudProps) {
  const [reducedMotion, setReducedMotion] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const altRef = useRef<HTMLSpanElement | null>(null)
  const hdgRef = useRef<HTMLSpanElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const syncPreference = (): void => {
      setReducedMotion(mediaQuery.matches)
    }

    syncPreference()
    mediaQuery.addEventListener('change', syncPreference)

    return () => {
      mediaQuery.removeEventListener('change', syncPreference)
    }
  }, [])

  useEffect(() => {
    if (reducedMotion) {
      return
    }

    const intervalId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1)
    }, 1000)

    return () => {
      window.clearInterval(intervalId)
    }
  }, [reducedMotion])

  useEffect(() => {
    if (reducedMotion) {
      if (altRef.current) {
        altRef.current.textContent = `ALT ${FPV_BASE_ALTITUDE_M}m`
      }
      if (hdgRef.current) {
        hdgRef.current.textContent = `HDG ${String(FPV_BASE_HEADING_DEG).padStart(3, '0')}°`
      }
      return
    }

    return subscribeHeroHorizonTelemetry((telemetry) => {
      if (altRef.current && altRef.current.textContent !== telemetry.altitudeText) {
        altRef.current.textContent = telemetry.altitudeText
      }
      if (hdgRef.current && hdgRef.current.textContent !== telemetry.headingText) {
        hdgRef.current.textContent = telemetry.headingText
      }
    })
  }, [reducedMotion])

  return (
    <div
      aria-hidden="true"
      data-testid="hero-fpv-hud"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="bay-fpv-hud pointer-events-none absolute inset-0 z-10 select-none overflow-hidden"
    >
      {/* Top-left corner: HOMEPOINT + ALT 12m */}
      <div
        data-testid="hero-fpv-top-left"
        className="bay-fpv-corner-tl absolute left-4 top-[calc(var(--header-height)+18px)] flex flex-col gap-1.5 pl-3 pt-2 sm:left-8"
      >
        <div className="flex items-center gap-2 font-bold">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />
          <span>HOMEPOINT</span>
        </div>
        <div className="flex items-center gap-2 opacity-90">
          <span ref={altRef} data-testid="hero-fpv-alt" className="tabular-nums">
            ALT {FPV_BASE_ALTITUDE_M}m
          </span>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span ref={hdgRef} data-testid="hero-fpv-hdg" className="tabular-nums">
            HDG {String(FPV_BASE_HEADING_DEG).padStart(3, '0')}°
          </span>
        </div>
      </div>

      {/* Top-right corner: GPS 18 + battery icon */}
      <div
        data-testid="hero-fpv-top-right"
        className="bay-fpv-corner-tr absolute right-4 top-[calc(var(--header-height)+18px)] flex items-center gap-3 pr-3 pt-2 sm:right-8"
      >
        <span className="font-bold">GPS 18</span>
        <span data-testid="hero-fpv-battery" className="inline-flex items-center">
          <svg
            width="28"
            height="14"
            viewBox="0 0 28 14"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            focusable="false"
          >
            <rect
              x="1"
              y="1.5"
              width="22"
              height="11"
              rx="1.5"
              stroke="currentColor"
              strokeWidth="1.5"
            />
            <rect x="24" y="4.5" width="3" height="5" rx="0.75" fill="currentColor" />
            <rect x="3.5" y="4" width="4" height="6" rx="0.5" fill="currentColor" />
            <rect x="9" y="4" width="4" height="6" rx="0.5" fill="currentColor" />
            <rect x="14.5" y="4" width="4" height="6" rx="0.5" fill="currentColor" />
            <rect x="20" y="4" width="1.2" height="6" rx="0.5" fill="var(--accent)" />
          </svg>
        </span>
      </div>

      {/* Center orange crosshair reticle */}
      <div
        data-testid="hero-fpv-crosshair"
        className="bay-fpv-crosshair absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
      >
        <svg
          width="56"
          height="56"
          viewBox="0 0 56 56"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
        >
          <line x1="28" y1="6" x2="28" y2="18" stroke="currentColor" strokeWidth="1.5" />
          <line x1="28" y1="38" x2="28" y2="50" stroke="currentColor" strokeWidth="1.5" />
          <line x1="6" y1="28" x2="18" y2="28" stroke="currentColor" strokeWidth="1.5" />
          <line x1="38" y1="28" x2="50" y2="28" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="28" cy="28" r="2.2" fill="currentColor" />
        </svg>
      </div>

      {/* Bottom-left corner: blinking red REC dot + timer (hidden below 700px) */}
      <div
        data-testid="hero-fpv-bottom-left"
        className="bay-fpv-corner-bl absolute bottom-6 left-4 hidden items-center gap-2.5 pb-2 pl-3 min-[700px]:flex sm:left-8"
      >
        <span data-testid="hero-fpv-rec-dot" className="bay-fpv-rec-dot" />
        <span className="font-bold">REC</span>
        <span data-testid="hero-fpv-timer" className="tabular-nums opacity-90">
          {formatRecTimer(elapsedSeconds)}
        </span>
      </div>

      {/* Bottom-right corner: decorative telemetry frame (offset left of fixed floating buttons, hidden below 700px) */}
      <div
        data-testid="hero-fpv-bottom-right"
        className="bay-fpv-corner-br absolute bottom-6 right-24 hidden items-center gap-2 pb-2 pr-3 opacity-85 min-[700px]:flex sm:right-28"
      >
        <span>{telemetryLabel ? telemetryLabel.toUpperCase() : 'FPV · 60FPS'}</span>
      </div>
    </div>
  )
}
