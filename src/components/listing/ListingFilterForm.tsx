'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useEffect, useRef } from 'react'

import { buildListingHref } from '@/lib/listing-query'

export interface ListingCategoryOption {
  value: string
  label: string
}

export interface ListingExtraSelectConfig {
  name: string
  label: string
  ariaLabel: string
  testId?: string
  value: string | null
  defaultValue?: string
  emptyOptionLabel?: string
  options: readonly ListingCategoryOption[]
  autoSubmitOnChange?: boolean
}

export interface ListingFilterFormProps {
  action: string
  query?: string | null
  term?: string | null
  /** Query param key preserved when extra selects auto-navigate without changing the category select. */
  activeTermParamKey?: string
  categories?: readonly ListingCategoryOption[]
  categoryLabel?: string
  categoryAllLabel?: string
  searchLabel?: string
  searchPlaceholder?: string
  submitLabel?: string
  clearLabel?: string
  clearHref: string
  hasActiveFilters: boolean
  resultCountLabel?: string | null
  resultCountTestId?: string
  extraSelects?: readonly ListingExtraSelectConfig[]
}

/**
 * Shared progressive GET filter bar for BAY Return Home list pages (UI-03):
 * - Renders on the light surface (`bay-section-light`) with search input (`q`),
 *   optional category select (`term`), primary orange/black submit button ("Tìm kiếm"),
 *   and inline clear link ("Xóa lọc") when any filter is active.
 * - Supports optional secondary selects (e.g. location/level/sort on `/courses/`) with
 *   immediate navigation on change plus pre-hydration DOM sync.
 * - Always omits empty params and resets pagination to page 1 on filter change.
 */
