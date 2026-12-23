import Link from 'next/link'
import React from 'react'

import { BayWorldZoneHero, BayWorldZoneLabel } from '@/components/layout/BayWorldZoneHero'
import { Container } from '@/components/ui'

export interface DetailHeroMetaItem {
  label: string
  value: string
}

export interface DetailHeroTagItem {
  id: string
  label: string
  href?: string
}

export interface DetailHeroProps {
  backHref: string
  backLabel?: string
  eyebrow: string
  title: string
  summary?: string | null
  metaItems?: readonly DetailHeroMetaItem[]
  tags?: readonly DetailHeroTagItem[]
  /** Optional body rendered inside the left column (e.g. course pricing & CTA). */
  children?: React.ReactNode
  /** Optional hero media rendered beside the header (split) or full-width below it (stacked). */
  media?: React.ReactNode
  mediaLayout?: 'split' | 'stacked'
  containerSize?: 'default' | 'detail'
  containerClassName?: string
}

/**
 * Shared BAY Return Home dark hero band for all detail pages (UI-04):
 * - Marks `data-theme="dark"` so the 64px fixed navbar starts transparent at top of page.
 * - Renders back link ("← Khám phá BAY"), orange mono eyebrow ("BAY ACADEMY / ..."),
 *   Chakra Petch H1, summary, mono date/author/client metadata, and priority hero media.
 */
export function DetailHero({
  backHref,
  backLabel = '← Khám phá BAY',
  eyebrow,
  title,
  summary = null,
  metaItems = [],
  tags = [],
  children,
  media,
  mediaLayout = 'stacked',
  containerSize = 'default',
  containerClassName = '',
}: DetailHeroProps) {
  const isSplit = mediaLayout === 'split' && Boolean(media)

  return (
    <BayWorldZoneHero
      testId="detail-hero"
      fallbackTheme="dark"
      fallbackSurfaceTone="dark"
      fallbackClassName="bay-section-dark border-b border-border pb-10 text-text sm:pb-14"
    >
      <Container size={containerSize} className={containerClassName}>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            data-testid="detail-back-link"
            className="inline-flex min-h-[44px] items-center font-mono text-xs font-medium uppercase tracking-wider text-muted transition-colors hover:text-text sm:min-h-0"
          >
            {backLabel}
          </Link>
        </div>

        <div
          className={
            isSplit ? 'grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10' : 'space-y-6'
          }
        >
          <div className={isSplit ? 'space-y-5 lg:col-span-7' : 'space-y-5'}>
            <div className="space-y-1.5">
              <BayWorldZoneLabel />
              <p data-testid="detail-eyebrow" className="bay-mono-tag uppercase">
                {eyebrow}
              </p>
            </div>

            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {tags.map((tag) =>
                  tag.href ? (
                    <Link
                      key={tag.id}
                      href={tag.href}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center sm:min-h-0 sm:min-w-0"
                    >
                      <span className="inline-flex h-7 items-center rounded-[2px] border border-border px-2.5 font-mono text-xs font-medium text-text transition-colors hover:border-border-strong">
                        {tag.label}
                      </span>
                    </Link>
                  ) : (
                    <span
                      key={tag.id}
                      className="inline-flex h-7 items-center rounded-[2px] border border-border px-2.5 font-mono text-xs font-medium text-muted"
                    >
                      {tag.label}
                    </span>
                  ),
                )}
              </div>
            ) : null}

            <h1 className="font-heading text-[clamp(32px,4.4vw,58px)] font-bold leading-[1.06] tracking-tight text-text">
              {title}
            </h1>

            {summary ? (
              <p className="max-w-2xl text-base leading-relaxed text-muted sm:text-lg">{summary}</p>
            ) : null}

            {metaItems.length > 0 ? (
              <dl
                data-testid="detail-meta"
                className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-border pt-4 font-mono text-xs"
              >
                {metaItems.map((item) => (
                  <div key={`${item.label}-${item.value}`} className="flex flex-col gap-0.5">
                    <dt className="uppercase tracking-wider text-muted">{item.label}</dt>
                    <dd className="font-medium text-text">{item.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}

            {children ? <div className="space-y-5 pt-1">{children}</div> : null}
          </div>

          {media ? (
            <div
              className={
                isSplit
                  ? 'overflow-hidden rounded-[2px] border border-border bg-surface lg:col-span-5'
                  : 'mt-8 overflow-hidden rounded-[2px] border border-border bg-surface'
              }
            >
              {media}
            </div>
          ) : null}
        </div>
      </Container>
    </BayWorldZoneHero>
  )
}
