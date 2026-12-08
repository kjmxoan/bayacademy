'use client'

import React, { useRef } from 'react'

export interface HorizontalCarouselProps {
  ariaLabel: string
  children: React.ReactNode
}

/**
 * Swipeable horizontal scroll-snap carousel with accessible prev/next controls
 * and strictly contained horizontal scroll (zero page overflow on 375px mobile).
 */
export function HorizontalCarousel({ ariaLabel, children }: HorizontalCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)

  const scrollByStep = (direction: -1 | 1): void => {
    const el = trackRef.current
    if (!el) {
      return
    }
    const step = Math.max(280, Math.round(el.clientWidth * 0.8))
    el.scrollBy({ left: direction * step, behavior: 'smooth' })
  }

  return (
    <div className="relative">
      <div className="mb-4 hidden justify-end gap-2 sm:flex">
        <button
          type="button"
          onClick={() => scrollByStep(-1)}
          aria-label="Cuộn sang trái"
          className="inline-flex h-9 w-9 items-center justify-center rounded-btn border border-border bg-bg text-text transition-colors hover:bg-surface"
        >
          <span aria-hidden="true">←</span>
        </button>
        <button
          type="button"
          onClick={() => scrollByStep(1)}
          aria-label="Cuộn sang phải"
          className="inline-flex h-9 w-9 items-center justify-center rounded-btn border border-border bg-bg text-text transition-colors hover:bg-surface"
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>

      <div
        ref={trackRef}
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        className="flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
      >
        {children}
      </div>
    </div>
  )
}
