// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FloatingContacts, SiteFooter, SiteHeader } from '@/components/layout'
import { ENABLE_HEADER_SEARCH } from '@/components/layout/SiteHeader'
import type { ResolvedNavigationItem } from '@/domain/navigation'
import type { SiteFooterProps, SiteHeaderProps } from '@/lib/layout-props'

// React 19 testing flag for act()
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

const THREE_ADMIN_NAV_ITEMS: ResolvedNavigationItem[] = [
  {
    label: 'Khóa học',
    href: '/courses/',
    openInNewTab: false,
    children: [
      {
        label: 'Chứng chỉ điều khiển UAV',
        href: '/courses/?linh-vuc=chung-chi-uav',
        openInNewTab: false,
        children: [
          {
            label: 'Hạng A',
            href: '/courses/?linh-vuc=hang-a',
            openInNewTab: false,
            children: [],
          },
          {
            label: 'Hạng B',
            href: '/courses/?linh-vuc=hang-b',
            openInNewTab: false,
            children: [],
          },
        ],
      },
      {
        label: 'Flycam',
        href: '/courses/?linh-vuc=flycam',
        openInNewTab: false,
        children: [],
      },
    ],
  },
  {
    label: 'Cộng đồng',
    href: '/blog/',
    openInNewTab: false,
    children: [],
  },
  {
    label: 'Về BAY',
    href: '/p/gioi-thieu/',
    openInNewTab: false,
    children: [],
  },
]

const BASE_HEADER_PROPS: SiteHeaderProps = {
  siteName: 'BAY Academy',
  logo: null,
  navItems: THREE_ADMIN_NAV_ITEMS,
  hotline: '0919 789 683',
  hotlineHref: 'tel:0919789683',
  ctaLabel: 'Đăng ký tư vấn',
  ctaHref: '/courses/',
  ctaExternal: false,
}

const BASE_FOOTER_PROPS: SiteFooterProps = {
  siteName: 'BAY Academy',
  logo: null,
  address: 'Ngõ 219/16 Nguyễn Ngọc Vũ, Tổ 11, Phường Yên Hòa, Thành phố Hà Nội',
  company: {
    companyName: 'CÔNG TY TNHH FOV',
    tagline: null,
    businessRegRows: [
      { key: 'businessRegNumber', label: 'Giấy chứng nhận ĐKKD số', value: '0110693124' },
      { key: 'firstIssuedDate', label: 'Cấp lần đầu ngày', value: '22/04/2024' },
      { key: 'lastAmendedDate', label: 'Đăng ký thay đổi lần thứ 2 ngày', value: '22/07/2025' },
      { key: 'issuingAuthority', label: 'Cơ quan cấp', value: 'Sở Tài chính Thành phố Hà Nội' },
    ],
    businessRegCards: [],
  },
  map: null,
  moitNoticeUrl: null,
  columns: [
    {
      title: 'Hỗ trợ',
      items: [
        {
          label: 'Chính sách bảo mật',
          href: '/p/chinh-sach-bao-mat/',
          openInNewTab: false,
          children: [],
        },
      ],
    },
  ],
  contact: {
    hotline: '0919 789 683',
    hotlineHref: 'tel:0919789683',
    email: 'cs.bayacademy@gmail.com',
    zaloUrl: 'https://zalo.me/0919789683',
    socialLinks: [
      {
        platform: 'facebook',
        label: 'Fanpage',
        ariaLabel: 'Facebook',
        href: 'https://facebook.com/bayacademy',
      },
      {
        platform: 'youtube',
        label: 'YouTube',
        ariaLabel: 'YouTube',
        href: 'https://youtube.com/@bayacademy',
      },
    ],
  },
}

