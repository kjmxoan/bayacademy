'use client'

import React, { useEffect, useMemo, useRef, useState } from 'react'

import { formatAnimatedMetricValue, parseAnimatedMetricValue } from '@/lib/animated-metric'

export interface AnimatedStatValueProps {
  value: string
  className?: string
}

const ANIMATION_DURATION_MS = 650

/**
 * Lightweight count-up metric counter triggered once on scroll via IntersectionObserver.
 * - Renders the exact final `value` during SSR so there is zero flash or SEO loss.
 * - Respects `prefers-reduced-motion: reduce` (skips animation immediately).
 */
export function AnimatedStatValue({ value, className }: AnimatedStatValueProps) {
  const parsed = useMemo(() => parseAnimatedMetricValue(value), [value])
  const [animatedOverride, setAnimatedOverride] = useState<{
    source: string
    text: string
  } | null>(null)
  const elementRef = useRef<HTMLElement | null>(null)
  const animatedSourceRef = useRef<string | null>(null)

  const displayValue = animatedOverride?.source === value ? animatedOverride.text : value

  useEffect(() => {
    if (!parsed || parsed.target <= 0 || typeof window === 'undefined') {
      return
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    if (typeof IntersectionObserver === 'undefined') {
      return
    }

    const node = elementRef.current
    if (!node) {
      return
    }

    let rafId = 0

    const runAnimation = () => {
      if (animatedSourceRef.current === value) {
        return
      }
      animatedSourceRef.current = value
      const startTime = performance.now()

      const tick = (now: number) => {
        const elapsed = now - startTime
        const progress = Math.min(1, elapsed / ANIMATION_DURATION_MS)
        // Ease-out cubic for crisp deceleration
        const eased = 1 - Math.pow(1 - progress, 3)
        if (progress >= 1) {
          setAnimatedOverride({ source: value, text: value })
          return
        }
        setAnimatedOverride({
          source: value,
          text: formatAnimatedMetricValue(parsed, parsed.target * eased),
        })
        rafId = window.requestAnimationFrame(tick)
      }

      rafId = window.requestAnimationFrame(tick)
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect()
          runAnimation()
        }
      },
      { threshold: 0.2 },
    )

    observer.observe(node)

    return () => {
      observer.disconnect()
      if (rafId) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [parsed, value])

  return (
    <dd ref={elementRef} aria-label={value} className={className}>
      {displayValue}
    </dd>
  )
}
