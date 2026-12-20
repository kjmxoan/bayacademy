// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import SiteNotFoundPage, { metadata as notFoundMetadata } from '@/app/(site)/not-found'
import {
  isEligibleInternalNavigation,
  shouldRunViewTransition,
  VIEW_TRANSITION_DURATION_MS,
  VIEW_TRANSITION_MIN_VIEWPORT_PX,
} from '@/lib/view-transitions'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement('a', { href, ...rest }, children),
}))

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8')
}

describe('UI-08 — 404 "Signal Lost" page & View Transitions fly-through navigation', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('renders dark FPV "Signal Lost" 404 page with HUD, JetBrains Mono 404, Chakra Petch title, Vietnamese CTAs, /search form, and noindex metadata', async () => {
    expect(notFoundMetadata.robots).toEqual({ index: false, follow: false })

    await act(async () => {
      root.render(<SiteNotFoundPage />)
    })

    const section = container.querySelector('section[data-testid="not-found-page"]')
    expect(section).not.toBeNull()
    expect(section?.getAttribute('data-theme')).toBe('dark')

    // FPV static noise overlay is strictly decorative (aria-hidden + pointer-events-none)
    const noiseLayer = container.querySelector('[data-testid="not-found-noise"]')
    expect(noiseLayer).not.toBeNull()
    expect(noiseLayer?.closest('[aria-hidden="true"]')).not.toBeNull()

    // HUD "SIGNAL LOST · RTH", 404 code in JetBrains Mono (font-mono), heading in Chakra Petch (font-heading)
    expect(section?.textContent).toContain('SIGNAL LOST · RTH')

    const codeEl = container.querySelector('[data-testid="not-found-code"]')
    expect(codeEl?.textContent?.trim()).toBe('404')
    expect(codeEl?.className).toContain('font-mono')

    const heading = section?.querySelector('h1')
    expect(heading?.textContent?.trim()).toBe('Mất tín hiệu')
    expect(heading?.className).toContain('font-heading')

    // Primary CTA "Về điểm xuất phát" (/) & Secondary CTA "Xem khóa học" (/courses/)
    const homeLink = Array.from(container.querySelectorAll('a')).find((el) =>
      el.textContent?.includes('Về điểm xuất phát'),
    )
    expect(homeLink?.getAttribute('href')).toBe('/')
    expect(homeLink?.className).toContain('bay-btn-primary')

    const coursesLink = Array.from(container.querySelectorAll('a')).find((el) =>
      el.textContent?.includes('Xem khóa học'),
    )
    expect(coursesLink?.getAttribute('href')).toBe('/courses/')
    expect(coursesLink?.className).toContain('bay-btn-secondary')

    // Search form pointing to /search/
    const searchForm = container.querySelector('form[role="search"]')
    expect(searchForm).not.toBeNull()
    expect(searchForm?.getAttribute('action')).toMatch(/^\/search\/?$/)
    const searchInput = searchForm?.querySelector('input[name="q"]')
    expect(searchInput).not.toBeNull()
  })

  it('enforces View Transitions duration <= 350ms and strictly disables transitions on mobile (<768px), prefers-reduced-motion, or unsupported browsers', () => {
    expect(VIEW_TRANSITION_MIN_VIEWPORT_PX).toBe(768)
    expect(VIEW_TRANSITION_DURATION_MS).toBeGreaterThan(0)
    expect(VIEW_TRANSITION_DURATION_MS).toBeLessThanOrEqual(350)

    // Desktop + motion allowed + supported -> enabled
    expect(
      shouldRunViewTransition({
        viewportWidth: 1440,
        prefersReducedMotion: false,
        supportsStartViewTransition: true,
      }),
    ).toBe(true)

    expect(
      shouldRunViewTransition({
        viewportWidth: 768,
        prefersReducedMotion: false,
        supportsStartViewTransition: true,
      }),
    ).toBe(true)

    // Mobile (<768px) -> strictly disabled
    expect(
      shouldRunViewTransition({
        viewportWidth: 767,
        prefersReducedMotion: false,
        supportsStartViewTransition: true,
      }),
    ).toBe(false)
    expect(
      shouldRunViewTransition({
        viewportWidth: 390,
        prefersReducedMotion: false,
        supportsStartViewTransition: true,
      }),
    ).toBe(false)

    // prefers-reduced-motion -> strictly disabled
    expect(
      shouldRunViewTransition({
        viewportWidth: 1440,
        prefersReducedMotion: true,
        supportsStartViewTransition: true,
      }),
    ).toBe(false)

    // Unsupported browser -> strictly disabled (graceful fallback)
    expect(
      shouldRunViewTransition({
        viewportWidth: 1440,
        prefersReducedMotion: false,
        supportsStartViewTransition: false,
      }),
    ).toBe(false)
  })

  it('filters internal link clicks accurately for View Transitions (excludes external, /admin, /api, modified clicks, target=_blank, download, and same-pathname anchors)', () => {
    const base = {
      currentOrigin: 'https://bayacademy.com.vn',
      currentPathname: '/',
      currentSearch: '',
      target: '',
      hasDownload: false,
      isModifiedClick: false,
      button: 0,
    }

    // Valid cross-route internal navigations
    expect(isEligibleInternalNavigation({ ...base, href: '/courses/' })).toBe('/courses/')
    expect(isEligibleInternalNavigation({ ...base, href: '/search/?q=fpv' })).toBe('/search/?q=fpv')
    expect(
      isEligibleInternalNavigation({
        ...base,
        href: 'https://bayacademy.com.vn/about/',
      }),
    ).toBe('/about/')

    // Disallowed targets, modifiers, buttons, downloads
    expect(
      isEligibleInternalNavigation({ ...base, href: '/courses/', isModifiedClick: true }),
    ).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: '/courses/', button: 1 })).toBeNull()
    expect(
      isEligibleInternalNavigation({ ...base, href: '/courses/', target: '_blank' }),
    ).toBeNull()
    expect(
      isEligibleInternalNavigation({ ...base, href: '/courses/', hasDownload: true }),
    ).toBeNull()

    // External origins, protocols, hashes, /admin, /api, /preview
    expect(isEligibleInternalNavigation({ ...base, href: 'https://example.com/' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: 'mailto:info@bay.vn' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: 'tel:0919789683' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: '#schedule' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: '/admin' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: '/api/health' })).toBeNull()
    expect(isEligibleInternalNavigation({ ...base, href: '/preview/courses/a' })).toBeNull()

    // Same pathname (hash change or filter query update on same page) -> skip full-page fly-through
    expect(
      isEligibleInternalNavigation({
        ...base,
        currentPathname: '/courses/',
        href: '/courses/#dang-ky',
      }),
    ).toBeNull()
    expect(
      isEligibleInternalNavigation({
        ...base,
        currentPathname: '/courses/',
        href: '/courses/?term=fpv',
      }),
    ).toBeNull()
  })

  it('uses zero external animation libraries and wires CSS reduced-motion + non-blocking pointer-events guards', () => {
    const pkgRaw = readRepoFile('package.json')
    expect(pkgRaw).not.toMatch(/"framer-motion"|"gsap"|"motion"|"@formkit\/auto-animate"/)

    const cssRaw = readRepoFile('src/app/(site)/styles.css')
    expect(cssRaw).toContain('::view-transition')
    expect(cssRaw).toContain('pointer-events: none')
    expect(cssRaw).toContain('bay-signal-lost-noise')
    expect(cssRaw).toContain('prefers-reduced-motion: reduce')
  })
})
