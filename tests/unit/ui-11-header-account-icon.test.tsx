// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BayWorldProvider, SiteHeader } from '@/components/layout'
import { HeaderAccountMenu } from '@/components/layout/HeaderAccountMenu'
import type { ResolvedNavigationItem } from '@/domain/navigation/resolve'
import {
  buildStudentAccountAriaLabel,
  formatStudentInitial,
  type StudentPublicProfile,
} from '@/domain/student/shared'
import { buildZones } from '@/lib/bay-world'
import type { SiteHeaderProps } from '@/lib/layout-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let mockedPathname = '/'
const pushMock = vi.fn()
const refreshMock = vi.fn()

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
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

const SAMPLE_STUDENT: StudentPublicProfile = {
  id: 42,
  fullName: 'Nguyễn Hoàng An',
  email: 'an.nguyen@example.com',
  phone: '0912345678',
  emailVerified: true,
  authProvider: 'password',
  consentAt: '2026-12-22T00:00:00.000Z',
}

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
    ],
  },
  { store: false, accounts: true, onlinePayment: false },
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
  accountsEnabled: true,
  bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
  zones: SAMPLE_ZONES,
}

describe('UI-11 — Header account icon (guest outline icon, logged-in 28px avatar, <700px icon-only 44x44 & zero CLS)', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    mockedPathname = '/'
    pushMock.mockReset()
    refreshMock.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ accountsEnabled: true, student: null }),
    }) as unknown as typeof fetch
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    globalThis.fetch = originalFetch
  })

  describe('Pure helpers: formatStudentInitial & buildStudentAccountAriaLabel', () => {
    it('extracts uppercase Vietnamese initial from student given name (last word) with diacritics and email fallback', () => {
      expect(formatStudentInitial('Nguyễn Hoàng An')).toBe('A')
      expect(formatStudentInitial('Lê Minh Đức')).toBe('Đ')
      expect(formatStudentInitial('  Đặng   Hoàng   Ấn  ')).toBe('Ấ')
      expect(formatStudentInitial('Bình')).toBe('B')
      expect(formatStudentInitial('   ', 'minh@example.com')).toBe('M')
      expect(formatStudentInitial(null, 'đức@example.com')).toBe('Đ')
      expect(formatStudentInitial('', '')).toBe('?')
      expect(formatStudentInitial(undefined, undefined)).toBe('?')
    })

    it('builds accessible Vietnamese aria-label for logged-in student accounts', () => {
      expect(buildStudentAccountAriaLabel('Nguyễn Hoàng An')).toBe('Tài khoản của Nguyễn Hoàng An')
      expect(buildStudentAccountAriaLabel('  Trần   Minh   Bình  ')).toBe(
        'Tài khoản của Trần Minh Bình',
      )
      expect(buildStudentAccountAriaLabel('   ')).toBe('Tài khoản của bạn')
      expect(buildStudentAccountAriaLabel(null)).toBe('Tài khoản của bạn')
    })
  })

  describe('HeaderAccountMenu component', () => {
    it('guest state: renders outline person icon before "Đăng nhập", matching map icon stroke/viewBox, with aria-label="Đăng nhập"', () => {
      act(() => {
        root.render(
          <HeaderAccountMenu student={null} loggingOut={false} onLogout={vi.fn()} surface="dark" />,
        )
      })

      const slot = container.querySelector('[data-testid="header-account-slot"]')
      expect(slot).not.toBeNull()
      expect(slot!.getAttribute('data-surface')).toBe('dark')

      const link = container.querySelector<HTMLAnchorElement>('[data-testid="header-login-link"]')
      expect(link).not.toBeNull()
      expect(link!.getAttribute('href')).toBe('/login/')
      expect(link!.getAttribute('aria-label')).toBe('Đăng nhập')

      const icon = link!.querySelector<SVGSVGElement>('[data-testid="header-account-guest-icon"]')
      expect(icon).not.toBeNull()
      expect(icon!.getAttribute('viewBox')).toBe('0 0 24 24')
      expect(icon!.getAttribute('fill')).toBe('none')
      expect(icon!.getAttribute('stroke')).toBe('currentColor')
      expect(icon!.getAttribute('stroke-width')).toBe('1.8')
      expect(icon!.getAttribute('aria-hidden')).toBe('true')

      const label = link!.querySelector<HTMLSpanElement>('[data-testid="header-account-label"]')
      expect(label).not.toBeNull()
      expect(label!.textContent?.trim()).toBe('Đăng nhập')

      // Icon must appear BEFORE the text label in DOM order
      expect(icon!.compareDocumentPosition(label!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(container.querySelector('[data-testid="header-account-avatar"]')).toBeNull()
    })

    it('logged-in state: replaces guest icon with 28px circle initial avatar + shortName and aria-label="Tài khoản của <tên>"', () => {
      const onLogout = vi.fn().mockResolvedValue(undefined)
      act(() => {
        root.render(
          <HeaderAccountMenu
            student={SAMPLE_STUDENT}
            loggingOut={false}
            onLogout={onLogout}
            surface="light"
          />,
        )
      })

      expect(container.querySelector('[data-testid="header-login-link"]')).toBeNull()
      expect(container.querySelector('[data-testid="header-account-guest-icon"]')).toBeNull()

      const slot = container.querySelector('[data-testid="header-account-slot"]')
      expect(slot?.getAttribute('data-surface')).toBe('light')

      const trigger = container.querySelector<HTMLButtonElement>(
        '[data-testid="header-account-menu-trigger"]',
      )
      expect(trigger).not.toBeNull()
      expect(trigger!.getAttribute('aria-label')).toBe('Tài khoản của Nguyễn Hoàng An')
      expect(trigger!.getAttribute('aria-haspopup')).toBe('menu')
      expect(trigger!.getAttribute('aria-expanded')).toBe('false')

      const avatar = trigger!.querySelector<HTMLSpanElement>(
        '[data-testid="header-account-avatar"]',
      )
      expect(avatar).not.toBeNull()
      expect(avatar!.textContent?.trim()).toBe('A')
      expect(avatar!.getAttribute('aria-hidden')).toBe('true')
      expect(avatar!.className).toContain('bay-header-account-avatar')

      const label = trigger!.querySelector<HTMLSpanElement>('[data-testid="header-account-label"]')
      expect(label).not.toBeNull()
      expect(label!.textContent?.trim()).toBe('Hoàng An')

      // Avatar precedes shortened name
      expect(
        avatar!.compareDocumentPosition(label!) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()

      // Dropdown menu behavior unchanged
      act(() => {
        trigger!.click()
      })
      expect(trigger!.getAttribute('aria-expanded')).toBe('true')
      expect(container.querySelector('[data-testid="header-account-menu"]')).not.toBeNull()
      expect(
        container.querySelector('[data-testid="header-account-link"]')?.getAttribute('href'),
      ).toBe('/account/')

      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      })
      expect(container.querySelector('[data-testid="header-account-menu"]')).toBeNull()
    })
  })

  describe('SiteHeader integration & responsive CSS contract', () => {
    it('renders a single HeaderAccountMenu instance inside SiteHeader when accountsEnabled=true and matches map icon SVG stroke/size', () => {
      act(() => {
        root.render(
          <BayWorldProvider
            bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }}
            zones={SAMPLE_ZONES}
          >
            <SiteHeader {...HEADER_PROPS} />
          </BayWorldProvider>,
        )
      })

      // Exactly one header login link across desktop + mobile (no duplicate testids)
      const loginLinks = container.querySelectorAll('[data-testid="header-login-link"]')
      expect(loginLinks).toHaveLength(1)

      const mapSvg = container.querySelector<SVGSVGElement>(
        '[data-testid="header-map-trigger"] svg',
      )
      const guestSvg = container.querySelector<SVGSVGElement>(
        '[data-testid="header-account-guest-icon"]',
      )
      expect(mapSvg).not.toBeNull()
      expect(guestSvg).not.toBeNull()
      expect(guestSvg!.getAttribute('width')).toBe(mapSvg!.getAttribute('width'))
      expect(guestSvg!.getAttribute('height')).toBe(mapSvg!.getAttribute('height'))
      expect(guestSvg!.getAttribute('stroke-width')).toBe(mapSvg!.getAttribute('stroke-width'))
      expect(guestSvg!.getAttribute('stroke-linecap')).toBe(mapSvg!.getAttribute('stroke-linecap'))
      expect(guestSvg!.getAttribute('stroke-linejoin')).toBe(
        mapSvg!.getAttribute('stroke-linejoin'),
      )
      expect(guestSvg!.getAttribute('fill')).toBe('none')

      // Still omits account slot completely when accountsEnabled=false
      act(() => {
        root.render(
          <BayWorldProvider
            bayWorld={{ enabled: true, homeLabel: 'HOMEPOINT' }}
            zones={SAMPLE_ZONES}
          >
            <SiteHeader {...HEADER_PROPS} accountsEnabled={false} />
          </BayWorldProvider>,
        )
      })
      expect(container.querySelector('[data-testid="header-account-slot"]')).toBeNull()
      expect(container.querySelector('[data-testid="header-login-link"]')).toBeNull()
    })

    it('defines fixed-box zero-CLS rules, 28px orange/white avatar, and <700px icon-only 44x44 touch target in styles.css', () => {
      const css = fs.readFileSync(
        path.resolve(import.meta.dirname, '../../src/app/(site)/styles.css'),
        'utf8',
      )

      // Zero-CLS reserved slot dimensions
      expect(css).toContain('.bay-header-account-slot')
      expect(css).toMatch(
        /\.bay-header-account-slot\s*\{[\s\S]*?width:\s*\d+px;[\s\S]*?height:\s*40px;/,
      )

      // 28px circular brand-orange avatar with white text
      expect(css).toMatch(
        /\.bay-header-account-avatar\s*\{[\s\S]*?width:\s*28px;[\s\S]*?height:\s*28px;[\s\S]*?border-radius:\s*9999px;[\s\S]*?background-color:\s*var\(--accent\);[\s\S]*?color:\s*#ffffff;/,
      )

      // Below 700px: 44x44 tap target + hidden label/chevron + 20px icon matching mobile map icon
      const mobileBlockMatch =
        /@media\s*\(max-width:\s*699px\)\s*\{[\s\S]*?\.bay-header-account-slot[\s\S]*?\n\}/.exec(
          css,
        )
      expect(
        mobileBlockMatch,
        'Expected @media (max-width: 699px) rules for header account',
      ).toBeTruthy()
      const mobileBlock = mobileBlockMatch![0]
      expect(mobileBlock).toContain('min-width: 44px;')
      expect(mobileBlock).toContain('min-height: 44px;')
      expect(mobileBlock).toContain('.bay-header-account-label')
      expect(mobileBlock).toContain('display: none;')
      expect(mobileBlock).toContain('width: 20px;')
      expect(mobileBlock).toContain('height: 20px;')
    })
  })
})
