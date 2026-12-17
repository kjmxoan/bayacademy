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
}

/**
 * Dark-themed trust metrics bar populated dynamically from `site-settings.trustStats`.
 * Renders nothing when no stats are configured; smoothly counts up on scroll while
 * respecting `prefers-reduced-motion`.
 */
export function TrustStrip({ stats, surfaceTone = 'dark-alt' }: TrustStripComponentProps) {
  if (stats.length === 0) {
    return null
  }

  return (
    <section
      id="trust-strip"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-testid="trust-strip"
      aria-label="Số liệu uy tín"
      className={`${getHomepageSectionSurfaceClass(surfaceTone)} border-b border-border text-text`}
    >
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
    </section>
  )
}
