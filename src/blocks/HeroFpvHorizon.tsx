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
  /** Optional hint retained for backwards compatibility with HeroBlock callers. */
  hasBackdropMedia?: boolean
}

const STATIC_GRID_RAYS_X = [
  -1724, -1572, -1419, -1266, -1113, -960, -808, -655, -502, -349, -197, -44, 109, 262, 414, 567,
  720, 873, 1026, 1178, 1331, 1484, 1637, 1789, 1942, 2095, 2248, 2400, 2553, 2706, 2859, 3012,
  3164,
] as const

const STATIC_GRID_ROWS: ReadonlyArray<{ y: number; opacity: number; rhythm?: boolean }> = [
  { y: 413, opacity: 0.5 },
  { y: 419, opacity: 0.82, rhythm: true },
  { y: 426, opacity: 0.47 },
  { y: 435, opacity: 0.44 },
  { y: 446, opacity: 0.41 },
  { y: 459, opacity: 0.68, rhythm: true },
  { y: 476, opacity: 0.36 },
  { y: 497, opacity: 0.32 },
  { y: 524, opacity: 0.28 },
  { y: 560, opacity: 0.44, rhythm: true },
  { y: 610, opacity: 0.2 },
  { y: 682, opacity: 0.15 },
  { y: 794, opacity: 0.1 },
]

/**
 * UI-09 "FPV Horizon" interactive hero background wrapper:
 * - Renders an instant SSR static CSS burnt-orange sky + 3 brown-black SVG mountain layers +
 *   dense perspective grid anchored at 44% horizon height with identical brightness & geometry
 *   to Canvas 2D frame 0 (zero CLS, zero brightness jump, zero LCP regression).
 * - Defers loading the interactive Canvas 2D engine via `next/dynamic({ ssr: false })`
 *   until after page load + `requestIdleCallback` (with `setTimeout` fallback).
 * - Strictly decorative (`aria-hidden="true"`, `pointer-events-none`) underneath poster/video,
 *   bottom-left readability scrim, `HeroFpvHud`, and hero copy.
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
      className="pointer-events-none absolute inset-0 z-[1] select-none overflow-hidden"
    >
      {/* Static SSR burnt-orange sky + 3 brown-black mountain layers + dense 1px perspective grid */}
      <div data-testid="hero-fpv-horizon-static" className="bay-horizon-sky absolute inset-0">
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
        >
          <defs>
            <linearGradient
              id="bay-horizon-grid-fade"
              x1="0"
              y1="396"
              x2="0"
              y2="900"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.62" />
              <stop offset="32%" stopColor="var(--accent)" stopOpacity="0.42" />
              <stop offset="68%" stopColor="var(--accent)" stopOpacity="0.2" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.08" />
            </linearGradient>
            <linearGradient
              id="bay-horizon-ground-fade"
              x1="0"
              y1="396"
              x2="0"
              y2="900"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.16" />
              <stop offset="22%" stopColor="var(--bg)" stopOpacity="0.96" />
              <stop offset="58%" stopColor="var(--bg)" stopOpacity="1" />
              <stop offset="100%" stopColor="var(--bg)" stopOpacity="1" />
            </linearGradient>
          </defs>

          {/* 3 brown-black mountain silhouettes hugging the 44% horizon (y=396); far lighter -> near darker */}
          <path
            d="M0 900 L-4 277 L62 273 L128 284 L193 294 L259 301 L325 312 L391 332 L457 349 L523 353 L588 349 L654 353 L720 371 L786 387 L852 387 L917 387 L983 386 L1049 382 L1115 366 L1181 336 L1247 305 L1312 290 L1378 292 L1444 295 L1480 900 Z"
            className="bay-horizon-mountain-far"
          />
          <path
            d="M0 900 L-4 341 L62 347 L128 350 L193 358 L259 362 L325 360 L391 364 L457 383 L523 395 L588 395 L654 395 L720 389 L786 375 L852 352 L917 336 L983 339 L1049 348 L1115 348 L1181 346 L1247 350 L1312 352 L1378 347 L1444 347 L1480 900 Z"
            className="bay-horizon-mountain-mid"
          />
          <path
            d="M0 900 L-4 379 L62 382 L128 383 L193 382 L259 390 L325 395 L391 388 L457 378 L523 375 L588 373 L654 374 L720 386 L786 397 L852 395 L917 390 L983 390 L1049 388 L1115 386 L1181 392 L1247 394 L1312 382 L1378 370 L1444 363 L1480 900 Z"
            className="bay-horizon-mountain-near"
          />

          {/* Dark ember ground plane anchored cleanly at horizon y=396 */}
          <rect x="0" y="396" width="1440" height="504" fill="var(--bg)" />
          <rect x="0" y="396" width="1440" height="504" fill="url(#bay-horizon-ground-fade)" />

          {/* Luminous horizon line */}
          <line x1="0" y1="396" x2="1440" y2="396" className="bay-horizon-static-line" />

          {/* Dense converging 1px rays brighter near horizon, fading toward bottom */}
          <g stroke="url(#bay-horizon-grid-fade)" strokeWidth="1">
            {STATIC_GRID_RAYS_X.map((x2) => (
              <line key={x2} x1="720" y1="396" x2={x2} y2="900" />
            ))}
          </g>

          {/* Transverse depth rows with brighter rhythm pulse lines */}
          <g strokeWidth="1">
            {STATIC_GRID_ROWS.map((row) => (
              <line
                key={row.y}
                x1="0"
                y1={row.y}
                x2="1440"
                y2={row.y}
                strokeOpacity={row.opacity}
                className={
                  row.rhythm ? 'bay-horizon-static-grid-rhythm' : 'bay-horizon-static-grid'
                }
              />
            ))}
          </g>
        </svg>
      </div>

      {/* Deferred Canvas 2D interactive horizon loaded lazily after idle */}
      {shouldMountCanvas ? <LazyHeroFpvHorizonCanvas hasBackdropMedia={hasBackdropMedia} /> : null}
    </div>
  )
}