export function ListingFilterForm({
  action,
  query = null,
  term = null,
  activeTermParamKey = 'term',
  categories,
  categoryLabel = 'Phân loại',
  categoryAllLabel = 'Tất cả phân loại',
  searchLabel = 'Tìm kiếm',
  searchPlaceholder = 'Nhập từ khóa tìm kiếm...',
  submitLabel = 'Tìm kiếm',
  clearLabel = 'Xóa lọc',
  clearHref,
  hasActiveFilters,
  resultCountLabel = null,
  resultCountTestId = 'listing-result-count',
  extraSelects = [],
}: ListingFilterFormProps) {
  const router = useRouter()
  const formRef = useRef<HTMLFormElement | null>(null)
  const hasCategories = Array.isArray(categories) && categories.length > 0

  const extraSyncSignature = extraSelects.map((s) => `${s.name}=${s.value ?? ''}`).join('&')
  const formSyncKey = `${action}|${query ?? ''}|${term ?? ''}|${activeTermParamKey}|${extraSyncSignature}`

  function buildHrefFromDom(options?: { preferActiveTermKey?: boolean }): string {
    const formEl = formRef.current
    if (!formEl) {
      return action
    }

    const formData = new FormData(formEl)
    const nextQ = String(formData.get('q') ?? '').trim() || null
    const nextTerm = hasCategories ? String(formData.get('term') ?? '').trim() || null : null

    const termUnchanged = nextTerm !== null && nextTerm === (term ?? null)
    const termParamKey =
      options?.preferActiveTermKey && termUnchanged ? activeTermParamKey : 'term'

    const extraParams: Record<string, string | null> = {}
    for (const selectCfg of extraSelects) {
      const rawVal = String(formData.get(selectCfg.name) ?? '').trim()
      if (!rawVal || (selectCfg.defaultValue && rawVal === selectCfg.defaultValue)) {
        extraParams[selectCfg.name] = null
      } else {
        extraParams[selectCfg.name] = rawVal
      }
    }

    return buildListingHref({
      pathname: action,
      q: nextQ,
      term: nextTerm,
      termParamKey,
      extraParams,
    })
  }

  // Honor any pre-hydration selection made on auto-submitting secondary selects
  useEffect(() => {
    const formEl = formRef.current
    if (!formEl || extraSelects.length === 0) {
      return
    }
    let changed = false
    for (const selectCfg of extraSelects) {
      if (!selectCfg.autoSubmitOnChange) {
        continue
      }
      const el = formEl.elements.namedItem(selectCfg.name) as HTMLSelectElement | null
      if (!el) {
        continue
      }
      const expected = selectCfg.value ?? selectCfg.defaultValue ?? ''
      if (el.value !== expected) {
        changed = true
        break
      }
    }
    if (changed) {
      router.push(buildHrefFromDom({ preferActiveTermKey: true }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formSyncKey, router])

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    router.push(buildHrefFromDom({ preferActiveTermKey: false }))
  }

  function handleAutoSelectChange() {
    router.push(buildHrefFromDom({ preferActiveTermKey: true }))
  }

  const fieldClass =
    'min-h-[48px] w-full rounded-[2px] border border-border bg-bg px-3.5 text-sm font-medium text-text transition-colors placeholder:text-muted hover:border-border-strong'

  return (
    <form
      ref={formRef}
      key={formSyncKey}
      method="get"
      action={action}
      onSubmit={handleSubmit}
      data-testid="listing-filter-form"
      className="mb-8 space-y-4 border-b border-border pb-6"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
        <label className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="bay-mono-tag uppercase">{searchLabel}</span>
          <input
            type="search"
            name="q"
            defaultValue={query ?? ''}
            placeholder={searchPlaceholder}
            aria-label={searchLabel}
            data-testid="listing-search-input"
            className={fieldClass}
          />
        </label>

        {hasCategories ? (
          <label className="flex flex-col gap-1.5 lg:w-64 lg:shrink-0">
            <span className="bay-mono-tag uppercase">{categoryLabel}</span>
            <select
              name="term"
              defaultValue={term ?? ''}
              aria-label={categoryLabel}
              data-testid="listing-term-select"
              className={fieldClass}
            >
              <option value="">{categoryAllLabel}</option>
              {categories.map((cat) => (
                <option key={cat.value} value={cat.value}>
                  {cat.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
          <button
            type="submit"
            data-testid="listing-search-submit"
            className="bay-btn-primary inline-flex min-h-[48px] flex-1 items-center justify-center rounded-[2px] px-6 text-sm font-semibold transition-colors sm:flex-none"
          >
            {submitLabel}
          </button>

          {hasActiveFilters ? (
            <Link
              href={clearHref}
              data-testid="listing-clear-filters"
              className="bay-btn-secondary inline-flex min-h-[48px] items-center justify-center rounded-[2px] px-4 text-sm font-semibold transition-colors"
            >
              {clearLabel}
            </Link>
          ) : null}
        </div>
      </div>

      {extraSelects.length > 0 || resultCountLabel ? (
        <div className="flex flex-col gap-3 pt-1 lg:flex-row lg:items-center lg:justify-between">
          {resultCountLabel ? (
            <p
              data-testid={resultCountTestId}
              className="font-mono text-xs font-semibold uppercase tracking-wider text-text"
            >
              {resultCountLabel}
            </p>
          ) : (
            <span />
          )}

          {extraSelects.length > 0 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center">
              {extraSelects.map((selectCfg) => (
                <label
                  key={selectCfg.name}
                  className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2"
                >
                  <span className="text-xs font-semibold text-muted">{selectCfg.label}</span>
                  <select
                    name={selectCfg.name}
                    aria-label={selectCfg.ariaLabel}
                    data-testid={selectCfg.testId}
                    defaultValue={selectCfg.value ?? selectCfg.defaultValue ?? ''}
                    onChange={selectCfg.autoSubmitOnChange ? handleAutoSelectChange : undefined}
                    className="min-h-[44px] w-full rounded-[2px] border border-border bg-bg px-3 text-sm font-medium text-text transition-colors hover:border-border-strong sm:w-auto sm:min-w-[164px]"
                  >
                    {selectCfg.emptyOptionLabel ? (
                      <option value="">{selectCfg.emptyOptionLabel}</option>
                    ) : null}
                    {selectCfg.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </form>
  )
}
