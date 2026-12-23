// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BayWorldContext,
  type BayWorldContextValue,
  BayWorldHomepointToast,
  BayWorldMinimap,
  BayWorldZoneHero,
  ReturnHomeButton,
  SiteHeader,
} from '@/components/layout'
import { buildZones, HOMEPOINT_TOAST_SESSION_KEY } from '@/lib/bay-world'
import { publishFlightLiveFrame } from '@/lib/bay-world-flight'
import type { SiteHeaderProps } from '@/lib/layout-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/courses/chung-chi-uav-hang-a/'

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
}))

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

const SAMPLE_ZONES = buildZones(
  {
    bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
    header: [
      {
        id: 'nav-courses',
        label: 'Khóa học',
        linkType: 'url',
        url: '/courses/',
        visible: true,
        zoneCode: 'TRAINING ZONE',
        distanceM: 450,
        headingDeg: 315,
        mapLabelSide: 'left',
      },
      {
        id: 'nav-contact',
        label: 'Liên hệ',
        linkType: 'url',
        url: '/contact/',
        visible: true,
        zoneCode: 'CONTROL TOWER',
        distanceM: 1200,
        headingDeg: 220,
        mapLabelSide: 'left',
      },
    ],
  },
  { store: false },
)

function makeCtx(overrides: Partial<BayWorldContextValue>): BayWorldContextValue {
  return {
    enabled: true,
    zones: SAMPLE_ZONES,
    currentPathname: mockedPathname,
    isMapOpen: false,
    isFlying: false,
    activeFlight: null,
    landingState: null,
    openBayWorldMap: vi.fn(),
    closeBayWorldMap: vi.fn(),
    toggleBayWorldMap: vi.fn(),
    flyTo: vi.fn(),
    cancelFlight: vi.fn(),
    ...overrides,
  }
}

const BASE_HEADER_PROPS: SiteHeaderProps = {
  siteName: 'BAY Academy',
  logo: { url: '/media/logo-dark.svg', alt: 'BAY', width: 200, height: 60 },
  logoOnLight: { url: '/media/logo-light.svg', alt: 'BAY', width: 200, height: 60 },
  navItems: [
    { id: 'nav-courses', label: 'Khóa học', href: '/courses/', openInNewTab: false, children: [] },
  ],
  hotline: null,
  hotlineHref: null,
  ctaLabel: 'Đăng ký',
  ctaHref: '/courses/',
  ctaExternal: false,
  bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
  zones: SAMPLE_ZONES,
}

