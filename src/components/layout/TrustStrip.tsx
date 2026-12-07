import React from 'react'

import { Container } from '@/components/ui'
import type { TrustStripProps } from '@/lib/layout-props'

/**
 * Dark-themed trust metrics bar populated dynamically from `site-settings.trustStats`.
 * Renders nothing when no stats are configured.
 */
export function TrustStrip({ stats }: TrustStripProps) {
  if (stats.length === 0) {
    return null
  }

  return (
    <section
      data-theme="dark"
      data-testid="trust-strip"
      aria-label="Số liệu uy tín"
      className="border-y border-border bg-surface text-text"
    >
      <Container className="py-7 sm:py-8">
        <dl className="grid grid-cols-2 gap-6 md:grid-cols-4">
          {stats.map((item) => (
            <div key={`${item.value}-${item.label}`} className="flex flex-col gap-1">
              <dt className="text-sm text-muted">{item.label}</dt>
              <dd className="order-first text-2xl font-extrabold tracking-tight text-text sm:text-3xl">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </section>
  )
}
