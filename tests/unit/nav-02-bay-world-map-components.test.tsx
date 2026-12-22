// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  BayWorldDistanceChip,
  BayWorldMinimap,
  BayWorldProvider,
  SiteHeader,
  useBayWorld,
} from '@/components/layout'
import { BayWorldMap } from '@/components/layout/BayWorldMap'
import type { ResolvedNavigationItem } from '@/domain/navigation/resolve'
import { buildZones } from '@/lib/bay-world'
import type { SiteHeaderProps } from '@/lib/layout-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/courses/'
const pushMock = vi.fn()

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: pushMock }),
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

const NAV_ITEMS: ResolvedNavigationItem[] = [
  { id: 'nav-courses', label: 'Khóa học', href: '/courses/', openInNewTab: false, children: [] },
  { id: 'nav-contact', label: 'Liên hệ', href: '/contact/', openInNewTab: false, children: [] },
]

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
        mapLabelSide: 'right',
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
  { store: false, accounts: false, onlinePayment: false },
)

const HEADER_PROPS: SiteHeaderProps = {
  siteName: 'BAY Academy',
  logo: null,
  navItems: NAV_ITEMS,
  hotline: null,
  hotlineHref: null,
  ctaLabel: 'Đăng ký tư vấn',
  ctaHref: '/courses/',
  ctaExternal: false,
  bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
  zones: SAMPLE_ZONES,
}

