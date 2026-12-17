// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SiteHeader } from '@/components/layout'
import { ENABLE_HEADER_SEARCH } from '@/components/layout/SiteHeader'
import type { SiteHeaderProps } from '@/lib/layout-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const pushMock = vi.fn()

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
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

const HEADER_PROPS: SiteHeaderProps = {
  siteName: 'BAY Academy',
  logo: null,
  navItems: [
    { label: 'Khóa học', href: '/courses/', openInNewTab: false, children: [] },
    { label: 'Cộng đồng', href: '/community/', openInNewTab: false, children: [] },
    { label: 'Về BAY', href: '/about/', openInNewTab: false, children: [] },
  ],
  hotline: '0919 789 683',
  hotlineHref: 'tel:0919789683',
  ctaLabel: 'Đăng ký tư vấn',
  ctaHref: '/courses/',
  ctaExternal: false,
}

describe('UI-05 — Header SearchOverlay (open/close, debounce, arrow navigation, Enter, Escape, focus restoration)', () => {
  let container: HTMLDivElement
  let root: Root
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.useFakeTimers()
    pushMock.mockReset()
    fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        query: 'uav',
        suggestions: [
          {
            title: 'Chứng chỉ UAV Hạng A',
            type: 'khoa-hoc',
            typeLabel: 'Khóa học',
            href: '/courses/chung-chi-uav-hang-a/',
          },
          {
            title: 'Luật bay UAV 2026',
            type: 'bai-viet',
            typeLabel: 'Bài viết',
            href: '/blog/luat-bay-uav-2026/',
          },
        ],
      }),
    }))
    vi.stubGlobal('fetch', fetchMock)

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
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('enables header search triggers, opens overlay with scroll lock + auto-focus, closes on Escape restoring focus', () => {
    expect(ENABLE_HEADER_SEARCH).toBe(true)

    act(() => {
      root.render(React.createElement(SiteHeader, HEADER_PROPS))
    })

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="header-search-trigger"]',
    )
    const mobileTrigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="mobile-search-btn"]',
    )
    expect(trigger).not.toBeNull()
    expect(mobileTrigger).not.toBeNull()

    // Open overlay via desktop pill trigger
    act(() => {
      trigger!.focus()
      trigger!.click()
    })

    const overlay = document.querySelector<HTMLElement>('[data-testid="search-overlay"]')
    const input = document.querySelector<HTMLInputElement>('[data-testid="search-overlay-input"]')
    expect(overlay).not.toBeNull()
    expect(overlay?.getAttribute('role')).toBe('dialog')
    expect(overlay?.getAttribute('aria-modal')).toBe('true')
    expect(document.body.style.overflow).toBe('hidden')
    expect(document.activeElement).toBe(input)

    // Close via Escape -> unlocks scroll and restores focus to trigger button
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(document.querySelector('[data-testid="search-overlay"]')).toBeNull()
    expect(document.body.style.overflow).toBe('')
    expect(document.activeElement).toBe(trigger)
  })

  it('debounces >= 2 char queries by 250ms, navigates suggestions via ArrowDown/ArrowUp, and routes on Enter', async () => {
    act(() => {
      root.render(React.createElement(SiteHeader, HEADER_PROPS))
    })

    const trigger = container.querySelector<HTMLButtonElement>(
      '[data-testid="header-search-trigger"]',
    )!
    act(() => {
      trigger.click()
    })

    const input = document.querySelector<HTMLInputElement>('[data-testid="search-overlay-input"]')!
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!

    // 1 char -> should NOT fetch API even after 300ms
    act(() => {
      nativeSetter.call(input, 'u')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(fetchMock).toHaveBeenCalledTimes(0)

    // 3 chars -> debounces 250ms, fetches suggest API, displays 2 options
    act(() => {
      nativeSetter.call(input, 'uav')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200)
    })
    expect(fetchMock).toHaveBeenCalledTimes(0)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100)
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/search/suggest?q=uav')

    const options = document.querySelectorAll('[role="option"]')
    expect(options).toHaveLength(2)

    // ArrowDown highlights first option, second ArrowDown highlights second, Enter navigates to second
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(input.getAttribute('aria-activedescendant')).toBe('search-suggestion-0')

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
    })
    expect(input.getAttribute('aria-activedescendant')).toBe('search-suggestion-1')

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(pushMock).toHaveBeenCalledWith('/blog/luat-bay-uav-2026/')
    expect(document.querySelector('[data-testid="search-overlay"]')).toBeNull()

    // Re-open, type query, press Enter with no active suggestion -> goes to /search/?q=...
    act(() => {
      trigger.click()
    })
    const input2 = document.querySelector<HTMLInputElement>('[data-testid="search-overlay-input"]')!
    act(() => {
      nativeSetter.call(input2, 'flycam')
      input2.dispatchEvent(new Event('input', { bubbles: true }))
    })
    act(() => {
      input2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    expect(pushMock).toHaveBeenCalledWith('/search/?q=flycam')
  })
})
