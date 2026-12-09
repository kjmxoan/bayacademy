'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useRef } from 'react'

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
 * UX-01 #5: Progressive filter & sort toolbar for `/courses/` (Location, Level, Sort + count + clear).
 * - Wrapped in `<form method="get" action="/courses/">` with `<noscript>` submit fallback so
 *   filtering still works without JS.
 * - Uses uncontrolled `defaultValue` (keyed by active server params) + post-hydration ref sync
 *   so selections made before React finishes hydrating are preserved and immediately navigated.
 * - Uses strict whitelisted query params via `buildCoursesFilterHref`, >= 44px tap targets,
 *   and zero horizontal overflow on 375px viewports.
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
  const locationSelectRef = useRef<HTMLSelectElement | null>(null)
  const levelSelectRef = useRef<HTMLSelectElement | null>(null)
  const sortSelectRef = useRef<HTMLSelectElement | null>(null)

  const filterSyncKey = `${activeVocabKey ?? ''}:${activeTermSlug ?? ''}:${activeLocationSlug ?? ''}:${activeLevel ?? ''}:${activeSort}`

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

  // If a user or automated browser changed a <select> before React finished hydrating,
  // honor that DOM value immediately on mount instead of losing the interaction.
  useEffect(() => {
    const domLocation = locationSelectRef.current?.value ?? ''
    const domLevel = levelSelectRef.current?.value ?? ''
    const domSort = sortSelectRef.current?.value ?? activeSort

    const expectedLocation = activeLocationSlug ?? ''
    const expectedLevel = activeLevel ?? ''

    if (domLocation !== expectedLocation || domLevel !== expectedLevel || domSort !== activeSort) {
      const nextHref = buildCoursesFilterHref({
        vocabKey: activeVocabKey,
        termSlug: activeTermSlug,
        locationSlug: domLocation || null,
        level: (domLevel || null) as CourseLevelValue | null,
        sort: domSort as CourseSortKey,
      })
      router.push(nextHref)
    }
  }, [activeLevel, activeLocationSlug, activeSort, activeTermSlug, activeVocabKey, router])

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const locationSlug = String(formData.get('dia-diem') ?? '').trim() || null
    const level = (String(formData.get('trinh-do') ?? '').trim() || null) as CourseLevelValue | null
    const sort = (String(formData.get('sap-xep') ?? '').trim() || 'noi-bat') as CourseSortKey
    navigateWithUpdate({ locationSlug, level, sort })
  }

  const selectClass =
    'min-h-[44px] w-full rounded-btn border border-border bg-bg px-3 text-sm font-semibold text-text transition-colors hover:border-accent-text sm:w-auto sm:min-w-[168px]'

  return (
    <form
      key={filterSyncKey}
      method="get"
      action="/courses/"
      onSubmit={handleFormSubmit}
      data-testid="courses-toolbar"
      className="mb-6 flex flex-col gap-3 rounded-card border border-border bg-bg p-4 lg:flex-row lg:items-center lg:justify-between"
    >
      {activeVocabKey && activeTermSlug ? (
        <input type="hidden" name={activeVocabKey} value={activeTermSlug} />
      ) : null}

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
              ref={locationSelectRef}
              name="dia-diem"
              aria-label="Lọc khóa học theo địa điểm"
              data-testid="courses-filter-location"
              defaultValue={activeLocationSlug ?? ''}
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
            ref={levelSelectRef}
            name="trinh-do"
            aria-label="Lọc khóa học theo trình độ"
            data-testid="courses-filter-level"
            defaultValue={activeLevel ?? ''}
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
            ref={sortSelectRef}
            name="sap-xep"
            aria-label="Sắp xếp danh sách khóa học"
            data-testid="courses-sort-select"
            defaultValue={activeSort}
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

        <noscript>
          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center justify-center rounded-btn bg-accent px-4 text-sm font-bold text-accent-on"
          >
            Áp dụng bộ lọc
          </button>
        </noscript>
      </div>
    </form>
  )
}