describe('NAV-02 — BayWorldMap, BayWorldMinimap, BayWorldContext & NAV-01 chip role fix', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockedPathname = '/courses/'
    pushMock.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    document.body.style.overflow = ''
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.style.overflow = ''
  })

  it('NAV-01 fix: BayWorldDistanceChip renders a plain element without role="status" or aria-live, while keeping aria-label', () => {
    act(() => {
      root.render(
        React.createElement(BayWorldDistanceChip, { zones: SAMPLE_ZONES, homeLabel: 'HOMEPOINT' }),
      )
    })

    const chip = container.querySelector('[data-testid="bay-world-chip"]')
    expect(chip).not.toBeNull()
    expect(chip!.getAttribute('role')).toBeNull()
    expect(chip!.getAttribute('aria-live')).toBeNull()
    expect(chip!.getAttribute('aria-label')).toBe(
      'Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone',
    )
  })

  it('BayWorldMap renders SVG 400x300, range rings, contours, positioned HTML zone buttons, current marker, mobile list, and navigates via router.push', () => {
    const onClose = vi.fn()
    act(() => {
      root.render(
        React.createElement(BayWorldMap, {
          open: true,
          onClose,
          zones: SAMPLE_ZONES,
          homeLabel: 'HOMEPOINT',
        }),
      )
    })

    const dialog = document.getElementById('bay-world-map-dialog')
    expect(dialog).not.toBeNull()
    expect(dialog!.getAttribute('role')).toBe('dialog')
    expect(dialog!.getAttribute('aria-modal')).toBe('true')
    expect(document.body.style.overflow).toBe('hidden')

    // Close button auto-focused on open
    const closeBtn = dialog!.querySelector<HTMLButtonElement>('[data-testid="bay-world-map-close"]')
    expect(closeBtn).not.toBeNull()
    expect(document.activeElement).toBe(closeBtn)

    // SVG viewBox 400x300 with 3 range rings and deterministic contours
    const svg = dialog!.querySelector('svg[viewBox="0 0 400 300"]')
    expect(svg).not.toBeNull()
    expect(svg!.querySelectorAll('[data-testid="bay-world-map-ring"]')).toHaveLength(3)
    expect(
      svg!.querySelectorAll('[data-testid="bay-world-map-contour"]').length,
    ).toBeGreaterThanOrEqual(5)

    // Zone buttons positioned by exact percentage (x/4, y/3)
    const homeBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="HOMEPOINT"]',
    )
    expect(homeBtn?.style.left).toBe('50%')
    expect(homeBtn?.style.top).toBe('50%')

    const trainingBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="TRAINING ZONE"]',
    )
    expect(trainingBtn?.style.left).toBe('43.1%')
    expect(trainingBtn?.style.top).toBe('40.8%')
    expect(trainingBtn?.getAttribute('data-active')).toBe('true')

    // Current-location orange arrow marker placed at TRAINING ZONE
    const currentMarker = dialog!.querySelector('[data-testid="bay-world-map-current-marker"]')
    expect(currentMarker).not.toBeNull()
    expect(currentMarker!.getAttribute('data-zone-code')).toBe('TRAINING ZONE')

    // Clicking "Liên hệ" closes map and calls router.push('/contact/')
    const contactBtn = dialog!.querySelector<HTMLButtonElement>(
      '[data-testid="bay-world-map-zone"][data-zone-code="CONTROL TOWER"]',
    )
    expect(contactBtn).not.toBeNull()
    act(() => {
      contactBtn!.click()
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(pushMock).toHaveBeenCalledWith('/contact/')
  })

  it('BayWorldMinimap hides on /login/, /register/, /account/, and /courses/[slug]/ and renders on /courses/', () => {
    for (const hiddenRoute of [
      '/login/',
      '/register/',
      '/account/',
      '/courses/chung-chi-uav-hang-a/',
    ]) {
      mockedPathname = hiddenRoute
      act(() => {
        root.render(
          <BayWorldProvider
            bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }}
            zones={SAMPLE_ZONES}
          >
            <BayWorldMinimap zones={SAMPLE_ZONES} />
          </BayWorldProvider>,
        )
      })
      expect(
        container.querySelector('[data-testid="bay-world-minimap"]'),
        `Expected minimap hidden on ${hiddenRoute}`,
      ).toBeNull()
    }

    mockedPathname = '/courses/'
    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <BayWorldMinimap zones={SAMPLE_ZONES} />
        </BayWorldProvider>,
      )
    })
    const minimap = container.querySelector('[data-testid="bay-world-minimap"]')
    expect(minimap).not.toBeNull()
    expect(minimap!.textContent).toContain('BAY WORLD · Mở bản đồ')
  })

  it('SiteHeader omits map button when bayWorld.enabled=false and renders map trigger + context openBayWorldMap() when enabled', () => {
    // Disabled -> zero map trigger
    act(() => {
      root.render(
        React.createElement(SiteHeader, {
          ...HEADER_PROPS,
          bayWorld: { enabled: false, homeLabel: 'HOMEPOINT' },
        }),
      )
    })
    expect(container.querySelector('[data-testid="header-map-trigger"]')).toBeNull()
    expect(container.querySelector('[data-testid="mobile-map-btn"]')).toBeNull()

    // Enabled -> header trigger + context openBayWorldMap() exposed
    let exposedOpen: (() => void) | null = null
    function Probe() {
      const ctx = useBayWorld()
      exposedOpen = ctx.openBayWorldMap
      return null
    }

    act(() => {
      root.render(
        <BayWorldProvider bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }} zones={SAMPLE_ZONES}>
          <SiteHeader {...HEADER_PROPS} />
          <Probe />
        </BayWorldProvider>,
      )
    })

    const mapBtn = container.querySelector<HTMLButtonElement>('[data-testid="header-map-trigger"]')
    expect(mapBtn).not.toBeNull()
    expect(mapBtn!.getAttribute('aria-label')).toBe('Mở bản đồ BAY World')
    expect(typeof exposedOpen).toBe('function')
  })

  it('BayWorldMap closes on Escape, unlocks body scroll, and restores focus to trigger button', () => {
    const trigger = document.createElement('button')
    trigger.textContent = 'Trigger'
    document.body.appendChild(trigger)
    const triggerRef = { current: trigger }

    try {
      const onClose = vi.fn()
      act(() => {
        root.render(
          React.createElement(BayWorldMap, {
            open: true,
            onClose,
            zones: SAMPLE_ZONES,
            homeLabel: 'HOMEPOINT',
            returnFocusRef: triggerRef,
          }),
        )
      })
      expect(document.body.style.overflow).toBe('hidden')

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(onClose).toHaveBeenCalledTimes(1)

      act(() => {
        root.render(
          React.createElement(BayWorldMap, {
            open: false,
            onClose,
            zones: SAMPLE_ZONES,
            homeLabel: 'HOMEPOINT',
            returnFocusRef: triggerRef,
          }),
        )
      })
      expect(document.body.style.overflow).toBe('')
      expect(document.activeElement).toBe(trigger)
    } finally {
      trigger.remove()
    }
  })
})
