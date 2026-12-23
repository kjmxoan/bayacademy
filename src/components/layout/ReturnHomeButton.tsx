'use client'

import Link from 'next/link'
import React from 'react'

import { Button } from '@/components/ui'

import { useBayWorld } from './BayWorldContext'

export interface ReturnHomeButtonProps {
  /** `footer`: renders compact dark tactical button ONLY when `bayWorld.enabled = true`. `primary`: renders primary CTA on 404 page (falls back to `fallbackLabel` when disabled). */
  variant?: 'footer' | 'primary'
  fallbackLabel?: string
  testId?: string
  className?: string
}

/**
 * NAV-05: Shared "RETURN HOME" button (Homepoint `H` square icon + JetBrains Mono text)
 * used in `SiteFooter` and the 404 "Signal Lost" page.
 * - Navigates to `/` via `flyTo('/')` when BAY World is enabled (flying back when on another zone).
 * - When `bayWorld.enabled = false`: renders nothing in `footer` variant and keeps the exact
 *   original UI-08 primary CTA (`"Về điểm xuất phát →"`) in `primary` variant.
 */
export function ReturnHomeButton({
  variant = 'footer',
  fallbackLabel = 'Về điểm xuất phát',
  testId,
  className = '',
}: ReturnHomeButtonProps) {
  const { enabled, flyTo } = useBayWorld()

  if (!enabled) {
    if (variant === 'footer') {
      return null
    }
    return (
      <Button variant="primary" size="md" href="/" className={className}>
        <span>{fallbackLabel}</span>
        <span aria-hidden="true">→</span>
      </Button>
    )
  }

  const handleClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return
    }
    event.preventDefault()
    flyTo('/')
  }

  if (variant === 'primary') {
    return (
      <Link
        href="/"
        data-testid={testId ?? 'not-found-return-home-btn'}
        onClick={handleClick}
        className={`bay-btn-primary bay-return-home-btn bay-return-home-btn--primary inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-btn px-6 text-sm font-semibold transition-colors ${className}`.trim()}
      >
        <span className="bay-return-home-icon bay-return-home-icon--on-accent" aria-hidden="true">
          H
        </span>
        <span>RETURN HOME</span>
      </Link>
    )
  }

  return (
    <Link
      href="/"
      data-testid={testId ?? 'footer-return-home-btn'}
      onClick={handleClick}
      className={`bay-return-home-btn bay-return-home-btn--footer ${className}`.trim()}
    >
      <span className="bay-return-home-icon" aria-hidden="true">
        H
      </span>
      <span>RETURN HOME</span>
    </Link>
  )
}
