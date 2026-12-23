// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SiteHeader } from '@/components/layout'
import type { ResolvedNavigationItem } from '@/domain/navigation/resolve'
import { buildZones } from '@/lib/bay-world'
import type { SiteHeaderProps } from '@/lib/layout-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/'

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: vi.fn() }),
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
  {
    id: 'nav-courses',
    label: 'Khóa học',
    href: '/courses/',
    openInNewTab: false,
    children: [
      {
        id: 'nav-courses-fpv',
        label: 'FPV',
        href: '/courses/?linh-vuc=fpv',
        openInNewTab: false,
        children: [],
      },
    ],
  },
  {
    id: 'nav-projects',
    label: 'Dự án thực tế',
    href: '/projects/',
    openInNewTab: false,
    children: [],
  },
  {
    id: 'nav-contact',
    label: 'Liên hệ',
    href: '/contact/',
    openInNewTab: false,
    children: [],
  },
  {
    id: 'nav-extra',
    label: 'Tin khác',
    href: '/extra/',
    openInNewTab: false,
    children: [],
  },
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
        id: 'nav-projects',
        label: 'Dự án thực tế',
        linkType: 'url',
        url: '/projects/',
        visible: true,
        zoneCode: 'MISSION FIELD',
        distanceM: 650,
        headingDeg: 40,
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
        mapLabelSide: 'right',
      },
      {
        id: 'nav-extra',
        label: 'Tin khác',
        linkType: 'url',
        url: '/extra/',
        visible: true,
      },
    ],
  },
  { store: false, accounts: false, onlinePayment: false },
)

function makeHeaderProps(enabled: boolean): SiteHeaderProps {
  return {
    siteName: 'BAY Academy',
    logo: null,
    navItems: NAV_ITEMS,
    hotline: '0919 789 683',
    hotlineHref: 'tel:0919789683',
    ctaLabel: 'Đăng ký tư vấn',
    ctaHref: '/courses/',
    ctaExternal: false,
    bayWorld: { enabled, homeLabel: 'HOMEPOINT' },
    zones: SAMPLE_ZONES,
  }
}

describe('NAV-01 — SiteHeader & MobileNavDrawer BAY World chip and distance labels', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockedPathname = '/'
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

  it('renders ZERO BAY World DOM nodes when bayWorld.enabled = false', () => {
    mockedPathname = '/courses/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(false)))
    })

    expect(container.querySelector('[data-testid="bay-world-chip"]')).toBeNull()
    expect(container.querySelectorAll('[data-testid="nav-item-zone-tooltip"]')).toHaveLength(0)

    // Mobile drawer also renders zero distance badges
    const openBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mở menu điều hướng"]',
    )
    act(() => {
      openBtn!.click()
    })
    const drawer = document.getElementById('mobile-nav-drawer')
    expect(drawer).not.toBeNull()
    expect(drawer!.querySelectorAll('[data-testid="mobile-nav-zone-distance"]')).toHaveLength(0)
  })

  it('renders HOMEPOINT chip on "/", TRAINING ZONE on "/courses/", MISSION FIELD on project detail, hides chip on clean course detail (NAV-05), renders CONTROL TOWER on "/contact/", and hides chip on unmatched routes', () => {
    // 1. Homepage -> D 0m HOMEPOINT
    mockedPathname = '/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    let chip = container.querySelector('[data-testid="bay-world-chip"]')
    expect(chip).not.toBeNull()
    expect(chip!.textContent?.replace(/\s+/g, ' ').trim()).toBe('D 0m HOMEPOINT')
    expect(chip!.getAttribute('aria-label')).toBe(
      'Khoảng cách từ Homepoint: 0 mét, khu vực Homepoint',
    )

    // 2. /courses/ -> D 450m TRAINING ZONE
    mockedPathname = '/courses/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    chip = container.querySelector('[data-testid="bay-world-chip"]')
    expect(chip).not.toBeNull()
    expect(chip!.textContent?.replace(/\s+/g, ' ').trim()).toBe('D 450m TRAINING ZONE')
    expect(chip!.getAttribute('aria-label')).toBe(
      'Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone',
    )

    // 3a. Non-clean detail route (/projects/<slug>/) -> longest prefix match -> D 650m MISSION FIELD
    mockedPathname = '/projects/du-an-bay-quay/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    chip = container.querySelector('[data-testid="bay-world-chip"]')
    expect(chip).not.toBeNull()
    expect(chip!.textContent?.replace(/\s+/g, ' ').trim()).toBe('D 650m MISSION FIELD')

    // 3b. Course detail (/courses/<slug>/) -> NAV-05 clean transactional mode hides chip D on header
    mockedPathname = '/courses/fpv-co-ban/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    expect(container.querySelector('[data-testid="bay-world-chip"]')).toBeNull()

    // 4. /contact/ -> D 1.2km CONTROL TOWER
    mockedPathname = '/contact/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    chip = container.querySelector('[data-testid="bay-world-chip"]')
    expect(chip).not.toBeNull()
    expect(chip!.textContent?.replace(/\s+/g, ' ').trim()).toBe('D 1.2km CONTROL TOWER')
    expect(chip!.getAttribute('aria-label')).toBe(
      'Khoảng cách từ Homepoint: 1200 mét, khu vực Control Tower',
    )

    // 5. Unmatched route /search/ -> chip hidden
    mockedPathname = '/search/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })
    expect(container.querySelector('[data-testid="bay-world-chip"]')).toBeNull()
  })

  it('renders desktop hover/focus distance tooltips and mobile drawer distance badges only for zone menu items', () => {
    mockedPathname = '/'
    act(() => {
      root.render(React.createElement(SiteHeader, makeHeaderProps(true)))
    })

    // 3 of 4 menu items are zones ("Tin khác" has no zoneCode)
    const tooltips = Array.from(
      container.querySelectorAll('[data-testid="nav-item-zone-tooltip"]'),
    ).map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
    expect(tooltips).toEqual(['D 450m', 'D 650m', 'D 1.2km'])

    // Link text remains clean without polluting accessible link label
    const desktopLinks = Array.from(
      container.querySelectorAll('nav[aria-label="Điều hướng chính"] > ul > li > a'),
    ).map((a) => a.textContent?.trim())
    expect(desktopLinks).toEqual(['Khóa học', 'Dự án thực tế', 'Liên hệ', 'Tin khác'])

    // Open mobile drawer -> distance badges next to zone items
    const openBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mở menu điều hướng"]',
    )
    act(() => {
      openBtn!.click()
    })
    const drawer = document.getElementById('mobile-nav-drawer')
    expect(drawer).not.toBeNull()
    const mobileBadges = Array.from(
      drawer!.querySelectorAll('[data-testid="mobile-nav-zone-distance"]'),
    ).map((el) => el.textContent?.replace(/\s+/g, ' ').trim())
    expect(mobileBadges).toEqual(['D 450m', 'D 650m', 'D 1.2km'])
  })
})
