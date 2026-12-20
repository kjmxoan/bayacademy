import type { Metadata } from 'next'
import React from 'react'

import { Button, Container } from '@/components/ui'
import { SEARCH_MAX_QUERY_LENGTH } from '@/lib/search-props'

export const metadata: Metadata = {
  title: '404 — Mất tín hiệu',
  robots: {
    index: false,
    follow: false,
  },
}

/**
 * UI-08 "Signal Lost" 404 page:
 * - Dark FPV goggle signal-loss aesthetic with subtle CSS static noise + scanlines (halted under reduced-motion).
 * - Decorative FPV OSD corners (`aria-hidden="true"`, `pointer-events-none`) + HUD `SIGNAL LOST · RTH`.
 * - Error code `404` in JetBrains Mono, heading `Mất tín hiệu` in Chakra Petch.
 * - Primary CTA "Về điểm xuất phát" (`/`), secondary CTA "Xem khóa học" (`/courses/`), and `/search/` form.
 * - Shares site header/footer via `(site)/layout.tsx`, returns HTTP 404 + `noindex`, WCAG AA compliant.
 */
export default function SiteNotFoundPage() {
  return (
    <section
      data-testid="not-found-page"
      data-theme="dark"
      data-surface-tone="dark"
      className="bay-section-dark bay-signal-lost relative isolate flex min-h-[max(600px,calc(100svh-120px))] flex-col justify-center overflow-hidden pb-20 text-text sm:pb-24"
    >
      {/* Decorative FPV signal-loss backdrop: subtle ember glow, CRT scanlines, static noise grain */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] select-none overflow-hidden"
      >
        <div className="bay-signal-lost-glow absolute inset-0" />
        <div className="bay-signal-lost-scanlines absolute inset-0" />
        <div data-testid="not-found-noise" className="bay-signal-lost-noise absolute -inset-12" />
        <div className="bay-signal-lost-scanbeam absolute inset-x-0 top-0 h-24" />
      </div>

      {/* Decorative FPV OSD corner telemetry frame matching HeroFpvHud */}
      <div
        aria-hidden="true"
        data-testid="not-found-hud-frame"
        className="bay-fpv-hud pointer-events-none absolute inset-0 z-[2] select-none overflow-hidden"
      >
        <div className="bay-fpv-corner-tl absolute left-4 top-[calc(var(--header-height)+18px)] flex flex-col gap-1 pl-3 pt-2 sm:left-8">
          <div className="flex items-center gap-2 font-bold">
            <span className="bay-signal-lost-dot" />
            <span>RX LOSS · RTH</span>
          </div>
          <span className="opacity-75">NO CARRIER</span>
        </div>

        <div className="bay-fpv-corner-tr absolute right-4 top-[calc(var(--header-height)+18px)] flex items-center gap-3 pr-3 pt-2 sm:right-8">
          <span className="font-bold">RSSI -- dBm</span>
          <svg
            width="20"
            height="14"
            viewBox="0 0 20 14"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            focusable="false"
            className="opacity-70"
          >
            <rect x="1" y="10" width="3" height="3" fill="currentColor" opacity="0.3" />
            <rect x="6" y="7" width="3" height="6" fill="currentColor" opacity="0.3" />
            <rect x="11" y="4" width="3" height="9" fill="currentColor" opacity="0.3" />
            <rect x="16" y="1" width="3" height="12" fill="currentColor" opacity="0.3" />
            <line x1="1" y1="13" x2="19" y2="1" stroke="var(--accent)" strokeWidth="1.5" />
          </svg>
        </div>

        <div className="bay-fpv-corner-bl absolute bottom-5 left-4 hidden items-center gap-2 pb-1.5 pl-3 opacity-80 min-[700px]:flex sm:left-8">
          <span>FAILSAFE: RETURN TO HOME</span>
        </div>

        <div className="bay-fpv-corner-br absolute bottom-5 right-24 hidden items-center gap-2 pb-1.5 pr-3 opacity-80 min-[700px]:flex sm:right-28">
          <span>5.8GHZ · CH 04</span>
        </div>
      </div>

      {/* Main Signal Lost content */}
      <Container className="relative z-10 py-10 sm:py-14">
        <div className="mx-auto max-w-2xl text-center">
          <p
            data-testid="not-found-hud"
            className="bay-mono-tag inline-flex items-center gap-2.5 rounded-card border border-border bg-card/80 px-3.5 py-1.5 uppercase tracking-[0.14em]"
          >
            <span aria-hidden="true" className="bay-signal-lost-dot" />
            <span>SIGNAL LOST · RTH</span>
          </p>

          <p
            data-testid="not-found-code"
            className="mt-6 font-mono text-[clamp(76px,15vw,136px)] font-medium leading-none tracking-[0.06em] text-text tabular-nums"
          >
            404
          </p>

          <div aria-hidden="true" className="mx-auto mt-4 h-[2px] w-16 bg-accent" />

          <h1 className="mt-6 font-heading text-[clamp(32px,4.8vw,54px)] font-bold leading-[1.08] tracking-tight text-text">
            Mất tín hiệu
          </h1>

          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
            Tọa độ bạn tìm không tồn tại hoặc đường dẫn đã được di chuyển. Chọn điểm quay về bên
            dưới hoặc tìm nhanh khóa học và tài liệu tại BAY Academy.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button variant="primary" size="md" href="/">
              <span>Về điểm xuất phát</span>
              <span aria-hidden="true">→</span>
            </Button>
            <Button variant="secondary" size="md" href="/courses/">
              Xem khóa học
            </Button>
          </div>

          <form
            action="/search/"
            method="get"
            role="search"
            data-testid="not-found-search-form"
            className="mx-auto mt-8 flex max-w-lg flex-col gap-2.5 sm:flex-row sm:items-center"
          >
            <label htmlFor="not-found-search-input" className="sr-only">
              Tìm kiếm khóa học, bài viết hoặc dự án
            </label>
            <input
              id="not-found-search-input"
              data-testid="not-found-search-input"
              type="search"
              name="q"
              maxLength={SEARCH_MAX_QUERY_LENGTH}
              placeholder="Tìm khóa học UAV, Flycam, FPV..."
              className="min-h-[48px] flex-1 rounded-[2px] border border-border-strong bg-surface px-4 text-base text-text placeholder:text-muted focus:border-accent"
            />
            <button
              type="submit"
              data-testid="not-found-search-submit"
              className="bay-btn-secondary inline-flex min-h-[48px] items-center justify-center rounded-btn px-5 text-sm font-semibold transition-colors"
            >
              Tìm kiếm
            </button>
          </form>
        </div>
      </Container>
    </section>
  )
}
