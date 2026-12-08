import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, SectionHeader } from '@/components/ui'
import type { WhyBayBlockProps } from '@/lib/home-props'

/**
 * E3-03 WhyBay block: numbered value/team highlights rendered exclusively from `home.why_bay` slot.
 */
export function WhyBayBlock({ slotKey, eyebrow, title, subtitle, cards }: WhyBayBlockProps) {
  if (cards.length === 0) {
    return null
  }

  return (
    <section data-slot-key={slotKey} className="bg-bg py-14 sm:py-20">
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
              className="flex flex-col rounded-card border border-border bg-bg p-5 sm:p-6"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <span className="text-sm font-extrabold tracking-wider text-accent-text">
                  {card.indexLabel}
                </span>

                {card.avatar ? (
                  <Image
                    src={card.avatar.url}
                    alt={card.avatar.alt || card.title}
                    width={40}
                    height={40}
                    className="h-10 w-10 rounded-full object-cover"
                  />
                ) : null}
              </div>

              <h3 className="text-base font-bold text-text">
                {card.href ? (
                  <Link href={card.href} className="transition-colors hover:text-accent-text">
                    {card.title}
                  </Link>
                ) : (
                  card.title
                )}
              </h3>

              {card.subtitle ? (
                <p className="mt-1 text-xs font-semibold text-accent-text">{card.subtitle}</p>
              ) : null}

              {card.description ? (
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">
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
