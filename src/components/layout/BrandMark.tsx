import React from 'react'

import { type BrandAssetInfo, computeFixedLogoDimensions } from '@/lib/branding'

export interface BrandMarkProps {
  siteName: string
  logo?: BrandAssetInfo | null
  surface?: 'dark' | 'light'
  heightPx: number
  maxWidthPx?: number
  emblemSize?: 'sm' | 'md'
  imgTestId?: string
  fallbackTestId?: string
}

const LEGACY_LOGO_ASPECT = 521 / 184

/**
 * Renders the CMS-configured brand logo at fixed dimensions (zero CLS) with `alt={siteName}`,
 * or falls back cleanly to the self-hosted BAY Academy legacy logo PNG (inverted cleanly for light surfaces).
 */
export function BrandMark({
  siteName,
  logo,
  surface = 'dark',
  heightPx,
  maxWidthPx = 220,
  imgTestId,
  fallbackTestId,
}: BrandMarkProps) {
  if (logo?.url) {
    const dims = computeFixedLogoDimensions(logo, heightPx, maxWidthPx)
    return (
      <>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo.url}
          alt={siteName}
          width={dims.width}
          height={dims.height}
          style={{ height: `${dims.height}px`, width: `${dims.width}px` }}
          loading="eager"
          decoding="async"
          className="block shrink-0 object-contain"
          data-testid={imgTestId}
        />
      </>
    )
  }

  const fallbackHeight = Math.max(20, Math.round(heightPx))
  const fallbackWidth = Math.min(maxWidthPx, Math.round(fallbackHeight * LEGACY_LOGO_ASPECT))

  return (
    <span className="inline-flex items-center" data-testid={fallbackTestId}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/legacy/logo-white.png"
        alt={siteName}
        width={fallbackWidth}
        height={fallbackHeight}
        style={{ height: `${fallbackHeight}px`, width: 'auto', maxWidth: `${maxWidthPx}px` }}
        loading="eager"
        decoding="async"
        className={
          surface === 'light'
            ? 'bay-brand-fallback-light block shrink-0 object-contain'
            : 'block shrink-0 object-contain'
        }
      />
      <span className="sr-only">{siteName}</span>
    </span>
  )
}
