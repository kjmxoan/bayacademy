import Image from 'next/image'
import React from 'react'

import { Button, Container } from '@/components/ui'
import { type HeroBlockProps, resolveHeroSecondaryCta } from '@/lib/home-props'

import { HeroFpvHorizon } from './HeroFpvHorizon'
import { HeroFpvHud } from './HeroFpvHud'
import { HeroMapTrigger } from './HeroMapTrigger'
import { HeroShowreelBackground } from './HeroShowreelMedia'
import { HeroShowreelTrigger } from './HeroShowreelTrigger'

export interface HeroBlockComponentProps extends HeroBlockProps {
  bottomSlot?: React.ReactNode
  bayWorldEnabled?: boolean
}

function HeroStaticPosterBackground({
  poster,
  fallbackAlt,
}: {
  poster: NonNullable<HeroBlockProps['poster']>
  fallbackAlt: string
}) {
  return (
    <div
      data-testid="hero-showreel-media"
      data-showreel-autoplay="paused"
      className="pointer-events-none absolute inset-0 z-[2] overflow-hidden"
    >
      <Image
        src={poster.url}
        alt={poster.alt || fallbackAlt}
        fill
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        sizes="100vw"
        className="object-cover opacity-15"
      />
    </div>
  )
}

/**
 * Dark-themed BAY Return Home Hero & Showreel block (E3-03 / E3-07 / UI-02 / UI-09).
 * - Full-height `100svh` camera viewport (minimum `600px`), `data-theme="dark"` so header starts transparent.
 * - Interactive Canvas 2D "FPV Horizon" sits underneath subtle showreel poster (`opacity <= 0.25`) or full video.
 * - Copy block is anchored bottom-left inside Container so upper sky, horizon glow, mountains, and drone reticle stay unobstructed.
 * - Pure HTML/CSS decorative FPV camera HUD (`aria-hidden`, zero `<canvas>`).
 * - Optional `bottomSlot` (e.g. embedded dark TrustStrip) sits cleanly below the `100svh` HUD viewport.
 */
export function HeroBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  primaryCtaLabel,
  primaryCtaHref,
  poster,
  clipUrl,
  clipMobileUrl,
  clipAlt,
  showreelLabel,
  showreelVideo,
  heroSecondaryCta = 'auto',
  bayWorldEnabled = false,
  bottomSlot,
}: HeroBlockComponentProps) {
  const hasBackdropMedia = Boolean(poster || clipUrl)
  const resolvedSecondaryCta = resolveHeroSecondaryCta(
    heroSecondaryCta,
    bayWorldEnabled,
    Boolean(showreelVideo),
  )
  const hudTelemetryLabel = resolvedSecondaryCta === 'map' ? 'BAY WORLD · PHÍM M' : showreelLabel

  return (
    <section
      id="hero"
      data-theme="dark"
      data-surface-tone="dark"
      data-slot-key={slotKey}
      className="bay-section-dark relative isolate overflow-hidden text-text"
    >
      <span id="showreel" aria-hidden="true" className="sr-only" />

      <div className="bay-hero relative flex flex-col justify-end overflow-hidden">
        <HeroFpvHorizon hasBackdropMedia={hasBackdropMedia} />

        {hasBackdropMedia ? (
          poster && !clipUrl ? (
            <HeroStaticPosterBackground poster={poster} fallbackAlt={title} />
          ) : (
            <HeroShowreelBackground
              poster={poster}
              clipUrl={clipUrl}
              clipMobileUrl={clipMobileUrl ?? null}
              clipAlt={clipAlt ?? null}
              showreelLabel={showreelLabel}
              fallbackAlt={title}
            />
          )
        ) : null}

        {/* Localized bottom-left readability scrim for WCAG AA copy contrast without darkening sky/horizon */}
        <div
          aria-hidden="true"
          data-testid="hero-readability-scrim"
          className="bay-horizon-readability-scrim pointer-events-none absolute inset-0 z-[4]"
        />

        <HeroFpvHud telemetryLabel={hudTelemetryLabel} />

        <Container className="relative z-20 flex flex-1 flex-col justify-end pb-10 pt-24 min-[700px]:pb-[66px] xl:pb-[72px]">
          <div data-testid="hero-copy" className="max-w-2xl space-y-3">
            <p className="bay-mono-tag uppercase tracking-[0.14em]">{eyebrow}</p>

            <h1 className="font-heading text-hero font-bold text-text">{title}</h1>

            {subtitle ? (
              <p className="max-w-xl text-base leading-relaxed text-text/85 sm:text-lg">
                {subtitle}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-2.5">
              <Button variant="primary" size="md" href={primaryCtaHref} floatingAvoid>
                <span>{primaryCtaLabel}</span>
                <span aria-hidden="true">→</span>
              </Button>

              {resolvedSecondaryCta === 'map' ? (
                <HeroMapTrigger />
              ) : resolvedSecondaryCta === 'showreel' && showreelVideo ? (
                <HeroShowreelTrigger video={showreelVideo} />
              ) : null}
            </div>
          </div>
        </Container>
      </div>

      {bottomSlot ?? null}
    </section>
  )
}
