// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SiteFooter } from '@/components/layout'
import type { SiteFooterProps } from '@/lib/layout-props'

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

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

const FULL_FOOTER_PROPS: SiteFooterProps = {
  siteName: 'BAY Academy',
  logo: null,
  address: 'Ngõ 219/16 Nguyễn Ngọc Vũ, Tổ 11, Phường Yên Hòa, Thành phố Hà Nội',
  company: {
    companyName: 'CÔNG TY TNHH FOV',
    tagline: 'Học để bay thật — đào tạo UAV, Flycam, FPV & Dù lượn bài bản.',
    businessRegRows: [
      { key: 'businessRegNumber', label: 'Giấy chứng nhận ĐKKD số', value: '0110693124' },
      { key: 'firstIssuedDate', label: 'Cấp lần đầu ngày', value: '22/04/2024' },
      { key: 'lastAmendedDate', label: 'Đăng ký thay đổi lần thứ 2 ngày', value: '22/07/2025' },
      { key: 'issuingAuthority', label: 'Cơ quan cấp', value: 'Sở Tài chính Thành phố Hà Nội' },
    ],
    businessRegCards: [],
  },
  map: {
    title: 'Vị trí',
    embedUrl: VALID_MAP_EMBED_URL,
  },
  moitNoticeUrl: 'https://online.gov.vn/Home/WebDetails/123456',
  columns: [
    {
      title: 'Khám phá',
      items: [
        { label: 'Khóa học', href: '/courses/', openInNewTab: false, children: [] },
        { label: 'Dự án thực tế', href: '/projects/', openInNewTab: false, children: [] },
      ],
    },
    {
      title: 'Hỗ trợ',
      items: [
        {
          label: 'Chính sách bảo mật',
          href: '/p/chinh-sach-bao-mat/',
          openInNewTab: false,
          children: [],
        },
        { label: 'Điều khoản sử dụng', href: '/terms-of-use/', openInNewTab: false, children: [] },
      ],
    },
  ],
  contact: {
    hotline: '0919 789 683',
    hotlineHref: 'tel:0919789683',
    email: 'lienhe@bayacademy.com.vn',
    zaloUrl: 'https://zalo.me/0919789683',
    socialLinks: [
      {
        platform: 'facebook',
        label: 'Fanpage',
        ariaLabel: 'Facebook',
        href: 'https://facebook.com/bayacademy',
      },
    ],
  },
}

describe('FIX-04 — Footer responsive grid (2x2 at 768-1279, 4 cols at xl >=1280), stacked legal info & nowrap tokens', () => {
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

  it('enables 4-column desktop footer grid only at xl (>=1280px) and uses 2x2 from md (768-1279px)', () => {
    act(() => {
      root.render(<SiteFooter {...FULL_FOOTER_PROPS} />)
    })

    const grid = container.querySelector('footer#footer [data-testid="footer-main-grid"]')
    expect(grid, 'Expected footer-main-grid container').not.toBeNull()
    const cls = grid!.className

    expect(cls).toContain('grid-cols-1')
    expect(cls).toContain('md:grid-cols-2')
    expect(cls).toMatch(/xl:grid-cols-\[/)
    expect(cls).not.toMatch(/lg:grid-cols-/)
  })

  it('stacks legal info label above value and applies whitespace-nowrap to ĐKKD number & dates', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/app/(site)/styles.css'), 'utf8')
    const legalBlockCss = /\.legacy-footer-legal-block\s*\{[^}]*\}/.exec(css)?.[0] ?? ''
    expect(legalBlockCss).not.toContain('max-content')
    expect(legalBlockCss).toContain('flex-direction: column')

    act(() => {
      root.render(<SiteFooter {...FULL_FOOTER_PROPS} />)
    })

    for (const nowrapKey of ['businessRegNumber', 'firstIssuedDate', 'lastAmendedDate'] as const) {
      const row = container.querySelector(`[data-testid="footer-business-reg-${nowrapKey}"]`)
      expect(row, `Expected row ${nowrapKey}`).not.toBeNull()
      const valueEl = row!.querySelector('.legacy-footer-legal-value')
      expect(valueEl, `Expected value span for ${nowrapKey}`).not.toBeNull()
      expect(valueEl!.className).toContain('whitespace-nowrap')
    }

    // Issuing authority can wrap naturally on word boundaries (not forced nowrap)
    const authorityValue = container.querySelector(
      '[data-testid="footer-business-reg-issuingAuthority"] .legacy-footer-legal-value',
    )
    expect(authorityValue).not.toBeNull()
    expect(authorityValue!.className).not.toContain('whitespace-nowrap')
  })

  it('keeps phone single-line with whitespace-nowrap, keeps contact chips full-width, and prevents multi-column menu splitting at xl', () => {
    act(() => {
      root.render(<SiteFooter {...FULL_FOOTER_PROPS} />)
    })

    const phoneChip = container.querySelector('[data-testid="footer-contact-phone"]')
    expect(phoneChip).not.toBeNull()
    const phoneValue = phoneChip!.querySelector('span:last-child')
    expect(phoneValue?.className).toContain('whitespace-nowrap')

    const emailChip = container.querySelector('[data-testid="footer-contact-email"]')
    expect(emailChip).not.toBeNull()
    const emailValue = emailChip!.querySelector('span:last-child')
    // Must not force unconditional break-all when email fits; only wrap/break if overflowing
    expect(emailValue?.className).not.toContain('break-all')
    expect(emailValue?.className).toContain('[overflow-wrap:anywhere]')

    // Contact chip container stacks full-width cards so phone/email never get squeezed into half a column
    const chipContainer = phoneChip!.parentElement
    expect(chipContainer?.className).toContain('grid-cols-1')
    expect(chipContainer?.className).not.toContain('sm:grid-cols-2')

    // Menu block does not split into 2 narrow sub-columns inside the 4-column xl layout
    const menuInner = container.querySelector('[data-testid="footer-block-menu"] > div')
    expect(menuInner?.className).toContain('xl:grid-cols-1')
  })

  it('aligns mobile legal details collapse breakpoint to <= 767px (expanded at 768px 2x2 grid)', () => {
    const legalSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/layout/FooterLegalDetails.tsx'),
      'utf8',
    )
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/app/(site)/styles.css'), 'utf8')

    expect(legalSrc).toContain('(min-width: 768px)')
    expect(css).toContain('@media (max-width: 767px)')
  })
})
