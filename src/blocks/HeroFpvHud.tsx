'use client'

import React, { useEffect, useRef, useState } from 'react'

import {
  FPV_BASE_ALTITUDE_M,
  FPV_BASE_HEADING_DEG,
  FPV_HORIZON_RATIO,
  subscribeHeroHorizonTelemetry,
  subscribeHeroReticlePose,
} from '@/lib/fpv-horizon-telemetry'

export interface HeroFpvHudProps {
  telemetryLabel?: string | null
}

const RETICLE_COLLISION_BUFFER_PX = 16
const MOBILE_RETICLE_COLLISION_BREAKPOINT_PX = 768

function formatRecTimer(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(safeSeconds / 3600)
  const minutes = Math.floor((safeSeconds % 3600) / 60)
  const seconds = safeSeconds % 60
  return [hours, minutes, seconds].map((value) => String(value).padStart(2, '0')).join(':')
}

/**
 * Pure HTML/CSS decorative FPV camera HUD overlay for the Homepage Hero (UI-02 / UI-09).
 * - Strictly decorative (`aria-hidden="true"`, `pointer-events-none`, zero `<canvas>`).
 * - JetBrains Mono 13px with subtle dark text shadow for legibility over horizon/video.
 * - Top-left: HOMEPOINT + live ALT/HDG refs; top-right: GPS 18 + battery icon;
 *   center-horizon (44%): drone horizon reticle (horizontal wings + small center V chevron)
 *   tracking the live vanishing point via DOM ref transform (auto-hides < 768px if colliding with copy);
 *   bottom corners: blinking red REC dot + timer & showreel label cleanly separated below hero copy.
 * - Bottom corners automatically hide on narrow viewports (< 700px).
 * - Honors `prefers-reduced-motion: reduce`: disables blinking and stops the REC timer.
 */
export function HeroFpvHud({ telemetryLabel }: HeroFpvHudProps) {
  const [reducedMotion, setReducedMotion] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const hudRef = useRef<HTMLDivElement | null>(null)
  const altRef = useRef<HTMLSpanElement | null>(null)
  const hdgRef = useRef<HTMLSpanElement | null>(null)
  const crosshairRef = useRef<HTMLDivElement | null>(null)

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
      if (crosshairRef.current) {
        crosshairRef.current.style.transform = 'translate3d(-50%, -50%, 0)'
      }
      return
    }

    const unsubTelemetry = subscribeHeroHorizonTelemetry((telemetry) => {
      if (altRef.current && altRef.current.textContent !== telemetry.altitudeText) {
        altRef.current.textContent = telemetry.altitudeText
      }
      if (hdgRef.current && hdgRef.current.textContent !== telemetry.headingText) {
        hdgRef.current.textContent = telemetry.headingText
      }
    })

    const unsubReticle = subscribeHeroReticlePose((pose) => {
      const el = crosshairRef.current
      if (!el) {
        return
      }
      const dx = pose.offsetX.toFixed(2)
      const dy = pose.offsetY.toFixed(2)
      const roll = pose.rollDeg.toFixed(2)
      el.style.transform = `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) rotate(${roll}deg)`
    })

    return () => {
      unsubTelemetry()
      unsubReticle()
    }
  }, [reducedMotion])

  // On viewports < 768px, hide center horizon reticle if it touches or encroaches on hero copy
  useEffect(() => {
    const hudEl = hudRef.current
    const reticleEl = crosshairRef.current
    if (!hudEl || !reticleEl || typeof window === 'undefined') {
      return
    }

    const heroSection = hudEl.closest<HTMLElement>('section#hero')
    const heroCopy = heroSection?.querySelector<HTMLElement>('[data-testid="hero-copy"]') ?? null

    const syncMobileReticleCollision = (): void => {
      if (window.innerWidth >= MOBILE_RETICLE_COLLISION_BREAKPOINT_PX || !heroCopy) {
        reticleEl.style.visibility = ''
        reticleEl.removeAttribute('data-reticle-hidden')
        return
      }

      const hudRect = hudEl.getBoundingClientRect()
      const copyRect = heroCopy.getBoundingClientRect()
      const reticleBottom = hudRect.top + hudRect.height * FPV_HORIZON_RATIO + 14
      const collidesWithCopy = reticleBottom + RETICLE_COLLISION_BUFFER_PX >= copyRect.top

      if (collidesWithCopy) {
        reticleEl.style.visibility = 'hidden'
        reticleEl.setAttribute('data-reticle-hidden', 'collision')
      } else {
        reticleEl.style.visibility = ''
        reticleEl.removeAttribute('data-reticle-hidden')
      }
    }

    syncMobileReticleCollision()

    const resizeObserver =
      typeof ResizeObserver === 'function' ? new ResizeObserver(syncMobileReticleCollision) : null
    if (resizeObserver) {
      resizeObserver.observe(hudEl)
      if (heroCopy) {
        resizeObserver.observe(heroCopy)
      }
    }
    window.addEventListener('resize', syncMobileReticleCollision, { passive: true })

    return () => {
      resizeObserver?.disconnect()
      window.removeEventListener('resize', syncMobileReticleCollision)
    }
  }, [])

  return (
    <div
      ref={hudRef}
      aria-hidden="true"
      data-testid="hero-fpv-hud"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="bay-fpv-hud pointer-events-none absolute inset-0 z-10 select-none overflow-hidden"
    >
      {/* Top-left corner: HOMEPOINT + ALT 12m · HDG 045° */}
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

      {/* Center-horizon drone HUD reticle (horizontal wings + small V chevron locked on vanishing point) */}
      <div
        ref={crosshairRef}
        data-testid="hero-fpv-crosshair"
        style={{ top: `${Math.round(FPV_HORIZON_RATIO * 100)}%` }}
        className="bay-fpv-crosshair absolute left-1/2 -translate-x-1/2 -translate-y-1/2 will-change-transform"
      >
        <svg
          width="104"
          height="28"
          viewBox="0 0 104 28"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          focusable="false"
        >
          <line x1="6" y1="14" x2="36" y2="14" stroke="currentColor" strokeWidth="1.5" />
          <line x1="36" y1="14" x2="36" y2="18" stroke="currentColor" strokeWidth="1.5" />
          <polyline
            points="45,11 52,18 59,11"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="square"
            strokeLinejoin="miter"
            fill="none"
          />
          <line x1="68" y1="14" x2="68" y2="18" stroke="currentColor" strokeWidth="1.5" />
          <line x1="68" y1="14" x2="98" y2="14" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      </div>

      {/* Bottom-left corner: blinking red REC dot + timer (hidden below 700px, sits cleanly below copy) */}
      <div
        data-testid="hero-fpv-bottom-left"
        className="bay-fpv-corner-bl absolute bottom-3.5 left-4 hidden items-center gap-2.5 pb-1.5 pl-3 min-[700px]:flex sm:left-8"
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
        className="bay-fpv-corner-br absolute bottom-3.5 right-24 hidden items-center gap-2 pb-1.5 pr-3 opacity-85 min-[700px]:flex sm:right-28"
      >
        <span>{telemetryLabel ? telemetryLabel.toUpperCase() : 'FPV · 60FPS'}</span>
      </div>
    </div>
  )
}
