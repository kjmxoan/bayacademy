import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { BayWorldZoneHero, BayWorldZoneLabel } from '@/components/layout/BayWorldZoneHero'
import { Button, Container, MediaPlaceholder, VideoFacade } from '@/components/ui'
import { loadProjectsListData } from '@/lib/projects-data'
import { buildPublicPageMetadata, hasNonEmptyQueryParams } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const searchParams = await props.searchParams
  const [data, siteSeo] = await Promise.all([
    loadProjectsListData(searchParams),
    loadSiteSeoSettings(),
  ])
  const hasQuery = hasNonEmptyQueryParams(searchParams)
  const activeFilter = data.filters.find((item) => item.active)
  const pageTitle = activeFilter ? `Dự án thực tế — ${activeFilter.name}` : 'Dự án thực tế'

  return buildPublicPageMetadata({
    pageTitle,
    summary: `Tuyển tập video và hình ảnh các dự án bay thực tế do đội ngũ ${siteSeo.siteName} triển khai.`,
    pathname: '/projects/',
    siteSeo,
    ogType: 'website',
    noindex: hasQuery,
    nofollow: false,
  })
}

export default async function ProjectsListPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadProjectsListData(searchParams)

  return (
    <>
      <BayWorldZoneHero
        testId="projects-hero"
        fallbackTheme="dark"
        fallbackClassName="border-b border-border bg-bg py-12 text-text sm:py-16"
      >
        <Container>
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-text sm:min-h-0 sm:min-w-0"
                >
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">Dự án thực tế</li>
            </ol>
          </nav>

          <BayWorldZoneLabel />

          <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
            Dự án thực tế
          </h1>
          <p className="mt-3 max-w-2xl text-base text-muted">
            Video và hình ảnh thực tế từ các dự án đội ngũ {data.siteName} trực tiếp triển khai.
          </p>

          {data.filters.length > 0 ? (
            <div
              className="mt-6 flex flex-wrap items-center gap-2"
              role="navigation"
              aria-label="Lọc dự án theo lĩnh vực"
            >
              <Link
                href="/projects/"
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                  !data.activeTermSlug
                    ? 'border-accent bg-accent text-accent-on'
                    : 'border-border bg-surface text-text hover:border-accent-text'
                }`}
              >
                Tất cả
              </Link>
              {data.filters.map((filter) => (
                <Link
                  key={filter.id}
                  href={filter.href}
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                    filter.active
                      ? 'border-accent bg-accent text-accent-on'
                      : 'border-border bg-surface text-text hover:border-accent-text'
                  }`}
                >
                  {filter.name}
                </Link>
              ))}
            </div>
          ) : null}
        </Container>
      </BayWorldZoneHero>

      <section className="bg-surface py-12 sm:py-16">
        <Container>
          {data.projects.length === 0 ? (
            <div className="rounded-card border border-border bg-bg p-8 text-center">
              <p className="text-base font-bold text-text">
                Chưa có dự án nào phù hợp bộ lọc hiện tại.
              </p>
              <p className="mt-2 text-sm text-muted">
                Vui lòng chọn nhóm khác hoặc quay lại danh sách đầy đủ.
              </p>
              <div className="mt-5">
                <Button variant="secondary" size="sm" href="/projects/">
                  Xem tất cả dự án
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {data.projects.map((project) => {
                const badgeLabel =
                  project.termLabels.length > 0 ? project.termLabels.slice(0, 2).join(' · ') : null

                return (
                  <article
                    key={project.id}
                    data-testid="project-list-card"
                    className="flex flex-col overflow-hidden rounded-card border border-border bg-bg"
                  >
                    {project.video ? (
                      <VideoFacade video={project.video} badgeLabel={badgeLabel} />
                    ) : (
                      <Link
                        href={project.href}
                        className="relative block aspect-video w-full overflow-hidden bg-surface"
                      >
                        {project.cover ? (
                          <Image
                            src={project.cover.url}
                            alt={project.cover.alt || project.title}
                            fill
                            sizes="(max-width: 768px) 100vw, 33vw"
                            className="object-cover"
                          />
                        ) : (
                          <MediaPlaceholder alt={project.title} compact />
                        )}
                        {badgeLabel ? (
                          <span className="absolute left-3 top-3 inline-flex h-7 items-center rounded-chip border border-border bg-bg/90 px-3 text-xs font-bold text-text">
                            {badgeLabel}
                          </span>
                        ) : null}
                      </Link>
                    )}

                    <div className="flex flex-1 flex-col gap-2 p-5">
                      <h2 className="text-lg font-extrabold leading-snug text-text">
                        <Link
                          href={project.href}
                          className="transition-colors hover:text-accent-text"
                        >
                          {project.title}
                        </Link>
                      </h2>
                      {project.summary ? (
                        <p className="line-clamp-3 text-sm text-muted">{project.summary}</p>
                      ) : null}
                      <div className="mt-auto flex items-center justify-between gap-3 pt-3 text-xs text-muted">
                        <span className="truncate">{project.meta ?? ''}</span>
                        <Link
                          href={project.href}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-end font-bold text-accent-text hover:underline sm:min-h-0 sm:min-w-0"
                        >
                          Chi tiết →
                        </Link>
                      </div>
                    </div>
                  </article>
                )
              })}
            </div>
          )}
        </Container>
      </section>
    </>
  )
}
