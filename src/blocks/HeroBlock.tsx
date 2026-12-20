import Image from 'next/image'
import React from 'react'

import { Button, Container } from '@/components/ui'
import type { HeroBlockProps } from '@/lib/home-props'

import { HeroFpvHorizon } from './HeroFpvHorizon'
import { HeroFpvHud } from './HeroFpvHud'
import { HeroShowreelBackground } from './HeroShowreelMedia'
import { HeroShowreelTrigger } from './HeroShowreelTrigger'

export interface HeroBlockComponentProps extends HeroBlockProps {
  bottomSlot?: React.ReactNode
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
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <Image
        src={poster.url}
        alt={poster.alt || fallbackAlt}
        fill
        loading="eager"
        decoding="sync"
        fetchPriority="high"
        sizes="100vw"
        className="object-cover"
      />
      {/* Top & bottom readability scrims + subtle left vignette so copy and FPV HUD stay crisp */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-bg/80 via-bg/25 to-bg/90"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-bg/85 via-bg/50 to-transparent"
      />
    </div>
  )
}

/**
 * Dark-themed BAY Return Home Hero & Showreel block (E3-03 / E3-07 / UI-02).
 * - Full-height `100svh` camera viewport (minimum `600px`), `data-theme="dark"` so header starts transparent.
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
  bottomSlot,
}: HeroBlockComponentProps) {
  return (
    <section
      id="hero"
      data-theme="dark"
      data-surface-tone="dark"
      data-slot-key={slotKey}
      className="bay-section-dark relative isolate overflow-hidden text-text"
    >
      <span id="showreel" aria-hidden="true" className="sr-only" />

      <div className="bay-hero relative flex flex-col justify-center overflow-hidden">
        {poster && !clipUrl ? (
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
        )}

        <HeroFpvHorizon hasBackdropMedia={Boolean(poster || clipUrl)} />

        <HeroFpvHud telemetryLabel={showreelLabel} />

        <Container className="relative z-20 flex flex-1 flex-col justify-center py-24 sm:py-28">
          <div className="max-w-2xl space-y-5">
            <p className="bay-mono-tag uppercase tracking-[0.14em]">{eyebrow}</p>

            <h1 className="font-heading text-hero font-bold text-text">{title}</h1>

            {subtitle ? (
              <p className="max-w-xl text-base leading-relaxed text-text/85 sm:text-lg">
                {subtitle}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-3">
              <Button variant="primary" size="md" href={primaryCtaHref}>
                <span>{primaryCtaLabel}</span>
                <span aria-hidden="true">→</span>
              </Button>

              {showreelVideo ? <HeroShowreelTrigger video={showreelVideo} /> : null}
            </div>
          </div>
        </Container>
      </div>

      {bottomSlot ?? null}
    </section>
  )
}
