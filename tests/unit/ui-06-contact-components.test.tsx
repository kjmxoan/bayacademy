// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ContactPageClient,
  type ContactCompanyInfoProps,
} from '@/components/contact/ContactPageClient'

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

const sampleCompanyInfo: ContactCompanyInfoProps = {
  siteName: 'BAY Academy',
  companyName: 'CÔNG TY TNHH FOV',
  address: '123 Đường Bay, Quận 1, TP. Hồ Chí Minh',
  hotline: '0919 789 683',
  hotlineHref: 'tel:0919789683',
  email: 'lienhe@bayacademy.com.vn',
  zaloUrl: 'https://zalo.me/0919789683',
  map: {
    title: 'Vị trí',
    embedUrl: 'https://www.google.com/maps/embed?pb=test-embed',
  },
}

function setNativeInputValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    element instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  setter?.call(element, value)
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

describe('UI-06 — ContactPageClient (accessible tabs, URL sync, complaint field, non-reloading submit)', () => {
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

  it('renders accessible tablist, supports ArrowRight/ArrowLeft/Home/End keyboard switching, syncs ?tab=complaint on URL, and toggles relatedRegistrationCode', () => {
    act(() => {
      root.render(
        <ContactPageClient
          initialTab="contact"
          companyInfo={sampleCompanyInfo}
          startedAt={Date.now() - 10_000}
        />,
      )
    })

    const tablist = container.querySelector('[role="tablist"]')
    expect(tablist).not.toBeNull()

    const contactTab = container.querySelector(
      '[data-testid="contact-tab-contact"]',
    ) as HTMLButtonElement
    const complaintTab = container.querySelector(
      '[data-testid="contact-tab-complaint"]',
    ) as HTMLButtonElement

    expect(contactTab.getAttribute('aria-selected')).toBe('true')
    expect(complaintTab.getAttribute('aria-selected')).toBe('false')
    expect(container.querySelector('input[name="relatedRegistrationCode"]')).toBeNull()

    // Company info rendered dynamically from SiteSettings
    expect(container.textContent).toContain('CÔNG TY TNHH FOV')
    expect(container.textContent).toContain('0919 789 683')
    expect(container.textContent).toContain('lienhe@bayacademy.com.vn')
    expect(container.querySelector('[data-testid="contact-map-iframe"]')?.getAttribute('src')).toBe(
      'https://www.google.com/maps/embed?pb=test-embed',
    )

    // ArrowRight switches to Khiếu nại and updates URL to ?tab=complaint
    act(() => {
      contactTab.focus()
      contactTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })

    expect(complaintTab.getAttribute('aria-selected')).toBe('true')
    expect(contactTab.getAttribute('aria-selected')).toBe('false')
    expect(document.activeElement).toBe(complaintTab)
    expect(window.location.search).toBe('?tab=complaint')
    expect(container.querySelector('input[name="relatedRegistrationCode"]')).not.toBeNull()

    // ArrowLeft switches back to Liên hệ and removes ?tab=complaint
    act(() => {
      complaintTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    })

    expect(contactTab.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(contactTab)
    expect(window.location.search).toBe('')
    expect(container.querySelector('input[name="relatedRegistrationCode"]')).toBeNull()

    // End jumps to Khiếu nại; Home jumps back to Liên hệ
    act(() => {
      contactTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
    })
    expect(complaintTab.getAttribute('aria-selected')).toBe('true')
    expect(window.location.search).toBe('?tab=complaint')

    act(() => {
      complaintTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }))
    })
    expect(contactTab.getAttribute('aria-selected')).toBe('true')
    expect(window.location.search).toBe('')
  })

  it('submits valid complaint via POST /api/contact-requests without reloading and displays confirmation code', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        ok: true,
        code: 'LH-2612-TEST',
        type: 'complaint',
        message: 'Đã tiếp nhận yêu cầu của bạn.',
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

    act(() => {
      root.render(
        <ContactPageClient
          initialTab="complaint"
          companyInfo={sampleCompanyInfo}
          startedAt={Date.now() - 10_000}
        />,
      )
    })

    const fullNameInput = container.querySelector('input[name="fullName"]') as HTMLInputElement
    const phoneInput = container.querySelector('input[name="phone"]') as HTMLInputElement
    const emailInput = container.querySelector('input[name="email"]') as HTMLInputElement
    const codeInput = container.querySelector(
      'input[name="relatedRegistrationCode"]',
    ) as HTMLInputElement
    const subjectInput = container.querySelector('input[name="subject"]') as HTMLInputElement
    const messageInput = container.querySelector('textarea[name="message"]') as HTMLTextAreaElement
    const consentCheckbox = container.querySelector(
      'input[name="consentConfirmed"]',
    ) as HTMLInputElement
    const form = container.querySelector('[data-testid="contact-form"]') as HTMLFormElement

    act(() => {
      setNativeInputValue(fullNameInput, 'Nguyễn Văn Hùng')
      setNativeInputValue(phoneInput, '0919 789 683')
      setNativeInputValue(emailInput, 'hung@example.com')
      setNativeInputValue(codeInput, 'BAY-2612-ABCD')
      setNativeInputValue(subjectInput, 'Khiếu nại lịch khai giảng')
      setNativeInputValue(messageInput, 'Nhờ kiểm tra lại lịch học cuối tuần.')
      consentCheckbox.click()
    })

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      await Promise.resolve()
    })

    const confirmBox = container.querySelector('[data-testid="contact-confirmation-box"]')
    const confirmCode = container.querySelector('[data-testid="contact-confirmation-code"]')
    expect(confirmBox).not.toBeNull()
    expect(confirmCode?.textContent).toContain('LH-2612-TEST')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/api/contact-requests')
    expect(init.method).toBe('POST')
    const sentBody = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(sentBody.type).toBe('complaint')
    expect(sentBody.relatedRegistrationCode).toBe('BAY-2612-ABCD')
    expect(sentBody.consentConfirmed).toBe(true)
  })
})
