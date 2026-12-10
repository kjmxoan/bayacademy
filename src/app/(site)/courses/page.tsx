import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { connection } from 'next/server'
import React from 'react'

import { CoursesFilterBar } from '@/components/course/CoursesFilterBar'
import { Button, ClassStatusBadge, Container, MediaPlaceholder } from '@/components/ui'
import { loadCoursesListData } from '@/lib/courses-list-data'
import { buildPublicPageMetadata, hasNonEmptyQueryParams } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 300

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  await connection()
  const searchParams = await props.searchParams
  const [data, siteSeo] = await Promise.all([
    loadCoursesListData(searchParams),
    loadSiteSeoSettings(),
  ])
  const hasQuery = hasNonEmptyQueryParams(searchParams)

  const pageTitle = data.activeTermName ? `Khóa học ${data.activeTermName}` : 'Chương trình đào tạo'
  const summary =
    data.activeTermDescription ||
    `Danh sách các khóa học đào tạo bài bản từ cơ bản đến chuyên sâu tại ${siteSeo.siteName}.`

  return buildPublicPageMetadata({
    pageTitle,
    summary,
    pathname: '/courses/',
    siteSeo,
    ogType: 'website',
    noindex: hasQuery,
    nofollow: false,
  })
}

export default async function CoursesListPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await connection()
  const searchParams = await props.searchParams
  const data = await loadCoursesListData(searchParams)

  return (
    <>
      <section className="border-b border-border bg-bg py-10 text-text sm:py-14">
        <Container>
          <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href="/" className="transition-colors hover:text-accent-text">
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">Khóa học</li>
              {data.activeTermName ? (
                <>
                  <li aria-hidden="true">/</li>
                  <li className="font-semibold text-text">{data.activeTermName}</li>
                </>
              ) : null}
            </ol>
          </nav>

          <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
            {data.activeTermName ? `Khóa học ${data.activeTermName}` : 'Chương trình đào tạo'}
          </h1>
          <p className="mt-3 max-w-2xl text-base text-muted">
            {data.activeTermDescription ||
              `Khám phá toàn bộ các chương trình đào tạo tại ${data.siteName}, chọn nhóm phù hợp mục tiêu của bạn.`}
          </p>

          {data.rootFilters.length > 0 ? (
            <div className="mt-6 space-y-3">
              <div
                data-testid="course-filter-nav"
                className="flex flex-wrap items-center gap-2"
                role="navigation"
                aria-label="Lọc khóa học theo danh mục"
              >
                <Link
                  href={data.allCategoryHref}
                  className={`inline-flex min-h-[44px] items-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                    !data.hasFilter
                      ? 'border-accent bg-accent text-accent-on'
                      : 'border-border bg-surface text-text hover:border-accent-text'
                  }`}
                >
                  Tất cả
                </Link>
                {data.rootFilters.map((filter) => {
                  const isHighlighted = filter.active || filter.hasActiveDescendant
                  return (
                    <Link
                      key={filter.id}
                      href={filter.href}
                      className={`inline-flex min-h-[44px] items-center rounded-chip border px-4 text-sm font-bold transition-colors ${
                        isHighlighted
                          ? 'border-accent bg-accent text-accent-on'
                          : 'border-border bg-surface text-text hover:border-accent-text'
                      }`}
                    >
                      {filter.name}
                    </Link>
                  )
                })}
              </div>

              {data.childFilters.length > 0 ? (
                <div
                  data-testid="course-subfilter-nav"
                  className="flex flex-wrap items-center gap-2"
                  role="navigation"
                  aria-label="Lọc theo phân nhóm con"
                >
                  {data.activeRootTermName && data.activeRootTermHref ? (
                    <Link
                      href={data.activeRootTermHref}
                      className={`inline-flex min-h-[44px] items-center rounded-chip border px-3.5 text-xs font-bold transition-colors ${
                        data.activeTermName === data.activeRootTermName
                          ? 'border-text bg-text text-bg'
                          : 'border-border bg-surface text-muted hover:border-accent-text hover:text-text'
                      }`}
                    >
                      Tất cả {data.activeRootTermName}
                    </Link>
                  ) : null}
                  {data.childFilters.map((child) => (
                    <Link
                      key={child.id}
                      href={child.href}
                      className={`inline-flex min-h-[44px] items-center rounded-chip border px-3.5 text-xs font-bold transition-colors ${
                        child.active
                          ? 'border-text bg-text text-bg'
                          : 'border-border bg-surface text-muted hover:border-accent-text hover:text-text'
                      }`}
                    >
                      {child.name}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </Container>
      </section>

      <section className="bg-surface py-10 sm:py-14">
        <Container>
          <CoursesFilterBar
            resultCount={data.courses.length}
            activeVocabKey={data.activeVocabKey}
            activeTermSlug={data.activeTermSlug}
            activeLocationSlug={data.activeLocationSlug}
            activeLevel={data.activeLevel}
            activeSort={data.activeSort}
            hasAnyActiveFilter={data.hasAnyActiveFilter}
            clearFiltersHref={data.clearFiltersHref}
            locationOptions={data.locationOptions}
            levelOptions={data.levelOptions}
            sortOptions={data.sortOptions}
          />

          {data.courses.length === 0 ? (
            <div
              data-testid="courses-empty-state"
              className="rounded-card border border-border bg-bg p-8 text-center"
            >
              <p className="text-base font-bold text-text">
                Chưa có khóa học nào phù hợp bộ lọc hiện tại.
              </p>
              <p className="mt-2 text-sm text-muted">
                Vui lòng chọn điều kiện khác hoặc xóa bộ lọc để xem toàn bộ chương trình đào tạo.
              </p>
              <div className="mt-5">
                <Button
                  variant="secondary"
                  size="sm"
                  href={data.clearFiltersHref}
                  ariaLabel="Xóa bộ lọc và xem tất cả khóa học"
                >
                  Xóa bộ lọc
                </Button>
              </div>
            </div>
          ) : (
            <div
              data-testid="courses-grid"
              className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
            >
              {data.courses.map((course, index) => (
                <article
                  key={course.id}
                  data-testid="course-catalog-card"
                  className="flex flex-col overflow-hidden rounded-card border border-border bg-bg"
                >
                  <Link
                    href={course.href}
                    className="relative block aspect-[16/10] w-full overflow-hidden bg-surface"
                  >
                    {course.heroImage ? (
                      <Image
                        src={course.heroImage.url}
                        alt={course.heroImage.alt || course.title}
                        fill
                        loading={index === 0 ? 'eager' : undefined}
                        fetchPriority={index === 0 ? 'high' : undefined}
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        className="object-cover transition-transform duration-300 hover:scale-[1.02]"
                      />
                    ) : (
                      <MediaPlaceholder
                        alt={course.title}
                        aspectClassName="aspect-[16/10] w-full"
                        compact
                      />
                    )}
                  </Link>

                  <div className="flex flex-1 flex-col gap-3 p-5">
                    {course.terms.length > 0 || course.learningModeLabel ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {course.terms.slice(0, 2).map((term) => (
                          <Link
                            key={term.id}
                            href={term.href}
                            className="inline-flex h-6 items-center rounded-chip border border-border bg-surface px-2.5 text-xs font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text"
                          >
                            {term.name}
                          </Link>
                        ))}
                        {course.learningModeLabel ? (
                          <span className="inline-flex h-6 items-center rounded-chip border border-border bg-surface px-2.5 text-xs font-semibold text-muted">
                            {course.learningModeLabel}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <h2 className="line-clamp-2 text-lg font-extrabold leading-snug text-text">
                      <Link href={course.href} className="transition-colors hover:text-accent-text">
                        {course.title}
                      </Link>
                    </h2>

                    {course.summary ? (
                      <p className="line-clamp-3 text-sm leading-relaxed text-muted">
                        {course.summary}
                      </p>
                    ) : null}

                    {course.openClassCount > 0 && course.earliestStartDayMonth ? (
                      <p
                        data-testid="course-card-schedule-summary"
                        className="text-xs font-bold text-accent-text"
                      >
                        Đang mở {course.openClassCount} lớp · Khai giảng{' '}
                        {course.earliestStartDayMonth}
                      </p>
                    ) : course.hasDisplayedClasses && course.earliestStartDayMonth ? (
                      <p
                        data-testid="course-card-schedule-summary"
                        className="text-xs font-semibold text-muted"
                      >
                        Khai giảng {course.earliestStartDayMonth}
                      </p>
                    ) : null}

                    <div className="mt-auto space-y-3 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {course.hasDisplayedClasses ? (
                          <>
                            <span
                              data-testid="course-card-price"
                              className="text-base font-extrabold text-text"
                            >
                              {course.priceLabel}
                            </span>
                            {course.badgeState ? (
                              <ClassStatusBadge
                                status={course.badgeState.status}
                                seatsLeft={course.badgeState.seatsLeft}
                                postponed={course.badgeState.postponed}
                              />
                            ) : null}
                          </>
                        ) : course.acceptsWaitlist ? (
                          <span data-testid="course-card-price">
                            <ClassStatusBadge status="waitlist" />
                          </span>
                        ) : (
                          <span
                            data-testid="course-card-price"
                            className="text-base font-extrabold text-text"
                          >
                            {course.priceLabel}
                          </span>
                        )}
                      </div>

                      <Button variant="primary" size="sm" href={course.href} className="w-full">
                        Xem chi tiết
                      </Button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  )
}
