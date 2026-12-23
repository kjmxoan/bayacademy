import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { BayWorldZoneHero, BayWorldZoneLabel } from '@/components/layout/BayWorldZoneHero'
import { Button, Container, MediaPlaceholder } from '@/components/ui'
import { loadBlogListData } from '@/lib/blog-data'
import { buildPublicPageMetadata, hasNonEmptyQueryParams } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const searchParams = await props.searchParams
  const [data, siteSeo] = await Promise.all([loadBlogListData(searchParams), loadSiteSeoSettings()])
  const hasQuery = hasNonEmptyQueryParams(searchParams)

  const pageSuffix =
    data.pagination.currentPage > 1 ? ` — Trang ${data.pagination.currentPage}` : ''

  return buildPublicPageMetadata({
    pageTitle: `Bài viết & Kiến thức bay${pageSuffix}`,
    summary: `Chia sẻ kiến thức bay, pháp lý UAV, kinh nghiệm thực chiến và tin tức cộng đồng từ ${siteSeo.siteName}.`,
    pathname: '/blog/',
    siteSeo,
    ogType: 'website',
    noindex: hasQuery,
    nofollow: false,
  })
}

export default async function BlogListPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadBlogListData(searchParams)

  return (
    <>
      <BayWorldZoneHero
        testId="blog-hero"
        fallbackClassName="border-b border-border bg-bg py-10 text-text sm:py-14"
      >
        <Container>
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-accent-text sm:min-h-0 sm:min-w-0"
                >
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">Bài viết</li>
            </ol>
          </nav>

          <BayWorldZoneLabel />

          <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
            Cộng đồng & Kiến thức bay
          </h1>
          <p className="mt-3 max-w-2xl text-base text-muted">
            Cập nhật quy định pháp lý UAV, kỹ thuật bay an toàn và góc nhìn thực chiến từ đội ngũ{' '}
            {data.siteName}.
          </p>
        </Container>
      </BayWorldZoneHero>

      <section className="bg-surface py-12 sm:py-16">
        <Container className="space-y-10">
          {data.posts.length === 0 ? (
            <div className="rounded-card border border-border bg-bg p-8 text-center">
              <p className="text-base font-bold text-text">Chưa có bài viết nào được xuất bản.</p>
              <div className="mt-5">
                <Button variant="secondary" size="sm" href="/">
                  Về trang chủ
                </Button>
              </div>
            </div>
          ) : (
            <div
              data-testid="blog-grid"
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {data.posts.map((post) => (
                <article
                  key={post.id}
                  data-testid="blog-list-card"
                  className="flex flex-col overflow-hidden rounded-card border border-border bg-bg"
                >
                  <Link
                    href={post.href}
                    className="relative block aspect-[16/10] w-full overflow-hidden bg-surface"
                  >
                    {post.cover ? (
                      <Image
                        src={post.cover.url}
                        alt={post.cover.alt || post.title}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        className="object-cover transition-transform duration-300 hover:scale-[1.02]"
                      />
                    ) : (
                      <MediaPlaceholder
                        alt={post.title}
                        aspectClassName="aspect-[16/10] w-full"
                        compact
                      />
                    )}
                    {post.hasVideo ? (
                      <span className="absolute left-3 top-3 inline-flex h-6 items-center rounded-chip border border-border bg-bg/90 px-2.5 text-xs font-bold text-text">
                        Có video
                      </span>
                    ) : null}
                  </Link>

                  <div className="flex flex-1 flex-col gap-3 p-5">
                    {post.publishedLabel || post.authorName ? (
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                        {post.publishedLabel ? <time>{post.publishedLabel}</time> : null}
                        {post.publishedLabel && post.authorName ? (
                          <span aria-hidden="true">·</span>
                        ) : null}
                        {post.authorName ? <span>{post.authorName}</span> : null}
                      </div>
                    ) : null}

                    <h2 className="line-clamp-2 text-lg font-extrabold leading-snug text-text">
                      <Link href={post.href} className="transition-colors hover:text-accent-text">
                        {post.title}
                      </Link>
                    </h2>

                    {post.excerpt ? (
                      <p className="line-clamp-3 text-sm leading-relaxed text-muted">
                        {post.excerpt}
                      </p>
                    ) : null}

                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3 text-xs">
                      <span className="truncate text-muted">
                        {post.terms.length > 0
                          ? post.terms.map((t) => t.name).join(' · ')
                          : 'Kiến thức bay'}
                      </span>
                      <Link
                        href={post.href}
                        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-end font-bold text-accent-text hover:underline sm:min-h-0 sm:min-w-0"
                      >
                        Đọc tiếp →
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}

          {data.pagination.totalPages > 1 ? (
            <nav
              aria-label="Phân trang bài viết"
              data-testid="blog-pagination"
              className="flex flex-wrap items-center justify-center gap-2 pt-2"
            >
              {data.pagination.prevHref ? (
                <Link
                  href={data.pagination.prevHref}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-btn border border-border bg-bg px-4 text-sm font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  ← Trang trước
                </Link>
              ) : (
                <span className="inline-flex min-h-[44px] items-center rounded-btn border border-border bg-bg px-4 text-sm font-bold text-muted opacity-60">
                  ← Trang trước
                </span>
              )}

              {data.pagination.pages.map((entry) => (
                <Link
                  key={entry.page}
                  href={entry.href}
                  aria-current={entry.active ? 'page' : undefined}
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-btn border px-3 text-sm font-bold transition-colors ${
                    entry.active
                      ? 'border-accent bg-accent text-accent-on'
                      : 'border-border bg-bg text-text hover:border-accent-text hover:text-accent-text'
                  }`}
                >
                  {entry.page}
                </Link>
              ))}

              {data.pagination.nextHref ? (
                <Link
                  href={data.pagination.nextHref}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center rounded-btn border border-border bg-bg px-4 text-sm font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  Trang sau →
                </Link>
              ) : (
                <span className="inline-flex min-h-[44px] items-center rounded-btn border border-border bg-bg px-4 text-sm font-bold text-muted opacity-60">
                  Trang sau →
                </span>
              )}
            </nav>
          ) : null}
        </Container>
      </section>
    </>
  )
}
