import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, Price, SectionHeader } from '@/components/ui'
import type { HotTrendBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

import { HorizontalCarousel } from './HorizontalCarousel'

export interface HotTrendBlockComponentProps extends HotTrendBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * E3-03 / UI-02 HotTrend block: equal-sized swipeable carousel cards in the BAY Return Home
 * card language with JetBrains Mono 13px content-type tags.
 */
export function HotTrendBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  items,
  surfaceTone = 'light',
  deferOffscreen = true,
}: HotTrendBlockComponentProps) {
  if (items.length === 0) {
    return null
  }

  return (
    <section
      id="hot-trend"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-md' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          className="mb-8"
        />

        <HorizontalCarousel ariaLabel={title}>
          {items.map((item) => {
            const badgeText = item.typeLabel?.trim() || null

            return (
              <article
                key={item.id}
                data-testid="hot-trend-card"
                className="bay-home-card flex w-[272px] shrink-0 snap-start flex-col overflow-hidden sm:w-[296px]"
              >
                <Link href={item.href} className="group flex h-full flex-col">
                  <div className="relative h-[176px] w-full shrink-0 overflow-hidden bg-surface">
                    {item.image ? (
                      <Image
                        src={item.image.url}
                        alt={item.image.alt || item.title}
                        fill
                        sizes="296px"
                        className="object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <MediaPlaceholder alt={item.title} compact />
                    )}

                    {badgeText ? (
                      <span
                        data-testid="card-type-badge"
                        className="bay-card-type-badge absolute left-3 top-3 z-10 inline-flex h-7 items-center rounded-btn px-2.5"
                      >
                        {badgeText}
                      </span>
                    ) : null}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-3 p-5">
                    <h3 className="line-clamp-2 font-heading text-lg font-bold leading-snug text-text transition-colors group-hover:text-accent-text">
                      {item.title}
                    </h3>
                    {item.meta ? (
                      <p className="line-clamp-1 font-mono text-[13px] text-muted">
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
