'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React from 'react'

import type { CourseLevelValue } from '@/lib/course-props'
import {
  buildCoursesFilterHref,
  type CoursesCatalogLocationOption,
  type CourseSortKey,
} from '@/lib/courses-list-props'

export interface CoursesFilterBarProps {
  resultCount: number
  activeVocabKey: string | null
  activeTermSlug: string | null
  activeLocationSlug: string | null
  activeLevel: CourseLevelValue | null
  activeSort: CourseSortKey
  hasAnyActiveFilter: boolean
  clearFiltersHref: string
  locationOptions: readonly CoursesCatalogLocationOption[]
  levelOptions: ReadonlyArray<{ value: CourseLevelValue; label: string }>
  sortOptions: ReadonlyArray<{ value: CourseSortKey; label: string }>
}

/**
 * UX-01 #5: Client filter & sort controls for `/courses/` (Location, Level, Sort + count + clear).
 * Uses strict whitelisted query params via `buildCoursesFilterHref`, >= 44px tap targets, and
 * zero horizontal overflow on 375px viewports.
 */
export function CoursesFilterBar({
  resultCount,
  activeVocabKey,
  activeTermSlug,
  activeLocationSlug,
  activeLevel,
  activeSort,
  hasAnyActiveFilter,
  clearFiltersHref,
  locationOptions,
  levelOptions,
  sortOptions,
}: CoursesFilterBarProps) {
  const router = useRouter()

  function navigateWithUpdate(patch: {
    locationSlug?: string | null
    level?: CourseLevelValue | null
    sort?: CourseSortKey
  }) {
    const nextHref = buildCoursesFilterHref({
      vocabKey: activeVocabKey,
      termSlug: activeTermSlug,
      locationSlug: patch.locationSlug !== undefined ? patch.locationSlug : activeLocationSlug,
      level: patch.level !== undefined ? patch.level : activeLevel,
      sort: patch.sort !== undefined ? patch.sort : activeSort,
    })
    router.push(nextHref)
  }

  const selectClass =
    'min-h-[44px] w-full rounded-btn border border-border bg-bg px-3 text-sm font-semibold text-text transition-colors hover:border-accent-text sm:w-auto sm:min-w-[168px]'

  return (
    <div
      data-testid="courses-toolbar"
      className="mb-6 flex flex-col gap-3 rounded-card border border-border bg-bg p-4 lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-start">
        <p data-testid="courses-result-count" className="text-sm font-extrabold text-text">
          {resultCount} khóa học
        </p>

        {hasAnyActiveFilter ? (
          <Link
            href={clearFiltersHref}
            data-testid="courses-clear-filters-inline"
            aria-label="Xóa toàn bộ bộ lọc khóa học"
            className="inline-flex min-h-[44px] items-center rounded-btn px-3 text-xs font-bold text-accent-text transition-colors hover:bg-surface hover:underline"
          >
            Xóa bộ lọc
          </Link>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
        {locationOptions.length > 0 ? (
          <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
            <span className="text-xs font-bold text-muted">Địa điểm</span>
            <select
              aria-label="Lọc khóa học theo địa điểm"
              data-testid="courses-filter-location"
              value={activeLocationSlug ?? ''}
              onChange={(event) => navigateWithUpdate({ locationSlug: event.target.value || null })}
              className={selectClass}
            >
              <option value="">Tất cả địa điểm</option>
              {locationOptions.map((loc) => (
                <option key={loc.id} value={loc.slug}>
                  {loc.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
          <span className="text-xs font-bold text-muted">Trình độ</span>
          <select
            aria-label="Lọc khóa học theo trình độ"
            data-testid="courses-filter-level"
            value={activeLevel ?? ''}
            onChange={(event) =>
              navigateWithUpdate({
                level: (event.target.value || null) as CourseLevelValue | null,
              })
            }
            className={selectClass}
          >
            <option value="">Tất cả trình độ</option>
            {levelOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
          <span className="text-xs font-bold text-muted">Sắp xếp</span>
          <select
            aria-label="Sắp xếp danh sách khóa học"
            data-testid="courses-sort-select"
            value={activeSort}
            onChange={(event) => navigateWithUpdate({ sort: event.target.value as CourseSortKey })}
            className={selectClass}
          >
            {sortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}