describe('UI-01 — Legacy shell components (Header, Mobile Menu, Footer MOIT badge, Floating Messenger/Zalo)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockedPathname = '/'
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    document.body.style.overflow = ''
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true })
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    document.body.style.overflow = ''
  })

  it('SiteHeader renders all 3 menu items from admin with nested sub-menu, enables search overlay triggers (UI-05), and omits Login/Account/VN-EN', () => {
    expect(ENABLE_HEADER_SEARCH).toBe(true)

    act(() => {
      root.render(React.createElement(SiteHeader, BASE_HEADER_PROPS))
    })

    const header = container.querySelector('header')
    expect(header).not.toBeNull()

    const nav = header!.querySelector('nav[aria-label="Điều hướng chính"]')
    expect(nav).not.toBeNull()

    const topLevelLinks = Array.from(nav!.querySelectorAll(':scope > ul > li > a')).map((a) =>
      a.textContent?.trim(),
    )
    expect(topLevelLinks).toEqual(['Khóa học', 'Cộng đồng', 'Về BAY'])

    // Multi-level dropdown children rendered inside header
    const allNavLinkTexts = Array.from(nav!.querySelectorAll('a')).map((a) => a.textContent?.trim())
    expect(allNavLinkTexts).toContain('Chứng chỉ điều khiển UAV')
    expect(allNavLinkTexts).toContain('Hạng A')
    expect(allNavLinkTexts).toContain('Hạng B')
    expect(allNavLinkTexts).toContain('Flycam')

    // Search triggers enabled in UI-05 via ENABLE_HEADER_SEARCH = true
    expect(header!.querySelector('[data-testid="header-search-trigger"]')).not.toBeNull()
    expect(header!.querySelector('[data-testid="mobile-search-btn"]')).not.toBeNull()

    // Login, Account, VN/EN intentionally NOT rendered (ACC-01 / I18N-01)
    expect(header!.textContent).not.toContain('Đăng nhập')
    expect(header!.textContent).not.toContain('VN')
    expect(header!.textContent).not.toContain('EN')
  })

  it('SiteHeader is transparent at top on dark-hero pages, turns solid when scrolled > 40px, stays solid on light pages, and marks active menu item', () => {
    // 1. Dark-hero page (`/`): transparent at scrollY = 0 -> solid at scrollY = 50
    mockedPathname = '/'
    const main = document.createElement('main')
    const hero = document.createElement('section')
    hero.id = 'hero'
    hero.setAttribute('data-theme', 'dark')
    main.appendChild(hero)
    document.body.appendChild(main)

    try {
      act(() => {
        root.render(React.createElement(SiteHeader, BASE_HEADER_PROPS))
      })

      const header = container.querySelector('header')
      expect(header?.getAttribute('data-header-state')).toBe('transparent')

      act(() => {
        Object.defineProperty(window, 'scrollY', { value: 60, writable: true, configurable: true })
        window.dispatchEvent(new Event('scroll'))
      })
      expect(header?.getAttribute('data-header-state')).toBe('solid')
    } finally {
      main.remove()
    }

    // 2. Non-dark-hero page (`/courses/`): always solid and highlights "Khóa học" as active
    mockedPathname = '/courses/'
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true })
    const lightMain = document.createElement('main')
    const lightSection = document.createElement('section')
    lightMain.appendChild(lightSection)
    document.body.appendChild(lightMain)

    try {
      act(() => {
        root.render(React.createElement(SiteHeader, BASE_HEADER_PROPS))
      })

      const header = container.querySelector('header')
      expect(header?.getAttribute('data-header-state')).toBe('solid')

      const coursesLink = header!.querySelector<HTMLAnchorElement>(
        'nav[aria-label="Điều hướng chính"] > ul > li > a[href="/courses/"]',
      )
      expect(coursesLink?.getAttribute('data-active')).toBe('true')
      expect(coursesLink?.getAttribute('aria-current')).toBe('page')
    } finally {
      lightMain.remove()
    }
  })

  it('Mobile menu opens full-screen dark overlay on trigger button click, locks body scroll, and closes via close button and Escape key', () => {
    act(() => {
      root.render(React.createElement(SiteHeader, BASE_HEADER_PROPS))
    })

    const openBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mở menu điều hướng"]',
    )
    expect(openBtn).not.toBeNull()
    expect(openBtn!.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById('mobile-nav-drawer')).toBeNull()

    // Open via hamburger button
    act(() => {
      openBtn!.click()
    })

    const drawer = document.getElementById('mobile-nav-drawer')
    expect(drawer).not.toBeNull()
    expect(openBtn!.getAttribute('aria-expanded')).toBe('true')
    expect(document.body.style.overflow).toBe('hidden')
    expect(drawer!.textContent).toContain('Khóa học')
    expect(drawer!.textContent).toContain('Cộng đồng')
    expect(drawer!.textContent).toContain('Về BAY')

    // Close via close button
    const closeBtn = drawer!.querySelector<HTMLButtonElement>(
      'button[aria-label="Đóng menu điều hướng"]',
    )
    expect(closeBtn).not.toBeNull()
    act(() => {
      closeBtn!.click()
    })
    expect(document.getElementById('mobile-nav-drawer')).toBeNull()
    expect(document.body.style.overflow).toBe('')

    // Re-open and close via Escape key
    act(() => {
      openBtn!.click()
    })
    expect(document.getElementById('mobile-nav-drawer')).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.getElementById('mobile-nav-drawer')).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('SiteFooter hides MOIT badge when moitNoticeUrl is empty and renders external noopener link when configured', () => {
    act(() => {
      root.render(React.createElement(SiteFooter, { ...BASE_FOOTER_PROPS, moitNoticeUrl: null }))
    })

    expect(container.querySelector('[data-testid="footer-moit-badge"]')).toBeNull()
    expect(container.textContent).toContain('0919 789 683')
    expect(container.textContent).toContain('Get Ready To Fly')
    expect(container.textContent).toContain('CÔNG TY TNHH FOV')

    act(() => {
      root.render(
        React.createElement(SiteFooter, {
          ...BASE_FOOTER_PROPS,
          moitNoticeUrl: 'https://online.gov.vn/Home/WebDetails/123456',
        }),
      )
    })

    const moitLink = container.querySelector<HTMLAnchorElement>(
      '[data-testid="footer-moit-badge"] a',
    )
    expect(moitLink).not.toBeNull()
    expect(moitLink!.getAttribute('href')).toBe('https://online.gov.vn/Home/WebDetails/123456')
    expect(moitLink!.getAttribute('target')).toBe('_blank')
    expect(moitLink!.getAttribute('rel')).toBe('noopener noreferrer')
    const moitImg = moitLink!.querySelector('img')
    expect(moitImg?.getAttribute('src')).toBe('/legacy/dathongbao_bocongthuong.png')
  })

  it('FloatingContacts hides Messenger when empty, shows Messenger + Zalo when configured, and never renders Call or Facebook buttons', () => {
    // Only Zalo configured -> Messenger hidden, Zalo visible
    act(() => {
      root.render(
        React.createElement(FloatingContacts, {
          messengerUrl: null,
          zaloUrl: 'https://zalo.me/0919789683',
          visible: true,
        }),
      )
    })

    expect(container.querySelector('[data-testid="floating-messenger"]')).toBeNull()
    const zaloLink = container.querySelector<HTMLAnchorElement>('[data-testid="floating-zalo"]')
    expect(zaloLink).not.toBeNull()
    expect(zaloLink!.getAttribute('href')).toBe('https://zalo.me/0919789683')
    expect(container.querySelector('[data-testid="mobile-contact-bar"]')).toBeNull()
    expect(container.querySelector('a[href^="tel:"]')).toBeNull()

    // Both Messenger and Zalo configured -> both circular links visible
    act(() => {
      root.render(
        React.createElement(FloatingContacts, {
          messengerUrl: 'https://m.me/bayacademy',
          zaloUrl: 'https://zalo.me/0919789683',
          visible: true,
        }),
      )
    })

    const messengerLink = container.querySelector<HTMLAnchorElement>(
      '[data-testid="floating-messenger"]',
    )
    expect(messengerLink).not.toBeNull()
    expect(messengerLink!.getAttribute('href')).toBe('https://m.me/bayacademy')
    expect(messengerLink!.getAttribute('target')).toBe('_blank')
    expect(messengerLink!.getAttribute('rel')).toBe('noopener noreferrer')
    expect(container.querySelector('[data-testid="floating-zalo"]')).not.toBeNull()

    // Both empty -> renders nothing
    act(() => {
      root.render(
        React.createElement(FloatingContacts, {
          messengerUrl: null,
          zaloUrl: null,
          visible: false,
        }),
      )
    })
    expect(container.querySelector('[data-testid="floating-contacts"]')).toBeNull()
  })
})
