'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'

export interface HorizontalCarouselProps {
  ariaLabel: string
  children: React.ReactNode
}

const SCROLL_TOLERANCE_PX = 2

/**
 * Swipeable horizontal scroll-snap carousel (UX-09 #3):
 * - Hides native scrollbars (`no-scrollbar`) while preserving touch and keyboard scrolling.
 * - Shows subtle edge fade gradients on left/right whenever more items exist off-screen.
 * - Automatically disables Prev/Next arrows at the start and end of the track.
 */
export function HorizontalCarousel({ ariaLabel, children }: HorizontalCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null)
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const updateScrollState = useCallback((): void => {
    const el = trackRef.current
    if (!el) {
      return
    }
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth)
    setCanScrollLeft(el.scrollLeft > SCROLL_TOLERANCE_PX)
    setCanScrollRight(
      maxScrollLeft > SCROLL_TOLERANCE_PX && el.scrollLeft < maxScrollLeft - SCROLL_TOLERANCE_PX,
    )
  }, [])

  useEffect(() => {
    const el = trackRef.current
    if (!el) {
      return
    }

    updateScrollState()
    const rafId = window.requestAnimationFrame(updateScrollState)

    el.addEventListener('scroll', updateScrollState, { passive: true })
    window.addEventListener('resize', updateScrollState)

    let resizeObserver: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollState)
      resizeObserver.observe(el)
    }

    return () => {
      window.cancelAnimationFrame(rafId)
      el.removeEventListener('scroll', updateScrollState)
      window.removeEventListener('resize', updateScrollState)
      resizeObserver?.disconnect()
    }
  }, [updateScrollState])

  const scrollByStep = (direction: -1 | 1): void => {
    const el = trackRef.current
    if (!el) {
      return
    }
    const prefersReducedMotion =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = Math.max(280, Math.round(el.clientWidth * 0.8))
    el.scrollBy({
      left: direction * step,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    })
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const el = trackRef.current
    if (!el) {
      return
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      scrollByStep(1)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      scrollByStep(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      el.scrollTo({ left: 0, behavior: 'auto' })
    } else if (event.key === 'End') {
      event.preventDefault()
      el.scrollTo({ left: el.scrollWidth, behavior: 'auto' })
    }
  }

  return (
    <div className="relative">
      <div className="mb-4 hidden justify-end gap-2 sm:flex">
        <button
          type="button"
          data-testid="carousel-prev"
          disabled={!canScrollLeft}
          onClick={() => scrollByStep(-1)}
          aria-label="Cuộn sang trái"
          className="inline-flex h-10 w-10 items-center justify-center rounded-btn border border-border bg-card text-text transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border"
        >
          <span aria-hidden="true">←</span>
        </button>
        <button
          type="button"
          data-testid="carousel-next"
          disabled={!canScrollRight}
          onClick={() => scrollByStep(1)}
          aria-label="Cuộn sang phải"
          className="inline-flex h-10 w-10 items-center justify-center rounded-btn border border-border bg-card text-text transition-colors hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-border"
        >
          <span aria-hidden="true">→</span>
        </button>
      </div>

      <div className="relative">
        <div
          ref={trackRef}
          role="region"
          aria-label={ariaLabel}
          tabIndex={0}
          onKeyDown={handleKeyDown}
          data-testid="carousel-track"
          className="no-scrollbar flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
        >
          {children}
        </div>

        <div
          aria-hidden="true"
          data-testid="carousel-fade-left"
          data-visible={canScrollLeft ? 'true' : 'false'}
          className={`bay-carousel-fade-left pointer-events-none absolute inset-y-0 left-0 z-10 w-10 transition-opacity duration-200 sm:w-14 ${
            canScrollLeft ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <div
          aria-hidden="true"
          data-testid="carousel-fade-right"
          data-visible={canScrollRight ? 'true' : 'false'}
          className={`bay-carousel-fade-right pointer-events-none absolute inset-y-0 right-0 z-10 w-10 transition-opacity duration-200 sm:w-14 ${
            canScrollRight ? 'opacity-100' : 'opacity-0'
          }`}
        />
      </div>
    </div>
  )
}