describe('NAV-05 — Clean mode header/hero, Return Home button, Homepoint toast & minimap ARRIVAL label', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
    mockedPathname = '/courses/chung-chi-uav-hang-a/'
    window.sessionStorage.clear()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    vi.useRealTimers()
    container.remove()
  })

  it('SiteHeader switches to solid white clean mode with light logo, hides chip D, and keeps map button on /courses/<slug>/ when enabled', () => {
    mockedPathname = '/courses/chung-chi-uav-hang-a/'
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ currentPathname: mockedPathname })}>
          <SiteHeader {...BASE_HEADER_PROPS} />
        </BayWorldContext.Provider>,
      )
    })

    const header = container.querySelector<HTMLElement>('header')
    expect(header?.getAttribute('data-theme')).toBe('light')
    expect(header?.getAttribute('data-header-surface')).toBe('clean')
    expect(header?.getAttribute('data-header-state')).toBe('solid')
    expect(header?.classList.contains('legacy-navbar--clean')).toBe(true)

    const logoImg = container.querySelector<HTMLImageElement>(
      '[data-testid="site-header-logo-img"]',
    )
    expect(logoImg?.getAttribute('src')).toBe('/media/logo-light.svg')

    // Chip D hidden on clean routes; map button retained
    expect(container.querySelector('[data-testid="bay-world-chip"]')).toBeNull()
    expect(container.querySelector('[data-testid="header-map-trigger"]')).not.toBeNull()

    // When disabled -> keeps original dark header & dark logo
    act(() => {
      root.render(
        <BayWorldContext.Provider
          value={makeCtx({ enabled: false, currentPathname: mockedPathname })}
        >
          <SiteHeader
            {...BASE_HEADER_PROPS}
            bayWorld={{ enabled: false, homeLabel: 'HOMEPOINT' }}
          />
        </BayWorldContext.Provider>,
      )
    })
    expect(header?.getAttribute('data-theme')).toBe('dark')
    expect(header?.classList.contains('legacy-navbar--clean')).toBe(false)
    expect(logoImg?.getAttribute('src')).toBe('/media/logo-dark.svg')
  })

  it('BayWorldZoneHero switches DetailHero to light clean theme on /courses/<slug>/ and /login/ ONLY when enabled', () => {
    mockedPathname = '/courses/chung-chi-uav-hang-a/'
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ currentPathname: mockedPathname })}>
          <BayWorldZoneHero
            testId="detail-hero"
            fallbackTheme="dark"
            fallbackClassName="bay-section-dark"
          >
            <h1>Khóa học UAV</h1>
          </BayWorldZoneHero>
        </BayWorldContext.Provider>,
      )
    })

    const hero = container.querySelector<HTMLElement>('section[data-testid="detail-hero"]')
    expect(hero?.getAttribute('data-bay-clean')).toBe('true')
    expect(hero?.getAttribute('data-theme')).toBe('light')
    expect(hero?.classList.contains('bay-clean-hero')).toBe(true)

    // Disabled -> restores dark fallback hero
    act(() => {
      root.render(
        <BayWorldContext.Provider
          value={makeCtx({ enabled: false, currentPathname: mockedPathname })}
        >
          <BayWorldZoneHero
            testId="detail-hero"
            fallbackTheme="dark"
            fallbackClassName="bay-section-dark"
          >
            <h1>Khóa học UAV</h1>
          </BayWorldZoneHero>
        </BayWorldContext.Provider>,
      )
    })
    expect(hero?.getAttribute('data-bay-clean')).toBeNull()
    expect(hero?.getAttribute('data-theme')).toBe('dark')
  })

  it('ReturnHomeButton hides in footer & keeps UI-08 CTA on 404 when disabled, and calls flyTo("/") with RETURN HOME when enabled', () => {
    const flyToSpy = vi.fn()
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ enabled: false, flyTo: flyToSpy })}>
          <ReturnHomeButton variant="footer" />
          <ReturnHomeButton variant="primary" fallbackLabel="Về điểm xuất phát" />
        </BayWorldContext.Provider>,
      )
    })
    expect(container.querySelector('[data-testid="footer-return-home-btn"]')).toBeNull()
    expect(container.textContent).toContain('Về điểm xuất phát')

    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ enabled: true, flyTo: flyToSpy })}>
          <ReturnHomeButton variant="footer" />
          <ReturnHomeButton variant="primary" fallbackLabel="Về điểm xuất phát" />
        </BayWorldContext.Provider>,
      )
    })
    const footerBtn = container.querySelector<HTMLAnchorElement>(
      '[data-testid="footer-return-home-btn"]',
    )
    const notFoundBtn = container.querySelector<HTMLAnchorElement>(
      '[data-testid="not-found-return-home-btn"]',
    )
    expect(footerBtn?.textContent).toContain('RETURN HOME')
    expect(notFoundBtn?.textContent).toContain('RETURN HOME')

    act(() => {
      footerBtn!.click()
    })
    expect(flyToSpy).toHaveBeenCalledWith('/')
  })

  it('BayWorldHomepointToast shows HOMEPOINT IS UPDATED once per session after 700ms and RETURNED TO HOMEPOINT after flying home', () => {
    mockedPathname = '/'
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ currentPathname: '/' })}>
          <BayWorldHomepointToast />
        </BayWorldContext.Provider>,
      )
    })

    // Not visible before 700ms delay
    expect(container.querySelector('[data-testid="bay-world-homepoint-toast"]')).toBeNull()

    act(() => {
      vi.advanceTimersByTime(700)
    })
    const firstToast = container.querySelector<HTMLElement>(
      '[data-testid="bay-world-homepoint-toast"]',
    )
    expect(firstToast?.getAttribute('data-toast-kind')).toBe('updated')
    expect(firstToast?.textContent).toContain('HOMEPOINT IS UPDATED')
    expect(firstToast?.textContent).toContain('D 0m · GPS 18')
    expect(window.sessionStorage.getItem(HOMEPOINT_TOAST_SESSION_KEY)).toBe('1')

    // Auto-hides after 1500ms
    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(container.querySelector('[data-testid="bay-world-homepoint-toast"]')).toBeNull()

    // Flying back home shows RETURNED TO HOMEPOINT immediately for 1400ms
    act(() => {
      root.render(
        <BayWorldContext.Provider
          value={makeCtx({
            currentPathname: '/',
            isFlying: false,
            landingState: { pathname: '/', zoneCode: 'HOMEPOINT', flightId: 42 },
          })}
        >
          <BayWorldHomepointToast />
        </BayWorldContext.Provider>,
      )
    })
    act(() => {
      vi.advanceTimersByTime(10)
    })
    const returnToast = container.querySelector<HTMLElement>(
      '[data-testid="bay-world-homepoint-toast"]',
    )
    expect(returnToast?.getAttribute('data-toast-kind')).toBe('returned')
    expect(returnToast?.textContent).toContain('RETURNED TO HOMEPOINT')
    expect(returnToast?.textContent).toContain('D 0m · Chào mừng bạn trở về')

    act(() => {
      vi.advanceTimersByTime(1400)
    })
    expect(container.querySelector('[data-testid="bay-world-homepoint-toast"]')).toBeNull()
  })

  it('Fix 4b: BayWorldMinimap switches from EN ROUTE to destination zone name right at ARRIVAL (t >= 0.7)', () => {
    mockedPathname = '/'
    const activeFlight = {
      id: 9,
      mode: 'flight' as const,
      destination: '/courses/',
      destinationPathname: '/courses/',
      fromZone: SAMPLE_ZONES[0]!,
      toZone: SAMPLE_ZONES[1]!,
      durationMs: 890,
      flightDistanceM: 450,
      needsRouterPush: true,
    }

    act(() => {
      root.render(
        <BayWorldContext.Provider
          value={makeCtx({ currentPathname: '/', isFlying: true, activeFlight })}
        >
          <BayWorldMinimap zones={SAMPLE_ZONES} />
        </BayWorldContext.Provider>,
      )
    })

    const minimap = container.querySelector<HTMLElement>('[data-testid="bay-world-minimap"]')
    expect(minimap?.textContent).toContain('BAY WORLD · EN ROUTE')
    expect(minimap?.getAttribute('data-minimap-status')).toBe('en-route')

    act(() => {
      publishFlightLiveFrame({
        active: true,
        progress: 0.72,
        phase: 'arrival',
        distanceM: 390,
        headingDeg: 317,
        bearingDeg: 315,
        point: { x: 175.0, y: 125.0 },
        fromPoint: SAMPLE_ZONES[0]!.point,
        toPoint: SAMPLE_ZONES[1]!.point,
        toZoneCode: 'TRAINING ZONE',
      })
    })

    expect(minimap?.getAttribute('data-minimap-status')).toBe('arrived')
    expect(minimap?.textContent).toContain('TRAINING ZONE')
    expect(minimap?.textContent).not.toContain('EN ROUTE')
  })
})
