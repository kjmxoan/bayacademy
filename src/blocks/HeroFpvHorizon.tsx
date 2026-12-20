'use client'

import dynamic from 'next/dynamic'
import React, { useEffect, useState } from 'react'

const LazyHeroFpvHorizonCanvas = dynamic(() => import('./HeroFpvHorizonCanvas'), {
  ssr: false,
  loading: () => null,
})

interface IdleCallbackWindowLike {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number
  cancelIdleCallback?: (id: number) => void
}

export interface HeroFpvHorizonProps {
  /** Whether a CMS poster image or background video sits beneath the horizon layer. */
  hasBackdropMedia?: boolean
}

/**
 * UI-09 "FPV Horizon" interactive hero background wrapper:
 * - Renders an instant SSR static CSS gradient + undulating SVG mountain silhouette +
 *   subtle perspective grid with identical layout geometry (zero CLS, zero LCP regression).
 * - Defers loading the interactive Canvas 2D engine via `next/dynamic({ ssr: false })`
 *   until after page load + `requestIdleCallback` (with `setTimeout` fallback).
 * - Strictly decorative (`aria-hidden="true"`, `pointer-events-none`) below `HeroFpvHud`
 *   and hero copy, paired with a left-side dark readability scrim for WCAG AA text contrast.
 */
export function HeroFpvHorizon({ hasBackdropMedia = false }: HeroFpvHorizonProps) {
  const [shouldMountCanvas, setShouldMountCanvas] = useState(false)

  useEffect(() => {
    let cancelled = false
    let idleId: number | null = null
    let timeoutId: ReturnType<typeof setTimeout> | null = null
    const win = window as unknown as IdleCallbackWindowLike

    const activate = (): void => {
      if (!cancelled) {
        setShouldMountCanvas(true)
      }
    }

    const scheduleIdle = (): void => {
      if (cancelled) {
        return
      }
      if (typeof win.requestIdleCallback === 'function') {
        idleId = win.requestIdleCallback(activate, { timeout: 1500 })
      } else {
        timeoutId = setTimeout(activate, 200)
      }
    }

    if (document.readyState === 'complete') {
      scheduleIdle()
    } else {
      window.addEventListener('load', scheduleIdle, { once: true })
    }

    return () => {
      cancelled = true
      window.removeEventListener('load', scheduleIdle)
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId)
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId)
      }
    }
  }, [])

  return (
    <div
      aria-hidden="true"
      data-testid="hero-fpv-horizon"
      className="pointer-events-none absolute inset-0 z-[2] select-none overflow-hidden"
    >
      {/* Static SSR sky gradient + 3-layer SVG mountain silhouettes + subtle perspective grid (zero CLS) */}
      <div
        data-testid="hero-fpv-horizon-static"
        className={`absolute inset-0 ${
          hasBackdropMedia ? 'bay-horizon-sky-overlay' : 'bay-horizon-sky'
        }`}
      >
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          {/* Far, mid, and near dark mountain silhouettes hugging the horizon (~57% height) */}
          <path
            d="M0 515 Q160 440 310 478 T640 462 T960 486 T1240 448 L1440 472 V900 H0 Z"
            className="bay-horizon-mountain-far"
          />
          <path
            d="M0 538 Q190 486 380 514 T780 492 T1140 518 T1440 496 V900 H0 Z"
            className="bay-horizon-mountain-mid"
          />
          <path
            d="M0 558 Q220 526 440 546 T920 532 T1280 548 L1440 538 V900 H0 Z"
            className="bay-horizon-mountain-near"
          />
          {/* Subtle static horizon + perspective grid lines matching Canvas 2D geometry */}
          <line x1="0" y1="513" x2="1440" y2="513" className="bay-horizon-static-line" />
          <g className="bay-horizon-static-grid">
            <line x1="720" y1="513" x2="720" y2="900" />
            <line x1="720" y1="513" x2="460" y2="900" />
            <line x1="720" y1="513" x2="980" y2="900" />
            <line x1="720" y1="513" x2="160" y2="900" />
            <line x1="720" y1="513" x2="1280" y2="900" />
            <line x1="720" y1="513" x2="-180" y2="900" />
            <line x1="720" y1="513" x2="1620" y2="900" />
            <line x1="0" y1="548" x2="1440" y2="548" />
            <line x1="0" y1="598" x2="1440" y2="598" />
            <line x1="0" y1="674" x2="1440" y2="674" />
            <line x1="0" y1="782" x2="1440" y2="782" />
          </g>
        </svg>
      </div>

      {/* Deferred Canvas 2D interactive horizon loaded lazily after idle */}
      {shouldMountCanvas ? <LazyHeroFpvHorizonCanvas hasBackdropMedia={hasBackdropMedia} /> : null}

      {/* Soft dark scrim behind headline & CTA copy guaranteeing WCAG AA text contrast */}
      <div className="bay-horizon-readability-scrim absolute inset-0" />
    </div>
  )
}
