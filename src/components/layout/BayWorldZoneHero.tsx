'use client'

import React, { useEffect, useRef } from 'react'

import { formatZoneHeroLabel, zoneForZoneHero } from '@/lib/bay-world'
import { computeFlightDpr, isCleanModeRoute } from '@/lib/bay-world-flight'

import { useBayWorld } from './BayWorldContext'

export interface BayWorldZoneHeroProps {
  /** Original `<section>` classes used when BAY World is disabled or route is not an exact zone root. */
  fallbackClassName: string
  /** Optional `data-testid` preserved on the root `<section>` (e.g. `listing-hero`, `detail-hero`). */
  testId?: string
  /** Original `data-theme` when zone hero is inactive. */
  fallbackTheme?: 'dark' | 'light'
  /** Original `data-surface-tone` when zone hero is inactive. */
  fallbackSurfaceTone?: 'dark' | 'light'
  children: React.ReactNode
}

/**
 * NAV-04: Telemetry zone label placed directly above the page eyebrow inside a `BayWorldZoneHero`,
 * e.g. `"TRAINING ZONE · D 450m · 315° NW"`.
 * Renders nothing when BAY World is disabled or the current route is not an exact zone root.
 */
export function BayWorldZoneLabel() {
  const { enabled, zones, currentPathname } = useBayWorld()
  const zone = zoneForZoneHero(currentPathname, zones, enabled)

  if (!zone) {
    return null
  }

  return (
    <p
      data-testid="bay-world-zone-label"
      data-zone-code={zone.zoneCode}
      className="bay-zone-hero-label"
    >
      {formatZoneHeroLabel(zone)}
    </p>
  )
}

/**
 * NAV-04: Zone Hero wrapper around existing page header sections (`/courses/`, `/projects/`,
 * `/community/`, `/blog/`, `/about/`, `/contact/`, or any custom zone configured in CMS Navigation).
 * - Active ONLY when `bayWorld.enabled === true` AND current pathname matches a zone's exact `href`
 *   (listing/category routes, NEVER detail pages like `/courses/<slug>/`).
 * - Lazily loads the shared `fpv-horizon` canvas renderer after first paint and draws ONE static
 *   frame (DPR <= 1.5 desktop / 1 mobile), redrawing only on resize with zero animation loop.
 * - Falls back seamlessly to CSS gradient if canvas is unavailable or errors.
 * - Applies landing reveal (typing clip-path 0.55s + 14px slide-up 0.45s) ONLY when opened via
 *   a NAV-03 flight (`landingState` from `BayWorldContext`), never on direct URL/F5 (zero LCP delay).
 * - Fixed CSS min-height (440px desktop / 340px mobile) baked into SSR HTML for zero CLS.
 */
export function BayWorldZoneHero({
  fallbackClassName,
  testId,
  fallbackTheme,
  fallbackSurfaceTone,
  children,
}: BayWorldZoneHeroProps) {
  const { enabled, zones, currentPathname, landingState } = useBayWorld()
  const zone = zoneForZoneHero(currentPathname, zones, enabled)
  const isCleanMode = !zone && isCleanModeRoute(currentPathname, enabled)

  const sectionRef = useRef<HTMLElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const isLanding = Boolean(
    zone &&
    landingState &&
    landingState.pathname === currentPathname &&
    landingState.zoneCode === zone.zoneCode,
  )

  useEffect(() => {
    if (!zone || typeof window === 'undefined') {
      return
    }
    const section = sectionRef.current
    const canvas = canvasRef.current
    if (!section || !canvas) {
      return
    }

    let ctx: CanvasRenderingContext2D | null = null
    try {
      ctx = canvas.getContext('2d')
    } catch {
      ctx = null
    }
    if (!ctx) {
      canvas.style.display = 'none'
      return
    }

    const activeCtx = ctx
    let cancelled = false
    let rafId: number | null = null
    let resizeObserver: ResizeObserver | null = null

    void import('@/lib/bay-world-horizon-renderer')
      .then((renderer) => {
        if (cancelled) {
          return
        }

        const palette = renderer.buildBayWorldHorizonPalette(section)

        const drawStaticFrame = (): void => {
          if (cancelled) {
            return
          }
          try {
            const box = section.getBoundingClientRect()
            const width = Math.max(
              1,
              Math.round(box.width || section.clientWidth || window.innerWidth),
            )
            const height = Math.max(1, Math.round(box.height || section.clientHeight || 440))
            const dpr = computeFlightDpr(width, window.devicePixelRatio || 1)
            const targetW = Math.round(width * dpr)
            const targetH = Math.round(height * dpr)

            if (canvas.width !== targetW || canvas.height !== targetH) {
              canvas.width = targetW
              canvas.height = targetH
            }

            renderer.drawBayWorldHorizonFrame(activeCtx, palette, {
              width,
              height,
              dpr,
              headingDeg: zone.headingDeg,
              yawDeg: 0,
              pitchDeg: 0,
              rollDeg: 0,
              forwardOffset: 0,
              sceneVariant: 'zone-hero',
            })
          } catch {
            canvas.style.display = 'none'
          }
        }

        // Defer canvas draw to after first paint so SSR text & LCP paint immediately
        rafId = window.requestAnimationFrame(() => {
          rafId = null
          drawStaticFrame()
        })

        if (typeof ResizeObserver === 'function') {
          resizeObserver = new ResizeObserver(() => {
            if (rafId !== null) {
              window.cancelAnimationFrame(rafId)
            }
            rafId = window.requestAnimationFrame(() => {
              rafId = null
              drawStaticFrame()
            })
          })
          resizeObserver.observe(section)
        }
      })
      .catch(() => {
        if (!cancelled) {
          canvas.style.display = 'none'
        }
      })

    return () => {
      cancelled = true
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
        rafId = null
      }
      resizeObserver?.disconnect()
    }
  }, [zone])

  if (!zone) {
    if (isCleanMode) {
      return (
        <section
          data-testid={testId}
          data-bay-clean="true"
          data-theme="light"
          data-surface-tone="light"
          className="bay-clean-hero border-b border-border pb-10 text-text sm:pb-14"
        >
          {children}
        </section>
      )
    }

    return (
      <section
        data-testid={testId}
        data-theme={fallbackTheme}
        data-surface-tone={fallbackSurfaceTone}
        className={fallbackClassName}
      >
        {children}
      </section>
    )
  }

  return (
    <section
      ref={sectionRef}
      data-testid={testId}
      data-bay-zone-hero="true"
      data-zone-code={zone.zoneCode}
      data-landing={isLanding ? 'true' : undefined}
      data-theme="dark"
      data-surface-tone="dark"
      className={
        isLanding
          ? 'bay-zone-hero bay-zone-hero--landing border-b border-border text-text'
          : 'bay-zone-hero border-b border-border text-text'
      }
    >
      <div className="bay-zone-hero-bg" aria-hidden="true" />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        tabIndex={-1}
        data-testid="bay-world-zone-hero-canvas"
        className="bay-zone-hero-canvas"
      />
      <div className="bay-zone-hero-scrim" aria-hidden="true" />
      <div className="bay-zone-hero-content">{children}</div>
    </section>
  )
}
