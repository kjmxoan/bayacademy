import Link from 'next/link'
import React from 'react'

import { BayWorldZoneHero, BayWorldZoneLabel } from '@/components/layout/BayWorldZoneHero'
import { Container } from '@/components/ui'
import type { ListingPaginationProps } from '@/lib/listing-query'

import { ListingCard, type ListingCardItem } from './ListingCard'
import { ListingFilterForm, type ListingFilterFormProps } from './ListingFilterForm'

export interface ListingBreadcrumbItem {
  label: string
  href?: string
}

export interface ListingPageProps {
  eyebrow: string
  title: string
  description?: string | null
  breadcrumbs?: readonly ListingBreadcrumbItem[]
  headerExtra?: React.ReactNode
  introSection?: React.ReactNode
  contentHeading?: string | null
  filter?: ListingFilterFormProps | null
  items?: readonly ListingCardItem[]
  renderGrid?: React.ReactNode
  isEmpty?: boolean
  gridTestId?: string
  emptyTestId?: string
  emptyTitle?: string
  emptyDescription?: string
  emptyClearHref?: string | null
  emptyClearLabel?: string
  pagination?: ListingPaginationProps | null
}

/**
 * Shared BAY Return Home listing template (UI-03):
 * - Dark header band (`data-theme="dark"`) enabling transparent fixed navbar, mono orange eyebrow,
 *   Chakra Petch H1, and concise subtitle.
 * - Light body band (`bay-section-light`) with optional intro block, GET filter bar,
 *   responsive 3/2/1-column card grid, clearable empty state, and "← Trước / Trang x/y / Tiếp →" pagination.
 */
export function ListingPage({
  eyebrow,
  title,
  description = null,
  breadcrumbs,
  headerExtra,
  introSection,
  contentHeading = null,
  filter = null,
  items = [],
  renderGrid,
  isEmpty,
  gridTestId = 'listing-grid',
  emptyTestId = 'listing-empty-state',
  emptyTitle = 'Chưa có nội dung phù hợp với bộ lọc hiện tại.',
  emptyDescription = 'Vui lòng thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ danh sách.',
  emptyClearHref = null,
  emptyClearLabel = 'Xóa lọc',
  pagination = null,
}: ListingPageProps) {
  const showEmpty = isEmpty !== undefined ? isEmpty : !renderGrid && items.length === 0
  const showPagination = Boolean(pagination && pagination.totalPages > 1 && !showEmpty)

  return (
    <>
      <BayWorldZoneHero
        testId="listing-hero"
        fallbackTheme="dark"
        fallbackSurfaceTone="dark"
        fallbackClassName="bay-section-dark border-b border-border pb-10 text-text sm:pb-14"
      >
        <Container>
          {breadcrumbs && breadcrumbs.length > 0 ? (
            <nav aria-label="Breadcrumb" className="mb-5 text-xs text-muted">
              <ol className="flex flex-wrap items-center gap-2">
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.label}-${idx}`}>
                    {idx > 0 ? <li aria-hidden="true">/</li> : null}
                    <li>
                      {crumb.href ? (
                        <Link
                          href={crumb.href}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-text sm:min-h-0 sm:min-w-0"
                        >
                          {crumb.label}
                        </Link>
                      ) : (
                        <span className="font-semibold text-text">{crumb.label}</span>
                      )}
                    </li>
                  </React.Fragment>
                ))}
              </ol>
            </nav>
          ) : null}

          <BayWorldZoneLabel />

          <p data-testid="listing-eyebrow" className="bay-mono-tag uppercase">
            {eyebrow}
          </p>

          <h1 className="mt-3 font-heading text-[clamp(34px,4.8vw,64px)] font-bold leading-[1.06] tracking-tight text-text">
            {title}
          </h1>

          {description ? (
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
              {description}
            </p>
          ) : null}

          {headerExtra ? <div className="mt-6">{headerExtra}</div> : null}
        </Container>
      </BayWorldZoneHero>

      <section
        data-testid="listing-content"
        data-surface-tone="light"
        className="bay-section-light py-10 text-text sm:py-14"
      >
        <Container>
          {introSection ? <div className="mb-10">{introSection}</div> : null}

          {contentHeading ? (
            <h2 className="mb-6 font-heading text-[clamp(26px,3.2vw,40px)] font-bold leading-[1.08] tracking-tight text-text">
              {contentHeading}
            </h2>
          ) : null}

          {filter ? <ListingFilterForm {...filter} /> : null}

          {showEmpty ? (
            <div data-testid={emptyTestId} className="bay-home-card p-8 text-center sm:p-10">
              <p className="font-heading text-lg font-bold text-text">{emptyTitle}</p>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-muted">
                {emptyDescription}
              </p>
              {emptyClearHref ? (
                <div className="mt-6">
                  <Link
                    href={emptyClearHref}
                    className="bay-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-[2px] px-5 text-sm font-semibold transition-colors"
                  >
                    {emptyClearLabel}
                  </Link>
                </div>
              ) : null}
            </div>
          ) : renderGrid ? (
            renderGrid
          ) : (
            <div
              data-testid={gridTestId}
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {items.map((item, index) => (
                <ListingCard key={item.id} item={item} priority={index === 0} />
              ))}
            </div>
          )}

          {showPagination && pagination ? (
            <nav
              data-testid="listing-pagination"
              aria-label="Phân trang danh sách"
              className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6"
            >
              {pagination.prevHref ? (
                <Link
                  href={pagination.prevHref}
                  data-testid="listing-page-prev"
                  className="bay-home-card inline-flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-text"
                >
                  ← Trước
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  data-testid="listing-page-prev-disabled"
                  className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-[2px] border border-border px-4 text-sm font-semibold text-muted opacity-55"
                >
                  ← Trước
                </span>
              )}

              <p
                data-testid="listing-page-indicator"
                className="font-mono text-sm font-semibold text-text"
              >
                Trang {pagination.currentPage}/{pagination.totalPages}
              </p>

              {pagination.nextHref ? (
                <Link
                  href={pagination.nextHref}
                  data-testid="listing-page-next"
                  className="bay-home-card inline-flex min-h-[44px] items-center justify-center px-4 text-sm font-semibold text-text"
                >
                  Tiếp →
                </Link>
              ) : (
                <span
                  aria-disabled="true"
                  data-testid="listing-page-next-disabled"
                  className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-[2px] border border-border px-4 text-sm font-semibold text-muted opacity-55"
                >
                  Tiếp →
                </span>
              )}
            </nav>
          ) : null}
        </Container>
      </section>
    </>
  )
}
