import React from 'react'

import { Container } from '@/components/ui'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'
import type { TrustStripProps } from '@/lib/layout-props'

import { AnimatedStatValue } from './AnimatedStatValue'

export interface TrustStripComponentProps extends TrustStripProps {
  surfaceTone?: HomepageSurfaceTone
  embedded?: boolean
}

/**
 * Dark-themed trust metrics bar populated dynamically from `site-settings.trustStats`.
 * Renders embedded at the base of the dark Hero by default on the homepage (so adjacent
 * homepage `<section>` elements strictly alternate dark/light), or as a standalone `<section>`
 * when Hero is disabled.
 */
export function TrustStrip({
  stats,
  surfaceTone = 'dark-alt',
  embedded = false,
}: TrustStripComponentProps) {
  if (stats.length === 0) {
    return null
  }

  const content = (
    <Container className="py-8 sm:py-10">
      <dl className="grid grid-cols-2 gap-6 md:grid-cols-4 md:gap-0 md:divide-x md:divide-border">
        {stats.map((item) => (
          <div
            key={`${item.value}-${item.label}`}
            className="flex flex-col gap-1.5 md:px-6 md:first:pl-0 md:last:pr-0"
          >
            <dt className="font-mono text-[13px] leading-snug text-muted">{item.label}</dt>
            <AnimatedStatValue
              value={item.value}
              className="order-first font-mono text-2xl font-bold tracking-tight tabular-nums text-text sm:text-3xl"
            />
          </div>
        ))}
      </dl>
    </Container>
  )

  if (embedded) {
    return (
      <div
        id="trust-strip"
        role="region"
        aria-label="Số liệu uy tín"
        data-testid="trust-strip"
        {...getHomepageSectionThemeProps(surfaceTone)}
        className={`${getHomepageSectionSurfaceClass(surfaceTone)} relative z-20 border-t border-border text-text`}
      >
        {content}
      </div>
    )
  }

  return (
    <section
      id="trust-strip"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-testid="trust-strip"
      aria-label="Số liệu uy tín"
      className={`${getHomepageSectionSurfaceClass(surfaceTone)} border-b border-border text-text`}
    >
      {content}
    </section>
  )
}
