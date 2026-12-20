// @vitest-environment jsdom
import fs from 'node:fs'
import path from 'node:path'

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ContactPageClient,
  type ContactCompanyInfoProps,
} from '@/components/contact/ContactPageClient'
import { SiteFooter } from '@/components/layout'
import { resolveInitialContactTab } from '@/lib/contact-page-data'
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

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

const BASE_COMPANY_INFO: ContactCompanyInfoProps = {
  siteName: 'BAY Academy',
  companyName: 'CÔNG TY TNHH FOV',
  address: 'Ngõ 219/16 Nguyễn Ngọc Vũ, Hà Nội',
  hotline: '0919 789 683',
  hotlineHref: 'tel:0919789683',
  email: 'lienhe@bayacademy.com.vn',
  zaloUrl: 'https://zalo.me/0919789683',
  map: {
    title: 'Vị trí',
    embedUrl: VALID_MAP_EMBED_URL,
  },
}

const BASE_FOOTER_PROPS: SiteFooterProps = {
  siteName: 'BAY Academy',
  logo: null,
  address: 'Ngõ 219/16 Nguyễn Ngọc Vũ, Hà Nội',
  company: {
    companyName: 'CÔNG TY TNHH FOV',
    tagline: null,
    businessRegRows: [],
    businessRegCards: [],
  },
  map: {
    title: 'Vị trí',
    embedUrl: VALID_MAP_EMBED_URL,
  },
  moitNoticeUrl: null,
  columns: [
    {
      title: 'Thông tin',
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
    email: 'lienhe@bayacademy.com.vn',
    zaloUrl: 'https://zalo.me/0919789683',
    socialLinks: [],
  },
}

describe('UI-07 — Contact Google Maps iframe, ?type=complaint query support, CSP & Footer links', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    window.history.replaceState(null, '', '/contact/')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  describe('resolveInitialContactTab (?type=complaint and legacy ?tab=complaint)', () => {
    it('resolves complaint from ?type=complaint or ?tab=complaint and defaults to contact otherwise', () => {
      expect(resolveInitialContactTab({ type: 'complaint' })).toBe('complaint')
      expect(resolveInitialContactTab({ type: ' COMPLAINT ' })).toBe('complaint')
      expect(resolveInitialContactTab({ type: ['complaint', 'contact'] })).toBe('complaint')
      expect(resolveInitialContactTab({ tab: 'complaint' })).toBe('complaint')
      expect(resolveInitialContactTab({ type: 'contact', tab: 'complaint' })).toBe('contact')
      expect(resolveInitialContactTab({ type: 'other' })).toBe('contact')
      expect(resolveInitialContactTab({})).toBe('contact')
      expect(resolveInitialContactTab(undefined)).toBe('contact')
    })
  })

  describe('ContactPageClient Google Maps iframe validation', () => {
    it('renders map iframe with title, loading="lazy", and referrerPolicy when URL is valid', () => {
      act(() => {
        root.render(
          <ContactPageClient
            initialTab="contact"
            companyInfo={BASE_COMPANY_INFO}
            startedAt={Date.now() - 10_000}
          />,
        )
      })

      const iframe = container.querySelector(
        '[data-testid="contact-map-iframe"]',
      ) as HTMLIFrameElement | null
      expect(iframe).not.toBeNull()
      expect(iframe!.getAttribute('src')).toBe(VALID_MAP_EMBED_URL)
      expect(iframe!.getAttribute('title')).toBeTruthy()
      expect(iframe!.getAttribute('loading')).toBe('lazy')
      expect(iframe!.getAttribute('referrerpolicy')).toBe('no-referrer-when-downgrade')
    })

    it('hides map block without throwing or displaying an error when URL is invalid', () => {
      const invalidUrls = [
        'http://www.google.com/maps/embed?pb=!1m18',
        'https://evil.example/maps/embed?pb=!1m18',
        'https://www.google.com/maps/place/Hanoi',
        'https://www.google.com/maps/embed?pb=',
        'https://www.google.com/maps/embed?q=Hanoi',
        'javascript:alert(1)',
        'not-a-valid-url',
      ]

      for (const badUrl of invalidUrls) {
        act(() => {
          root.render(
            <ContactPageClient
              initialTab="contact"
              companyInfo={{
                ...BASE_COMPANY_INFO,
                map: { title: 'Vị trí', embedUrl: badUrl },
              }}
              startedAt={Date.now() - 10_000}
            />,
          )
        })

        expect(
          container.querySelector('[data-testid="contact-map-iframe"]'),
          `Invalid URL "${badUrl}" must not render iframe`,
        ).toBeNull()
        expect(container.querySelector('[data-testid="contact-map-card"]')).toBeNull()
        expect(container.querySelector('[data-testid="contact-form-error"]')).toBeNull()
      }
    })

    it('hides map block cleanly without error when map is null or empty', () => {
      for (const mapValue of [
        null,
        { title: 'Vị trí', embedUrl: '' },
        { title: '', embedUrl: '   ' },
      ]) {
        act(() => {
          root.render(
            <ContactPageClient
              initialTab="contact"
              companyInfo={{ ...BASE_COMPANY_INFO, map: mapValue }}
              startedAt={Date.now() - 10_000}
            />,
          )
        })

        expect(container.querySelector('[data-testid="contact-map-iframe"]')).toBeNull()
        expect(container.querySelector('[data-testid="contact-map-card"]')).toBeNull()
        expect(container.querySelector('[data-testid="contact-form-error"]')).toBeNull()
      }
    })

    it('pre-selects complaint mode, preserves validation, updates when initialTab changes, and clears ?type= on tab switch', async () => {
      window.history.replaceState(null, '', '/contact/?type=complaint')
      const fetchMock = vi.fn()
      vi.stubGlobal('fetch', fetchMock)

      act(() => {
        root.render(
          <ContactPageClient
            initialTab="complaint"
            companyInfo={BASE_COMPANY_INFO}
            startedAt={Date.now() - 10_000}
          />,
        )
      })

      const complaintTab = container.querySelector(
        '[data-testid="contact-tab-complaint"]',
      ) as HTMLButtonElement
      const contactTab = container.querySelector(
        '[data-testid="contact-tab-contact"]',
      ) as HTMLButtonElement
      expect(complaintTab.getAttribute('aria-selected')).toBe('true')
      expect(container.querySelector('input[name="relatedRegistrationCode"]')).not.toBeNull()

      // Validation still blocks empty submit
      const form = container.querySelector('[data-testid="contact-form"]') as HTMLFormElement
      await act(async () => {
        form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
        await Promise.resolve()
      })
      expect(container.querySelector('[data-testid="contact-form-error"]')).not.toBeNull()
      expect(fetchMock).not.toHaveBeenCalled()

      // Clicking "Liên hệ" clears ?type=complaint from URL
      act(() => {
        contactTab.click()
      })
      expect(contactTab.getAttribute('aria-selected')).toBe('true')
      expect(window.location.search).toBe('')

      // Prop change from client navigation (e.g. arriving at /contact/ then clicking footer "Khiếu nại")
      act(() => {
        root.render(
          <ContactPageClient
            initialTab="contact"
            companyInfo={BASE_COMPANY_INFO}
            startedAt={Date.now() - 10_000}
          />,
        )
      })
      expect(contactTab.getAttribute('aria-selected')).toBe('true')

      act(() => {
        root.render(
          <ContactPageClient
            initialTab="complaint"
            companyInfo={BASE_COMPANY_INFO}
            startedAt={Date.now() - 10_000}
          />,
        )
      })
      expect(complaintTab.getAttribute('aria-selected')).toBe('true')
    })
  })

  describe('SiteFooter links ("Liên hệ" & "Khiếu nại") and defensive map handling', () => {
    it('renders "Liên hệ" (/contact/) and "Khiếu nại" (/contact/?type=complaint) links in footer', () => {
      act(() => {
        root.render(<SiteFooter {...BASE_FOOTER_PROPS} />)
      })

      const contactLink = container.querySelector(
        '[data-testid="footer-link-contact"]',
      ) as HTMLAnchorElement | null
      const complaintLink = container.querySelector(
        '[data-testid="footer-link-complaint"]',
      ) as HTMLAnchorElement | null

      expect(contactLink).not.toBeNull()
      expect(contactLink!.textContent?.trim()).toBe('Liên hệ')
      expect(contactLink!.getAttribute('href')).toBe('/contact/')

      expect(complaintLink).not.toBeNull()
      expect(complaintLink!.textContent?.trim()).toBe('Khiếu nại')
      expect(complaintLink!.getAttribute('href')).toBe('/contact/?type=complaint')
    })

    it('hides footer map iframe defensively if passed an invalid URL', () => {
      act(() => {
        root.render(
          <SiteFooter
            {...BASE_FOOTER_PROPS}
            map={{ title: 'Vị trí', embedUrl: 'https://evil.example/embed' }}
          />,
        )
      })

      expect(container.querySelector('[data-testid="footer-map-iframe"]')).toBeNull()
      expect(container.querySelector('[data-testid="footer-block-map"]')).toBeNull()
    })
  })

  describe('CSP frame-src allows https://www.google.com', () => {
    it('verifies next.config.ts and Caddyfile explicitly allow https://www.google.com in frame-src', () => {
      const rootDir = path.resolve(import.meta.dirname, '../..')
      const nextConfig = fs.readFileSync(path.join(rootDir, 'next.config.ts'), 'utf8')
      const caddyfile = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8')

      expect(nextConfig).toMatch(/frame-src[^";\n]*https:\/\/www\.google\.com/)
      expect(caddyfile).toMatch(/frame-src[^";\n]*https:\/\/www\.google\.com/)
    })
  })
})
