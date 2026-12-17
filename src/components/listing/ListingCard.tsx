import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { MediaPlaceholder } from '@/components/ui'
import type { MediaAssetProps } from '@/lib/media-asset'

export interface ListingCardItem {
  id: string
  title: string
  href: string
  categoryLabel: string
  summary: string | null
  meta?: string | null
  subMeta?: string | null
  image: MediaAssetProps | null
  ctaLabel?: string
}

export interface ListingCardProps {
  item: ListingCardItem
  priority?: boolean
}

/**
 * Light-surface BAY Return Home list card (UI-03):
 * White card, hairline border, black hover border, black mono tag, Chakra Petch title,
 * clamped summary, and crisp "Xem chi tiết →" footer CTA.
 */
export function ListingCard({ item, priority = false }: ListingCardProps) {
  return (
    <article data-testid="listing-card" className="bay-home-card flex flex-col overflow-hidden">
      <Link
        href={item.href}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-surface"
      >
        {item.image ? (
          <Image
            src={item.image.url}
            alt={item.image.alt || item.title}
            fill
            loading={priority ? 'eager' : undefined}
            fetchPriority={priority ? 'high' : undefined}
            sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
        ) : (
          <MediaPlaceholder alt={item.title} aspectClassName="aspect-[16/10] w-full" compact />
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span data-testid="listing-card-category" className="bay-mono-tag uppercase">
            {item.categoryLabel}
          </span>
          {item.meta ? (
            <span className="font-mono text-xs font-medium text-muted">{item.meta}</span>
          ) : null}
        </div>

        <h2 className="line-clamp-2 font-heading text-xl font-bold leading-snug text-text">
          <Link href={item.href} className="transition-opacity hover:opacity-75">
            {item.title}
          </Link>
        </h2>

        {item.summary ? (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted">{item.summary}</p>
        ) : null}

        {item.subMeta ? (
          <p className="truncate text-xs font-semibold text-muted">{item.subMeta}</p>
        ) : null}

        <div className="mt-auto border-t border-border pt-4">
          <Link
            href={item.href}
            className="inline-flex min-h-[44px] items-center text-sm font-semibold text-text transition-opacity hover:opacity-75 sm:min-h-0"
          >
            {item.ctaLabel ?? 'Xem chi tiết →'}
          </Link>
        </div>
      </div>
    </article>
  )
}
