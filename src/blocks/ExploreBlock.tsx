import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, SectionHeader } from '@/components/ui'
import { type BayWorldZone, formatDistance, zoneForPath } from '@/lib/bay-world'
import type { ExploreBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface ExploreBlockComponentProps extends ExploreBlockProps {
  bayWorldEnabled?: boolean
  zones?: readonly BayWorldZone[]
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * HOME-01 Block 2 (`home.explore` — Khám phá):
 * - 3–4 vertical 3:4 photo tiles (4 columns desktop, 2 columns tablet, 1 column 16:10 mobile).
 * - Displays small orange JetBrains Mono BAY World zone line (`"TRAINING ZONE · D 450m"`) above
 *   the title ONLY when `bayWorldEnabled = true` and tile `href` matches a configured zone.
 * - Hover scales image smoothly to 1.04 (disabled under `prefers-reduced-motion: reduce`).
 */
export function ExploreBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  items,
  bayWorldEnabled = false,
  zones = [],
  surfaceTone = 'dark',
  deferOffscreen = true,
}: ExploreBlockComponentProps) {
  if (items.length < 3) {
    return null
  }

  const desktopColsClass = items.length === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-4'

  return (
    <section
      id="explore"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      data-testid="home-explore-block"
      className={`${getHomepageSectionSurfaceClass(surfaceTone)} scroll-mt-20${deferOffscreen ? ' bay-cv-auto-lg' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          className="mb-8"
        />

        <div className={`grid grid-cols-1 gap-5 sm:grid-cols-2 ${desktopColsClass}`}>
          {items.slice(0, 4).map((tile) => {
            let zoneTag = tile.zoneTag
            if (zoneTag === null && bayWorldEnabled && zones.length > 0) {
              const matched = zoneForPath(tile.href, zones)
              if (matched) {
                zoneTag = `${matched.zoneCode} · D ${formatDistance(matched.distanceM)}`
              }
            }

            return (
              <Link
                key={tile.id}
                href={tile.href}
                data-testid="explore-tile"
                className="bay-explore-tile group relative block aspect-[16/10] overflow-hidden rounded-[2px] border border-border sm:aspect-[3/4]"
              >
                <Image
                  src={tile.image.url}
                  alt={tile.image.alt || tile.title}
                  fill
                  loading="lazy"
                  sizes="(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 25vw"
                  className="bay-explore-tile-img object-cover"
                />

                <div className="bay-explore-tile-scrim" aria-hidden="true" />

                <div className="bay-explore-tile-content">
                  {zoneTag ? (
                    <span data-testid="explore-tile-zone" className="bay-explore-tile-zone">
                      {zoneTag}
                    </span>
                  ) : null}

                  <h3 className="bay-explore-tile-title font-heading text-xl font-bold leading-snug sm:text-2xl">
                    {tile.title}
                  </h3>

                  <p className="bay-explore-tile-desc mt-1.5 text-sm leading-relaxed">
                    {tile.description}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      </Container>
    </section>
  )
}
