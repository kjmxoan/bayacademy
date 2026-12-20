import Link from 'next/link'
import React from 'react'

import { Container, SectionHeader } from '@/components/ui'
import type { WhyBayBlockProps, WhyBayIconKey } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface WhyBayBlockComponentProps extends WhyBayBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

function WhyBayIcon({ iconKey }: { iconKey: WhyBayIconKey }) {
  switch (iconKey) {
    case 'flight':
      return (
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 2L4.5 20.29l.71.71L12 18l6.79 3 .71-.71z" />
        </svg>
      )
    case 'instructor':
      return (
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="8" r="4" />
          <path d="M4 20c1.6-3.8 4.4-5.5 8-5.5s6.4 1.7 8 5.5" />
          <path d="M16 3.5l1.5 1.5 3-3" />
        </svg>
      )
    case 'equipment':
      return (
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="18" cy="6" r="2.5" />
          <circle cx="6" cy="18" r="2.5" />
          <circle cx="18" cy="18" r="2.5" />
          <rect x="9" y="9" width="6" height="6" rx="1.5" />
          <path d="M8 8l1.5 1.5M16 8l-1.5 1.5M8 16l1.5-1.5M16 16l-1.5-1.5" />
        </svg>
      )
    case 'legal':
      return (
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
      )
  }
}

/**
 * E3-03 / UI-02 WhyBay block: 4 numbered value pillars (icon, mono index, title, short description)
 * rendered in the BAY Return Home card language and populated dynamically from `home.why_bay`.
 */
export function WhyBayBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  cards,
  surfaceTone = 'dark-alt',
  deferOffscreen = true,
}: WhyBayBlockComponentProps) {
  if (cards.length === 0) {
    return null
  }

  return (
    <section
      id="why-bay"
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

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <article
              key={card.id}
              data-testid="why-bay-card"
              className="bay-home-card flex flex-col p-6"
            >
              <div className="mb-5 flex items-center justify-between gap-3">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-card border border-border text-accent-text">
                  <WhyBayIcon iconKey={card.iconKey} />
                </span>
                <span className="bay-mono-tag font-bold">{card.indexLabel}</span>
              </div>

              <h3 className="font-heading text-lg font-bold leading-snug text-text">
                {card.href ? (
                  <Link href={card.href} className="transition-colors hover:text-accent-text">
                    {card.title}
                  </Link>
                ) : (
                  card.title
                )}
              </h3>

              {card.description ? (
                <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-muted">
                  {card.description}
                </p>
              ) : null}
            </article>
          ))}
        </div>
      </Container>
    </section>
  )
}
