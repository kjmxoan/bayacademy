import React from 'react'

import { Button, Container } from '@/components/ui'
import type { HeroBlockProps } from '@/lib/home-props'

import { HeroShowreelBackground, HeroShowreelTrigger } from './HeroShowreelMedia'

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
  showreelLabel,
  showreelVideo,
}: HeroBlockProps) {
  return (
    <section
      data-theme="dark"
      data-slot-key={slotKey}
      className="relative isolate min-h-[460px] overflow-hidden bg-bg text-text sm:min-h-[540px] lg:min-h-[580px]"
    >
      <HeroShowreelBackground
        poster={poster}
        clipUrl={clipUrl}
        showreelLabel={showreelLabel}
        fallbackAlt={title}
      />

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
