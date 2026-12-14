import React from 'react'

import { type BrandAssetInfo, computeFixedLogoDimensions } from '@/lib/branding'

export interface BrandMarkProps {
  siteName: string
  logo?: BrandAssetInfo | null
  heightPx: number
  maxWidthPx?: number
  emblemSize?: 'sm' | 'md'
  imgTestId?: string
  fallbackTestId?: string
}

/**
 * Renders the CMS-configured brand logo at fixed dimensions (zero CLS) with `alt={siteName}`,
 * or falls back cleanly to the default BAY Academy geometric emblem + siteName text.
 */
export function BrandMark({
  siteName,
  logo,
  heightPx,
  maxWidthPx = 220,
  emblemSize = 'md',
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

  const boxClass = emblemSize === 'sm' ? 'h-8 w-8' : 'h-9 w-9'
  const svgSize = emblemSize === 'sm' ? 18 : 20

  return (
    <span className="inline-flex items-center gap-2.5" data-testid={fallbackTestId}>
      <span
        className={`grid ${boxClass} shrink-0 place-items-center rounded-btn bg-accent text-accent-on`}
        aria-hidden="true"
      >
        <svg
          width={svgSize}
          height={svgSize}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3l9 15h-6l-3-5-3 5H3l9-15z" />
        </svg>
      </span>
      <span>{siteName}</span>
    </span>
  )
}
