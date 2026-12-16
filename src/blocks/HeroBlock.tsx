import Image from 'next/image'
import React from 'react'

import { Button, Container } from '@/components/ui'
import type { HeroBlockProps } from '@/lib/home-props'

import { HeroShowreelBackground } from './HeroShowreelMedia'
import { HeroShowreelTrigger } from './HeroShowreelTrigger'

function HeroStaticPosterBackground({
  poster,
  showreelLabel,
  fallbackAlt,
}: {
  poster: NonNullable<HeroBlockProps['poster']>
  showreelLabel: string | null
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
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-bg/95 via-bg/70 to-bg/15"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-bg/85 via-transparent to-bg/30"
      />
      {showreelLabel ? (
        <div className="absolute bottom-4 right-4 hidden items-center gap-2 rounded-chip border border-border bg-bg/85 px-3.5 py-1.5 text-xs font-medium text-muted backdrop-blur-sm sm:inline-flex">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-muted" />
          <span>{showreelLabel}</span>
        </div>
      ) : null}
    </div>
  )
}

/**
 * Dark-themed Hero & Showreel block (E3-03 / E3-07).
 * Reads title, subtitle, CTA, poster, clip, and showreel video exclusively from resolved CMS slots.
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
}: HeroBlockProps) {
  return (
    <section
      id="hero"
      data-theme="dark"
      data-slot-key={slotKey}
      className="relative isolate min-h-[460px] overflow-hidden bg-bg text-text sm:min-h-[540px] lg:min-h-[580px]"
    >
      <span id="showreel" aria-hidden="true" className="sr-only" />
      {poster && !clipUrl ? (
        <HeroStaticPosterBackground
          poster={poster}
          showreelLabel={showreelLabel}
          fallbackAlt={title}
        />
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

      <Container className="relative z-10 flex min-h-[460px] flex-col justify-center py-14 sm:min-h-[540px] sm:py-20 lg:min-h-[580px]">
        <div className="max-w-2xl space-y-5">
          <p className="text-xs font-bold uppercase tracking-widest text-accent-text sm:text-sm">
            {eyebrow}
          </p>

          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-text sm:text-4xl lg:text-hero">
            {title}
          </h1>

          {subtitle ? (
            <p className="max-w-xl text-base leading-relaxed text-muted sm:text-lg">{subtitle}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Button variant="primary" size="md" href={primaryCtaHref}>
              <span>{primaryCtaLabel}</span>
              <span aria-hidden="true">→</span>
            </Button>

            {showreelVideo ? <HeroShowreelTrigger video={showreelVideo} /> : null}
          </div>
        </div>
      </Container>
    </section>
  )
}
