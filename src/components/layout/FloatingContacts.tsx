'use client'

import { useRouter } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import type { FloatingContactsProps } from '@/lib/layout-props'

export const OPEN_COURSE_REGISTRATION_EVENT = 'bay:open-course-registration'

export interface OpenCourseRegistrationEventDetail {
  handled: boolean
}

/**
 * UX-01 / UX-09:
 * - Desktop (`md+`): compact single circular toggle button at bottom-right that expands to reveal
 *   Zalo + Call options without obscuring page content, sticky tuition cards, or footer links.
 * - Mobile (`< 768px`): fixed bottom bar with up to 4 buttons (icon + label):
 *   Zalo, Gọi, Fanpage (each hidden if unconfigured in `site-settings`), and contextual
 *   Đăng ký/Tư vấn. Supports iPhone safe-area inset and >= 44px tap targets.
 */
export function FloatingContacts({
  zaloUrl,
  hotline,
  hotlineHref,
  fanpageUrl,
}: FloatingContactsProps) {
  const router = useRouter()
  const [desktopOpen, setDesktopOpen] = useState(false)
  const desktopContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!desktopOpen) {
      return
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setDesktopOpen(false)
      }
    }

    function handlePointerDown(event: PointerEvent) {
      const container = desktopContainerRef.current
      if (container && event.target instanceof Node && !container.contains(event.target)) {
        setDesktopOpen(false)
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('pointerdown', handlePointerDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('pointerdown', handlePointerDown)
    }
  }, [desktopOpen])

  function handleRegisterClick() {
    if (typeof window !== 'undefined') {
      const detail: OpenCourseRegistrationEventDetail = { handled: false }
      window.dispatchEvent(new CustomEvent(OPEN_COURSE_REGISTRATION_EVENT, { detail }))
      if (detail.handled) {
        return
      }

      const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const earlySignupTarget =
        document.querySelector('[data-testid="course-early-signup"]') ??
        document.getElementById('lich-khai-giang')
      if (earlySignupTarget) {
        earlySignupTarget.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'start',
        })
        return
      }
    }

    router.push('/courses/')
  }

  const hasDesktopFloating = Boolean(zaloUrl || hotlineHref)

  return (
    <aside
      data-testid="floating-contacts"
      aria-label="Liên hệ nhanh"
      className="fixed inset-x-0 bottom-0 z-40 md:inset-x-auto md:bottom-6 md:right-4"
    >
      {/* Desktop (>= 768px): compact circular FAB opening Zalo + Call choices */}
      {hasDesktopFloating ? (
        <div
          ref={desktopContainerRef}
          data-testid="floating-contacts-desktop"
          className="hidden flex-col items-end gap-2.5 md:flex"
        >
          {desktopOpen ? (
            <div
              id="floating-contacts-menu"
              data-testid="floating-contacts-menu"
              className="flex flex-col items-end gap-2"
            >
              {zaloUrl ? (
                <a
                  href={zaloUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Nhắn Zalo tư vấn"
                  onClick={() => setDesktopOpen(false)}
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-chip bg-zalo px-4 text-xs font-extrabold text-zalo-on shadow-lg transition-opacity hover:opacity-95"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0"
                  >
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                  </svg>
                  <span>Zalo</span>
                </a>
              ) : null}

              {hotlineHref ? (
                <a
                  href={hotlineHref}
                  aria-label={hotline ? `Gọi hotline ${hotline}` : 'Gọi hotline tư vấn'}
                  onClick={() => setDesktopOpen(false)}
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-chip border border-border bg-bg px-4 text-xs font-extrabold text-text shadow-lg transition-colors hover:border-accent-text hover:text-accent-text"
                >
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-4 w-4 shrink-0 text-accent-text"
                  >
                    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                  </svg>
                  <span>Gọi</span>
                </a>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            data-testid="floating-contacts-toggle"
            aria-expanded={desktopOpen}
            aria-controls="floating-contacts-menu"
            aria-label={desktopOpen ? 'Đóng liên hệ nhanh' : 'Mở liên hệ nhanh Zalo và Hotline'}
            onClick={() => setDesktopOpen((prev) => !prev)}
            className="grid h-12 w-12 place-items-center rounded-chip bg-accent text-accent-on shadow-lg transition-opacity hover:opacity-95 active:opacity-90"
          >
            {desktopOpen ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
              >
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
              </svg>
            )}
          </button>
        </div>
      ) : null}

      {/* Mobile (< 768px): fixed bottom contact bar with safe-area padding */}
      <nav
        data-testid="mobile-contact-bar"
        aria-label="Thanh liên hệ nhanh trên di động"
        className="w-full border-t border-border bg-bg/95 pb-[env(safe-area-inset-bottom)] shadow-lg backdrop-blur-md md:hidden"
      >
        <div className="mx-auto flex max-w-screen-sm items-stretch gap-1 px-2 py-1.5">
          {zaloUrl ? (
            <a
              href={zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="mobile-bar-zalo"
              aria-label="Nhắn Zalo tư vấn"
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-btn px-1 text-[11px] font-bold text-text transition-colors hover:bg-surface"
            >
              <span
                aria-hidden="true"
                className="grid h-6 w-6 place-items-center rounded-full bg-zalo text-zalo-on"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-3.5 w-3.5"
                >
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                </svg>
              </span>
              <span>Zalo</span>
            </a>
          ) : null}

          {hotlineHref ? (
            <a
              href={hotlineHref}
              data-testid="mobile-bar-call"
              aria-label={hotline ? `Gọi hotline ${hotline}` : 'Gọi hotline tư vấn'}
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-btn px-1 text-[11px] font-bold text-text transition-colors hover:bg-surface"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5 text-accent-text"
              >
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
              <span>Gọi</span>
            </a>
          ) : null}

          {fanpageUrl ? (
            <a
              href={fanpageUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="mobile-bar-fanpage"
              aria-label="Mở Fanpage Facebook"
              className="flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-btn px-1 text-[11px] font-bold text-text transition-colors hover:bg-surface"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5 text-text"
              >
                <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
              </svg>
              <span>Fanpage</span>
            </a>
          ) : null}

          <button
            type="button"
            onClick={handleRegisterClick}
            data-testid="mobile-bar-register"
            aria-label="Đăng ký khóa học hoặc nhận tư vấn"
            className="flex min-h-[48px] flex-[1.2] flex-col items-center justify-center gap-0.5 rounded-btn bg-accent px-2 text-[11px] font-extrabold text-accent-on transition-opacity hover:opacity-95 active:opacity-90"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5"
            >
              <path d="M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" />
            </svg>
            <span>Đăng ký</span>
          </button>
        </div>
      </nav>
    </aside>
  )
}
