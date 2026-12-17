import type { Metadata } from 'next'
import Link from 'next/link'
import React from 'react'

import { CourseCard } from '@/components/course/CourseCard'
import {
  type ListingBreadcrumbItem,
  type ListingExtraSelectConfig,
  ListingPage,
} from '@/components/listing'
import { loadCoursesListData } from '@/lib/courses-list-data'
import { buildListingCanonicalUrl, shouldNoindexListingPage } from '@/lib/listing-query'
import { buildPublicPageMetadata } from '@/lib/seo'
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

  const pageTitle = data.activeTermName ? `Khóa học ${data.activeTermName}` : 'Chương trình đào tạo'
  const summary =
    data.activeTermDescription ||
    `Danh sách các khóa học đào tạo bài bản từ cơ bản đến chuyên sâu tại ${siteSeo.siteName}.`

  const canonicalUrl = buildListingCanonicalUrl({
    pathname: '/courses/',
    term: data.validActiveTermSlug,
    page: data.pagination.currentPage,
  })
  const noindex = shouldNoindexListingPage({
    searchParams,
    validTermSlug: data.validActiveTermSlug,
  })

  return buildPublicPageMetadata({
    pageTitle,
    summary,
    pathname: '/courses/',
    canonicalUrl,
    siteSeo,
    ogType: 'website',
    noindex,
    nofollow: false,
  })
}

export default async function CoursesListPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadCoursesListData(searchParams)

  const breadcrumbs: ListingBreadcrumbItem[] = [
    { label: 'Trang chủ', href: '/' },
    data.activeTermName
      ? { label: 'Khóa học', href: '/courses/' }
      : { label: 'Khóa học' },
    ...(data.activeTermName ? [{ label: data.activeTermName }] : []),
  ]

  const extraSelects: ListingExtraSelectConfig[] = [
    ...(data.locationOptions.length > 0
      ? [
          {
            name: 'dia-diem',
            label: 'Địa điểm',
            ariaLabel: 'Lọc khóa học theo địa điểm',
            testId: 'courses-filter-location',
            value: data.activeLocationSlug,
            emptyOptionLabel: 'Tất cả địa điểm',
            options: data.locationOptions.map((loc) => ({ value: loc.slug, label: loc.label })),
            autoSubmitOnChange: true,
          },
        ]
      : []),
    {
      name: 'trinh-do',
      label: 'Trình độ',
      ariaLabel: 'Lọc khóa học theo trình độ',
      testId: 'courses-filter-level',
      value: data.activeLevel,
      emptyOptionLabel: 'Tất cả trình độ',
      options: data.levelOptions.map((opt) => ({ value: opt.value, label: opt.label })),
      autoSubmitOnChange: true,
    },
    {
      name: 'sap-xep',
      label: 'Sắp xếp',
      ariaLabel: 'Sắp xếp danh sách khóa học',
      testId: 'courses-sort-select',
      value: data.activeSort,
      defaultValue: 'noi-bat',
      options: data.sortOptions.map((opt) => ({ value: opt.value, label: opt.label })),
      autoSubmitOnChange: true,
    },
  ]

  const headerExtra =
    data.rootFilters.length > 0 ? (
      <div className="space-y-3">
        <div
          data-testid="course-filter-nav"
          className="flex flex-wrap items-center gap-2"
          role="navigation"
          aria-label="Lọc khóa học theo danh mục"
        >
          <Link
            href={data.allCategoryHref}
            className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-4 text-sm font-semibold transition-colors ${
              !data.hasFilter
                ? 'border-accent bg-accent text-accent-on'
                : 'border-border bg-transparent text-text hover:border-border-strong'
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
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-4 text-sm font-semibold transition-colors ${
                  isHighlighted
                    ? 'border-accent bg-accent text-accent-on'
                    : 'border-border bg-transparent text-text hover:border-border-strong'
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
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-3.5 text-xs font-semibold transition-colors ${
                  data.activeTermName === data.activeRootTermName
                    ? 'border-text bg-text text-bg'
                    : 'border-border bg-transparent text-muted hover:border-border-strong hover:text-text'
                }`}
              >
                Tất cả {data.activeRootTermName}
              </Link>
            ) : null}
            {data.childFilters.map((child) => (
              <Link
                key={child.id}
                href={child.href}
                className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[2px] border px-3.5 text-xs font-semibold transition-colors ${
                  child.active
                    ? 'border-text bg-text text-bg'
                    : 'border-border bg-transparent text-muted hover:border-border-strong hover:text-text'
                }`}
              >
                {child.name}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    ) : null

  return (
    <ListingPage
      eyebrow="Đào tạo bay"
      title={data.activeTermName ? `Khóa học ${data.activeTermName}` : 'Chương trình đào tạo'}
      description={
        data.activeTermDescription ||
        `Khám phá toàn bộ các chương trình đào tạo tại ${data.siteName}, chọn nhóm phù hợp mục tiêu của bạn.`
      }
      breadcrumbs={breadcrumbs}
      headerExtra={headerExtra}
      filter={{
        action: '/courses/',
        query: data.activeQuery,
        term: data.validActiveTermSlug ?? data.activeTermSlug,
        activeTermParamKey: data.activeTermParamKey ?? data.activeVocabKey ?? 'term',
        categories: data.termSelectOptions,
        categoryLabel: 'Phân loại',
        categoryAllLabel: 'Tất cả nhóm khóa học',
        searchLabel: 'Tìm kiếm',
        searchPlaceholder: 'Tìm khóa học theo tên, kỹ năng...',
        submitLabel: 'Tìm kiếm',
        clearLabel: 'Xóa lọc',
        clearHref: data.clearFiltersHref,
        hasActiveFilters: data.hasAnyActiveFilter,
        resultCountLabel: `${data.totalCount} khóa học`,
        resultCountTestId: 'courses-result-count',
        extraSelects,
      }}
      isEmpty={data.courses.length === 0}
      emptyTestId="courses-empty-state"
      emptyTitle="Chưa có khóa học nào phù hợp bộ lọc hiện tại."
      emptyDescription="Vui lòng chọn điều kiện khác hoặc xóa bộ lọc để xem toàn bộ chương trình đào tạo."
      emptyClearHref={data.clearFiltersHref}
      emptyClearLabel="Xóa bộ lọc"
      pagination={data.pagination}
      renderGrid={
        <div
          data-testid="courses-grid"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {data.courses.map((course, index) => (
            <CourseCard key={course.id} course={course} priority={index === 0} />
          ))}
        </div>
      }
    />
  )
}
