import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, Price, SectionHeader } from '@/components/ui'
import type { HotTrendBlockProps } from '@/lib/home-props'

import { HorizontalCarousel } from './HorizontalCarousel'

/**
 * E3-03 HotTrend block: equal-sized swipeable carousel cards with Vietnamese content-type labels.
 */
export function HotTrendBlock({ slotKey, eyebrow, title, subtitle, items }: HotTrendBlockProps) {
  if (items.length === 0) {
    return null
  }

  return (
    <section id="hot-trend" data-slot-key={slotKey} className="bg-bg py-14 sm:py-20">
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          className="mb-6 sm:mb-8"
        />

        <HorizontalCarousel ariaLabel={title}>
          {items.map((item) => {
            const badgeText = item.typeLabel?.trim() || null

            return (
              <article
                key={item.id}
                data-testid="hot-trend-card"
                className="flex w-[272px] shrink-0 snap-start flex-col overflow-hidden rounded-card border border-border bg-bg transition-shadow hover:shadow-md sm:w-[285px]"
              >
                <Link href={item.href} className="group flex h-full flex-col">
                  <div className="relative h-[170px] w-full shrink-0 overflow-hidden bg-surface">
                    {item.image ? (
                      <Image
                        src={item.image.url}
                        alt={item.image.alt || item.title}
                        fill
                        sizes="285px"
                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <MediaPlaceholder alt={item.title} compact />
                    )}

                    {badgeText ? (
                      <span
                        data-testid="card-type-badge"
                        className="absolute left-3 top-3 z-10 inline-flex h-7 items-center rounded-chip border border-border bg-bg/95 px-3 text-xs font-bold text-text shadow-sm"
                      >
                        {badgeText}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
                    <h3 className="line-clamp-2 text-base font-bold leading-snug text-text transition-colors group-hover:text-accent-text">
                      {item.title}
                    </h3>
                    {item.meta ? (
                      <p className="line-clamp-1 text-sm text-muted">
                        {item.contentType === 'courses' ? <Price value={item.meta} /> : item.meta}
                      </p>
                    ) : null}
                  </div>
                </Link>
              </article>
            )
          })}
        </HorizontalCarousel>
      </Container>
    </section>
  )
}
