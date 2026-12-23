// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BayWorldContext,
  type BayWorldContextValue,
  BayWorldZoneHero,
  BayWorldZoneLabel,
} from '@/components/layout'
import { buildZones } from '@/lib/bay-world'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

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
    currentPathname: '/courses/',
    isMapOpen: false,
    isFlying: false,
    activeFlight: null,
    landingState: null,
    openBayWorldMap: () => {},
    closeBayWorldMap: () => {},
    toggleBayWorldMap: () => {},
    flyTo: () => {},
    cancelFlight: () => {},
    ...overrides,
  }
}

describe('NAV-04 — BayWorldZoneHero & BayWorldZoneLabel component behavior', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
  })

  it('renders static Zone Hero with aria-hidden canvas, zone label above eyebrow, and NO landing class on direct load', () => {
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ currentPathname: '/courses/' })}>
          <BayWorldZoneHero
            testId="listing-hero"
            fallbackTheme="dark"
            fallbackClassName="bay-section-dark"
          >
            <BayWorldZoneLabel />
            <p data-testid="listing-eyebrow">Đào tạo bay</p>
            <h1>Chương trình đào tạo</h1>
          </BayWorldZoneHero>
        </BayWorldContext.Provider>,
      )
    })

    const hero = container.querySelector<HTMLElement>('section[data-testid="listing-hero"]')
    expect(hero).not.toBeNull()
    expect(hero!.getAttribute('data-bay-zone-hero')).toBe('true')
    expect(hero!.getAttribute('data-zone-code')).toBe('TRAINING ZONE')
    expect(hero!.getAttribute('data-theme')).toBe('dark')
    expect(hero!.getAttribute('data-landing')).toBeNull()
    expect(hero!.classList.contains('bay-zone-hero--landing')).toBe(false)

    const canvas = hero!.querySelector('canvas[data-testid="bay-world-zone-hero-canvas"]')
    expect(canvas).not.toBeNull()
    expect(canvas!.getAttribute('aria-hidden')).toBe('true')

    const label = hero!.querySelector('[data-testid="bay-world-zone-label"]')
    expect(label?.textContent).toBe('TRAINING ZONE · D 450m · 315° NW')
  })

  it('adds landing reveal class ONLY when landingState matches the current zone route', () => {
    act(() => {
      root.render(
        <BayWorldContext.Provider
          value={makeCtx({
            currentPathname: '/contact/',
            landingState: { pathname: '/contact/', zoneCode: 'CONTROL TOWER', flightId: 7 },
          })}
        >
          <BayWorldZoneHero
            testId="detail-hero"
            fallbackTheme="dark"
            fallbackClassName="bay-section-dark"
          >
            <BayWorldZoneLabel />
            <h1>Liên hệ</h1>
          </BayWorldZoneHero>
        </BayWorldContext.Provider>,
      )
    })

    const hero = container.querySelector<HTMLElement>('section[data-testid="detail-hero"]')
    expect(hero!.getAttribute('data-bay-zone-hero')).toBe('true')
    expect(hero!.getAttribute('data-landing')).toBe('true')
    expect(hero!.classList.contains('bay-zone-hero--landing')).toBe(true)
    expect(hero!.querySelector('[data-testid="bay-world-zone-label"]')?.textContent).toBe(
      'CONTROL TOWER · D 1.2km · 220° SW',
    )
  })

  it('omits zone hero canvas and label on detail routes or when bayWorld is disabled (switching course detail to clean mode when enabled)', () => {
    for (const entry of [
      { ctx: makeCtx({ currentPathname: '/courses/chung-chi-uav-hang-a/' }), expectClean: true },
      { ctx: makeCtx({ currentPathname: '/projects/du-an-a/' }), expectClean: false },
      { ctx: makeCtx({ enabled: false, currentPathname: '/courses/' }), expectClean: false },
    ]) {
      act(() => {
        root.render(
          <BayWorldContext.Provider value={entry.ctx}>
            <BayWorldZoneHero
              testId="detail-hero"
              fallbackTheme="dark"
              fallbackClassName="bay-section-dark fallback-only"
            >
              <BayWorldZoneLabel />
              <h1>Nội dung</h1>
            </BayWorldZoneHero>
          </BayWorldContext.Provider>,
        )
      })

      const hero = container.querySelector<HTMLElement>('section[data-testid="detail-hero"]')
      expect(hero).not.toBeNull()
      expect(hero!.getAttribute('data-bay-zone-hero')).toBeNull()
      expect(hero!.querySelector('canvas')).toBeNull()
      expect(hero!.querySelector('[data-testid="bay-world-zone-label"]')).toBeNull()
      if (entry.expectClean) {
        expect(hero!.getAttribute('data-bay-clean')).toBe('true')
        expect(hero!.getAttribute('data-theme')).toBe('light')
      } else {
        expect(hero!.classList.contains('fallback-only')).toBe(true)
      }
    }
  })

  it('falls back cleanly to CSS gradient backdrop when canvas getContext fails', () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    try {
      act(() => {
        root.render(
          <BayWorldContext.Provider value={makeCtx({ currentPathname: '/courses/' })}>
            <BayWorldZoneHero
              testId="listing-hero"
              fallbackTheme="dark"
              fallbackClassName="bay-section-dark"
            >
              <BayWorldZoneLabel />
              <h1>Chương trình đào tạo</h1>
            </BayWorldZoneHero>
          </BayWorldContext.Provider>,
        )
      })

      const hero = container.querySelector<HTMLElement>('section[data-testid="listing-hero"]')
      expect(hero!.querySelector('.bay-zone-hero-bg')).not.toBeNull()
      const canvas = hero!.querySelector<HTMLCanvasElement>(
        'canvas[data-testid="bay-world-zone-hero-canvas"]',
      )
      expect(canvas!.style.display).toBe('none')
    } finally {
      spy.mockRestore()
    }
  })
})
