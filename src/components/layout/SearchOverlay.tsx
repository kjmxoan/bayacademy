'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  buildSearchHref,
  SEARCH_MAX_QUERY_LENGTH,
  SEARCH_SUGGEST_MIN_LENGTH,
  type SearchSuggestionItem,
} from '@/lib/search-client'

const SEARCH_DEBOUNCE_MS = 250

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      element.getClientRects().length > 0 &&
      element.getAttribute('aria-hidden') !== 'true' &&
      !element.hasAttribute('disabled'),
  )
}

export interface SearchOverlayProps {
  open: boolean
  onClose: () => void
  returnFocusRef?: React.RefObject<HTMLElement | null>
}

/**
 * Full-screen dark BAY Return Home search overlay (UI-05):
 * - Portaled to `document.body`, locks body scroll while open, traps Tab focus, closes on Escape,
 *   auto-focuses input on open and restores focus to trigger button on close.
 * - Debounces `>= 2` char queries by 250ms against read-only `GET /api/search/suggest?q=` (max 6).
 * - Full keyboard navigation: ArrowDown/ArrowUp across suggestions, Enter to open suggestion or `/search/?q=`.
 */
export function SearchOverlay({ open, onClose, returnFocusRef }: SearchOverlayProps) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([])
  const [activeIndex, setActiveIndex] = useState(-1)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)

  const overlayRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const wasOpenRef = useRef(false)

  const resetSearchState = useCallback(() => {
    setQuery('')
    setSuggestions([])
    setActiveIndex(-1)
    setLoading(false)
    setErrorMessage(null)
    setHasSearched(false)
  }, [])

  const closeOverlay = useCallback(() => {
    resetSearchState()
    onClose()
  }, [onClose, resetSearchState])

  // Manage scroll lock, focus-on-open, focus-trap, Escape close, and focus restoration
  useEffect(() => {
    if (!open) {
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        returnFocusRef?.current?.focus()
      }
      return
    }

    wasOpenRef.current = true
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    inputRef.current?.focus()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeOverlay()
        return
      }

      if (event.key !== 'Tab') {
        return
      }

      const container = overlayRef.current
      if (!container) {
        return
      }

      const focusables = getFocusableElements(container)
      if (focusables.length === 0) {
        event.preventDefault()
        container.focus()
        return
      }

      const first = focusables[0]!
      const last = focusables[focusables.length - 1]!
      const active = document.activeElement as HTMLElement | null

      if (event.shiftKey) {
        if (!active || active === first || !container.contains(active)) {
          event.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !container.contains(active)) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
    }
  }, [open, closeOverlay, returnFocusRef])

  // Debounced live suggestions (`>= 2` chars, 250ms debounce, AbortController cleanup)
  useEffect(() => {
    if (!open) {
      return
    }

    const trimmed = query.replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX_QUERY_LENGTH)
    if (trimmed.length < SEARCH_SUGGEST_MIN_LENGTH) {
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setErrorMessage(null)
      try {
        const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(trimmed)}`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })

        if (res.status === 429) {
          setSuggestions([])
          setActiveIndex(-1)
          setHasSearched(true)
          setErrorMessage('Bạn tìm kiếm quá nhanh. Vui lòng thử lại sau ít giây.')
          return
        }

        if (!res.ok) {
          setSuggestions([])
          setActiveIndex(-1)
          setHasSearched(true)
          return
        }

        const data = (await res.json()) as { suggestions?: SearchSuggestionItem[] }
        const list = Array.isArray(data.suggestions) ? data.suggestions.slice(0, 6) : []
        setSuggestions(list)
        setActiveIndex(-1)
        setHasSearched(true)
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          setSuggestions([])
          setActiveIndex(-1)
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    }, SEARCH_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [open, query])

  if (!open || typeof document === 'undefined') {
    return null
  }

  const trimmedQuery = query.replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX_QUERY_LENGTH)
  const isShortQuery = trimmedQuery.length < SEARCH_SUGGEST_MIN_LENGTH
  const visibleSuggestions = isShortQuery ? [] : suggestions
  const visibleLoading = isShortQuery ? false : loading
  const visibleError = isShortQuery ? null : errorMessage
  const visibleHasSearched = isShortQuery ? false : hasSearched
  const visibleActiveIndex =
    activeIndex >= 0 && activeIndex < visibleSuggestions.length ? activeIndex : -1
  const fullSearchHref = buildSearchHref({ q: trimmedQuery })

  const navigateAndClose = (href: string) => {
    closeOverlay()
    router.push(href)
  }

  const handleQueryChange = (nextValue: string) => {
    setQuery(nextValue)
    setActiveIndex(-1)
    const nextTrimmed = nextValue.replace(/\s+/g, ' ').trim().slice(0, SEARCH_MAX_QUERY_LENGTH)
    if (nextTrimmed.length < SEARCH_SUGGEST_MIN_LENGTH) {
      setSuggestions([])
      setLoading(false)
      setErrorMessage(null)
      setHasSearched(false)
    }
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (visibleActiveIndex >= 0 && visibleSuggestions[visibleActiveIndex]) {
      navigateAndClose(visibleSuggestions[visibleActiveIndex].href)
      return
    }
    if (trimmedQuery) {
      navigateAndClose(fullSearchHref)
    } else {
      navigateAndClose('/search/')
    }
  }

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (visibleSuggestions.length > 0) {
        event.preventDefault()
        setActiveIndex((prev) => (prev + 1) % visibleSuggestions.length)
      }
      return
    }

    if (event.key === 'ArrowUp') {
      if (visibleSuggestions.length > 0) {
        event.preventDefault()
        setActiveIndex((prev) => (prev <= 0 ? visibleSuggestions.length - 1 : prev - 1))
      }
      return
    }

    if (event.key === 'Enter') {
      event.preventDefault()
      if (visibleActiveIndex >= 0 && visibleSuggestions[visibleActiveIndex]) {
        navigateAndClose(visibleSuggestions[visibleActiveIndex].href)
        return
      }
      if (trimmedQuery) {
        navigateAndClose(fullSearchHref)
      } else {
        navigateAndClose('/search/')
      }
    }
  }

  return createPortal(
    <div
      ref={overlayRef}
      id="site-search-overlay"
      data-testid="search-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm kiếm toàn trang"
      tabIndex={-1}
      data-theme="dark"
      className="bay-search-overlay"
    >
      <div className="mx-auto flex h-full w-full max-w-[920px] flex-col px-4 pb-8 pt-6 sm:px-6 sm:pt-10">
        <div className="flex items-center justify-between gap-4 border-b border-border pb-4">
          <p className="bay-mono-tag uppercase">BAY ACADEMY / TÌM KIẾM</p>
          <button
            type="button"
            data-testid="search-overlay-close"
            onClick={closeOverlay}
            aria-label="Đóng tìm kiếm"
            className="legacy-mobile-close"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M6 18 18 6" />
            </svg>
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          role="search"
          data-testid="search-overlay-form"
          className="mt-8 sm:mt-12"
        >
          <label htmlFor="site-search-overlay-input" className="sr-only">
            Nhập từ khóa tìm kiếm trên BAY Academy
          </label>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex flex-1 items-center border-b-2 border-border-strong pb-2 focus-within:border-accent">
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="mr-3 shrink-0 text-muted"
              >
                <path d="M15.5 14h-.79l-.28-.27C15.41 12.59 16 11.11 16 9.5 16 5.91 13.09 3 9.5 3S3 5.91 3 9.5 5.91 16 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z" />
              </svg>
              <input
                ref={inputRef}
                id="site-search-overlay-input"
                data-testid="search-overlay-input"
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={visibleSuggestions.length > 0}
                aria-controls="search-overlay-listbox"
                aria-activedescendant={
                  visibleActiveIndex >= 0 ? `search-suggestion-${visibleActiveIndex}` : undefined
                }
                value={query}
                maxLength={SEARCH_MAX_QUERY_LENGTH}
                onChange={(event) => {
                  handleQueryChange(event.target.value)
                }}
                onKeyDown={handleInputKeyDown}
                placeholder="Tìm khóa học, bài viết, dự án..."
                autoComplete="off"
                className="w-full min-w-0 bg-transparent font-heading text-2xl font-bold text-text placeholder:text-muted focus:outline-none sm:text-4xl"
              />
              {query.length > 0 ? (
                <button
                  type="button"
                  aria-label="Xóa từ khóa"
                  onClick={() => {
                    resetSearchState()
                    inputRef.current?.focus()
                  }}
                  className="ml-2 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] text-muted transition-colors hover:text-text"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path d="m6 6 12 12M6 18 18 6" />
                  </svg>
                </button>
              ) : null}
            </div>

            <button
              type="submit"
              data-testid="search-overlay-submit"
              className="bay-btn-primary inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-btn px-6 text-sm font-semibold transition-colors"
            >
              Tìm kiếm
            </button>
          </div>
        </form>

        <div className="mt-6 flex-1 overflow-y-auto">
          {visibleError ? (
            <p
              role="alert"
              data-testid="search-overlay-error"
              className="rounded-[2px] border border-border bg-surface px-4 py-3 text-sm text-text"
            >
              {visibleError}
            </p>
          ) : null}

          {!visibleError && isShortQuery ? (
            <p className="font-mono text-xs text-muted">
              Nhập tối thiểu 2 ký tự để xem gợi ý nhanh · Nhấn Enter để tìm toàn trang · Esc để
              đóng.
            </p>
          ) : null}

          {visibleLoading ? (
            <p className="mt-3 font-mono text-xs uppercase tracking-wider text-muted">
              Đang tìm gợi ý...
            </p>
          ) : null}

          {!visibleLoading && visibleSuggestions.length > 0 ? (
            <div className="space-y-3">
              <p className="font-mono text-xs uppercase tracking-wider text-muted">
                Gợi ý nhanh ({visibleSuggestions.length})
              </p>
              <ul
                id="search-overlay-listbox"
                role="listbox"
                aria-label="Gợi ý tìm kiếm"
                data-testid="search-overlay-suggestions"
                className="divide-y divide-border border border-border bg-surface"
              >
                {visibleSuggestions.map((item, idx) => {
                  const isActive = idx === visibleActiveIndex
                  return (
                    <li
                      key={`${item.type}-${item.href}`}
                      id={`search-suggestion-${idx}`}
                      role="option"
                      aria-selected={isActive}
                      data-active={isActive ? 'true' : undefined}
                      onMouseEnter={() => setActiveIndex(idx)}
                      className={isActive ? 'bg-card' : undefined}
                    >
                      <Link
                        href={item.href}
                        onClick={closeOverlay}
                        className={`flex min-h-[52px] items-center justify-between gap-4 border-l-2 px-4 py-3 transition-colors ${
                          isActive
                            ? 'border-accent text-text'
                            : 'border-transparent text-text hover:border-accent hover:bg-card'
                        }`}
                      >
                        <div className="min-w-0">
                          <span className="bay-mono-tag block uppercase">{item.typeLabel}</span>
                          <span className="mt-0.5 block truncate text-base font-semibold text-text">
                            {item.title}
                          </span>
                        </div>
                        <span aria-hidden="true" className="shrink-0 font-mono text-sm text-muted">
                          →
                        </span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}

          {!visibleLoading &&
          !visibleError &&
          visibleHasSearched &&
          !isShortQuery &&
          visibleSuggestions.length === 0 ? (
            <p
              data-testid="search-overlay-no-suggestions"
              className="mt-3 rounded-[2px] border border-border bg-surface px-4 py-4 text-sm text-muted"
            >
              Chưa có gợi ý khớp trực tiếp cho “{trimmedQuery}”. Nhấn Enter để mở trang tìm kiếm đầy
              đủ.
            </p>
          ) : null}

          {trimmedQuery.length > 0 ? (
            <div className="mt-5 border-t border-border pt-4">
              <Link
                href={fullSearchHref}
                data-testid="search-overlay-view-all"
                onClick={closeOverlay}
                className="inline-flex min-h-[44px] items-center font-mono text-xs font-semibold uppercase tracking-wider text-text transition-opacity hover:opacity-80"
              >
                Xem tất cả kết quả cho “{trimmedQuery}” →
              </Link>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  )
}
