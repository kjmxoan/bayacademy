import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CourseCard } from '@/components/course/CourseCard'
import { CoursesFilterBar } from '@/components/course/CoursesFilterBar'
import { Button, Container } from '@/components/ui'
import { loadCoursesListData } from '@/lib/courses-list-data'
import { buildPublicPageMetadata, hasNonEmptyQueryParams } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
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
  const searchParams = await props.searchParams
  const data = await loadCoursesListData(searchParams)

  return (
    <>
      <section className="border-b border-border bg-bg py-10 text-text sm:py-14">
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
                  className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-4 text-sm font-bold transition-colors ${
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
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-4 text-sm font-bold transition-colors ${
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
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-3.5 text-xs font-bold transition-colors ${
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
                      className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-chip border px-3.5 text-xs font-bold transition-colors ${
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
                <CourseCard key={course.id} course={course} priority={index === 0} />
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  )
}
