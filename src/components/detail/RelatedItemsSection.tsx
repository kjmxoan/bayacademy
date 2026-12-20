import Link from 'next/link'
import React from 'react'

import { ListingCard, type ListingCardItem } from '@/components/listing'
import { Container } from '@/components/ui'

export interface RelatedItemsSectionProps {
  eyebrow?: string
  title?: string
  viewAllHref?: string
  viewAllLabel?: string
  items: readonly ListingCardItem[]
}

/**
 * Shared "Bài liên quan" 3-card band at the bottom of detail pages (UI-04).
 * Reuses `ListingCard` from `src/components/listing` on the light alternating surface token.
 */
export function RelatedItemsSection({
  eyebrow = 'Xem thêm',
  title = 'Bài liên quan',
  viewAllHref,
  viewAllLabel = 'Xem tất cả →',
  items,
}: RelatedItemsSectionProps) {
  if (items.length === 0) {
    return null
  }

  return (
    <section
      data-testid="detail-related-section"
      data-surface-tone="light"
      className="bay-section-light bay-cv-auto-md border-t border-border py-12 text-text sm:py-16"
    >
      <Container>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="bay-mono-tag uppercase">{eyebrow}</p>
            <h2 className="mt-2 font-heading text-[clamp(26px,3.2vw,40px)] font-bold leading-[1.08] tracking-tight text-text">
              {title}
            </h2>
          </div>

          {viewAllHref ? (
            <Link
              href={viewAllHref}
              className="inline-flex min-h-[44px] items-center font-mono text-xs font-semibold uppercase tracking-wider text-text transition-opacity hover:opacity-75 sm:min-h-0"
            >
              {viewAllLabel}
            </Link>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, 3).map((item) => (
            <ListingCard key={item.id} item={item} />
          ))}
        </div>
      </Container>
    </section>
  )
}
