import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { ListingCard } from '@/components/listing'
import { Button, Container } from '@/components/ui'
import { loadSearchPageData } from '@/lib/search-data'
import { buildSearchHref, sanitizeSearchQuery, SEARCH_MAX_QUERY_LENGTH } from '@/lib/search-props'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const dynamic = 'force-dynamic'

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const [searchParams, siteSeo] = await Promise.all([props.searchParams, loadSiteSeoSettings()])
  const query = sanitizeSearchQuery(searchParams.q)

  return buildPublicPageMetadata({
    pageTitle: query ? `Tìm kiếm: ${query}` : 'Tìm kiếm',
    summary:
      'Tìm kiếm khóa học, bài viết kiến thức, dự án thực tế và câu chuyện học viên tại BAY Academy.',
    pathname: '/search/',
    siteSeo,
    noindex: true,
    nofollow: true,
  })
}

export default async function SearchPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadSearchPageData(searchParams)
  const hasQuery = Boolean(data.query)
  const showPagination = hasQuery && data.items.length > 0 && data.pagination.totalPages > 1

  return (
    <>
      <section
        data-testid="search-hero"
        data-theme="dark"
        data-surface-tone="dark"
        className="bay-section-dark border-b border-border pb-10 text-text sm:pb-14"
      >
        <Container>
          <p data-testid="search-eyebrow" className="bay-mono-tag uppercase">
            BAY ACADEMY / TÌM KIẾM
          </p>

          <h1 className="mt-3 font-heading text-[clamp(36px,4.8vw,64px)] font-bold leading-[1.05] tracking-tight text-text">
            Tìm kiếm
          </h1>

          <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted">
            {hasQuery
              ? `Tìm thấy ${data.totalMatchingAll} kết quả cho “${data.query}”.`
              : 'Tìm kiếm khóa học, bài viết kiến thức, dự án thực tế và câu chuyện học viên.'}
          </p>

          <form
            action="/search/"
            method="get"
            role="search"
            data-testid="search-page-form"
            className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <label htmlFor="search-page-input" className="sr-only">
              Từ khóa tìm kiếm
            </label>
            <input
              id="search-page-input"
              data-testid="search-page-input"
              type="search"
              name="q"
              defaultValue={data.query ?? ''}
              maxLength={SEARCH_MAX_QUERY_LENGTH}
              placeholder="Nhập từ khóa (ví dụ: UAV, Flycam, FPV, Dù lượn)..."
              className="min-h-[48px] flex-1 rounded-[2px] border border-border-strong bg-surface px-4 text-base text-text placeholder:text-muted focus:border-accent"
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                data-testid="search-page-submit"
                className="bay-btn-primary inline-flex min-h-[48px] items-center justify-center rounded-btn px-6 text-sm font-semibold transition-colors"
              >
                Tìm kiếm
              </button>
              {hasQuery ? (
                <Link
                  href="/search/"
                  data-testid="search-page-clear"
                  className="bay-btn-ghost inline-flex min-h-[48px] items-center justify-center rounded-btn px-5 text-sm font-semibold transition-colors"
                >
                  Xóa lọc
                </Link>
              ) : null}
            </div>
          </form>
        </Container>
      </section>

      <section
        data-testid="search-content"
        data-surface-tone="light"
        className="bay-section-light py-10 text-text sm:py-14"
      >
        <Container className="space-y-8">
          {!hasQuery ? (
            <div data-testid="search-empty-query" className="bay-home-card space-y-6 p-6 sm:p-10">
              <div className="space-y-2">
                <p className="bay-mono-tag uppercase">Gợi ý tìm kiếm</p>
                <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                  Bạn đang tìm chương trình hay chủ đề nào?
                </h2>
                <p className="max-w-article text-sm leading-relaxed text-muted">
                  Nhập từ khóa bất kỳ (có dấu hoặc không dấu tiếng Việt) để tìm nhanh khóa học, bài
                  viết kiến thức, dự án thực tế và câu chuyện học viên.
                </p>
              </div>

              {data.popularKeywords.length > 0 ? (
                <div className="space-y-3 border-t border-border pt-5">
                  <p className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                    Từ khóa phổ biến
                  </p>
                  <div
                    data-testid="search-popular-keywords"
                    className="flex flex-wrap items-center gap-2.5"
                  >
                    {data.popularKeywords.map((keyword) => (
                      <Link
                        key={keyword}
                        href={buildSearchHref({ q: keyword })}
                        data-testid="search-popular-chip"
                        className="inline-flex min-h-[44px] items-center rounded-[2px] border border-border bg-bg px-4 text-sm font-semibold text-text transition-colors hover:border-border-strong"
                      >
                        {keyword}
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <>
              <nav
                aria-label="Lọc kết quả theo loại nội dung"
                data-testid="search-type-tabs"
                className="flex flex-wrap items-center gap-2"
              >
                {data.tabs.map((tab) => (
                  <Link
                    key={tab.value ?? 'all'}
                    href={tab.href}
                    data-testid={`search-tab-${tab.value ?? 'all'}`}
                    data-active={tab.active ? 'true' : undefined}
                    aria-current={tab.active ? 'page' : undefined}
                    className={`inline-flex min-h-[44px] items-center gap-2 rounded-[2px] border px-4 text-sm font-semibold transition-colors ${
                      tab.active
                        ? 'border-text bg-text text-bg'
                        : 'border-border bg-card text-text hover:border-border-strong'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono text-xs ${tab.active ? 'text-bg/80' : 'text-muted'}`}
                    >
                      ({tab.count})
                    </span>
                  </Link>
                ))}
              </nav>

              {data.items.length > 0 ? (
                <div
                  data-testid="search-results-grid"
                  className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
                >
                  {data.items.map((item, idx) => (
                    <ListingCard key={item.id} item={item} priority={idx < 3} />
                  ))}
                </div>
              ) : (
                <div
                  data-testid="search-no-results"
                  className="bay-home-card flex flex-col items-center justify-center px-6 py-12 text-center sm:px-10"
                >
                  <p className="bay-mono-tag uppercase">Không có kết quả</p>
                  <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text">
                    Không tìm thấy nội dung khớp với “{data.query}”
                  </h2>
                  <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
                    Hãy thử từ khóa ngắn hơn, không dấu hoặc khám phá trực tiếp danh sách các chương
                    trình đào tạo tại BAY Academy.
                  </p>
                  <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                    <Button
                      variant="primary"
                      size="md"
                      href="/courses/"
                      dataTestId="search-empty-courses-cta"
                    >
                      Xem tất cả khóa học
                    </Button>
                    {data.activeType && data.totalMatchingAll > 0 ? (
                      <Button
                        variant="secondary"
                        size="md"
                        href={buildSearchHref({ q: data.query })}
                      >
                        Xem tất cả {data.totalMatchingAll} kết quả
                      </Button>
                    ) : null}
                  </div>
                </div>
              )}

              {showPagination ? (
                <nav
                  aria-label="Phân trang kết quả tìm kiếm"
                  data-testid="search-pagination"
                  className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6"
                >
                  {data.pagination.prevHref ? (
                    <Link
                      href={data.pagination.prevHref}
                      data-testid="search-page-prev"
                      className="bay-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-btn px-5 text-sm font-semibold transition-colors"
                    >
                      ← Trước
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-btn border border-border px-5 text-sm font-semibold text-muted opacity-50"
                    >
                      ← Trước
                    </span>
                  )}

                  <span
                    data-testid="search-page-indicator"
                    className="font-mono text-xs font-semibold uppercase tracking-wider text-text"
                  >
                    Trang {data.pagination.currentPage}/{data.pagination.totalPages}
                  </span>

                  {data.pagination.nextHref ? (
                    <Link
                      href={data.pagination.nextHref}
                      data-testid="search-page-next"
                      className="bay-btn-secondary inline-flex min-h-[44px] items-center justify-center rounded-btn px-5 text-sm font-semibold transition-colors"
                    >
                      Tiếp →
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      className="inline-flex min-h-[44px] cursor-not-allowed items-center justify-center rounded-btn border border-border px-5 text-sm font-semibold text-muted opacity-50"
                    >
                      Tiếp →
                    </span>
                  )}
                </nav>
              ) : null}
            </>
          )}
        </Container>
      </section>
    </>
  )
}
