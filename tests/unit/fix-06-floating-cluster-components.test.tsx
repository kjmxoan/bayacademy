// @vitest-environment jsdom

import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let mockedPathname = '/'

vi.mock('next/navigation', () => ({
  usePathname: () => mockedPathname,
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}))

import { CampaignBlock } from '@/blocks/CampaignBlock'
import { ClosingCtaBand } from '@/blocks/ClosingCtaBand'
import { BayWorldContext, type BayWorldContextValue } from '@/components/layout/BayWorldContext'
import { FloatingCluster } from '@/components/layout/FloatingCluster'
import { buildZones } from '@/lib/bay-world'

const SAMPLE_ZONES = buildZones(
  {
    bayWorld: { enabled: true, homeLabel: 'HOMEPOINT' },
    header: [
      {
        label: 'Khóa học',
        href: '/courses/',
        zoneCode: 'TRAINING ZONE',
        distanceM: 450,
        headingDeg: 315,
        mapLabelSide: 'left',
      },
    ],
  },
  {},
)

function makeCtx(overrides: Partial<BayWorldContextValue> = {}): BayWorldContextValue {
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

describe('FIX-06 FloatingCluster component & primary CTA avoid markers', () => {
  let container: HTMLDivElement
  let root: Root
  const originalMatchMedia = window.matchMedia
  const originalIO = window.IntersectionObserver
  const originalRaf = window.requestAnimationFrame

  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    mockedPathname = '/'
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => {
      root.unmount()
    })
    container.remove()
    window.matchMedia = originalMatchMedia
    window.IntersectionObserver = originalIO
    window.requestAnimationFrame = originalRaf
    vi.useRealTimers()
  })

  function mockMobileViewport(isMobile: boolean) {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: isMobile ? 390 : 1440,
    })
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: isMobile ? 844 : 900,
    })
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('max-width: 699px') ? isMobile : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }))
  }

  it('renders FloatingContacts + circular map button inside one container with map button at the bottom', () => {
    mockMobileViewport(true)
    const openMap = vi.fn()

    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ openBayWorldMap: openMap })}>
          <FloatingCluster
            floating={{
              messengerUrl: 'https://m.me/bayacademy',
              zaloUrl: 'https://zalo.me/0900000000',
              visible: true,
            }}
            zones={SAMPLE_ZONES}
            bayWorldEnabled
          />
        </BayWorldContext.Provider>,
      )
    })

    const cluster = container.querySelector<HTMLElement>('[data-testid="floating-cluster"]')
    expect(cluster).not.toBeNull()
    expect(cluster!.children.length).toBe(2)
    expect(cluster!.children[0]!.getAttribute('data-testid')).toBe('floating-contacts')
    expect(cluster!.children[1]!.getAttribute('data-testid')).toBe('bay-world-minimap')

    const mapBtn = cluster!.querySelector<HTMLButtonElement>('[data-testid="bay-world-minimap"]')
    expect(mapBtn?.getAttribute('aria-label')).toBe('Mở bản đồ BAY World')
    expect(mapBtn?.querySelector('.bay-world-minimap-mobile-icon')).not.toBeNull()

    act(() => {
      mapBtn!.click()
    })
    expect(openMap).toHaveBeenCalledTimes(1)
  })

  it('omits map button when bayWorldEnabled is false or on clean mode routes (/login/, /courses/[slug]/)', () => {
    mockMobileViewport(true)

    // BAY World disabled -> contacts only
    act(() => {
      root.render(
        <FloatingCluster
          floating={{ messengerUrl: null, zaloUrl: 'https://zalo.me/0900000000', visible: true }}
          bayWorldEnabled={false}
        />,
      )
    })
    expect(container.querySelector('[data-testid="floating-cluster"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="floating-contacts"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="bay-world-minimap"]')).toBeNull()

    // Clean route -> contacts only, no map button
    mockedPathname = '/login/'
    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx({ currentPathname: '/login/' })}>
          <FloatingCluster
            floating={{ messengerUrl: null, zaloUrl: 'https://zalo.me/0900000000', visible: true }}
            zones={SAMPLE_ZONES}
            bayWorldEnabled
          />
        </BayWorldContext.Provider>,
      )
    })
    expect(container.querySelector('[data-testid="floating-contacts"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="bay-world-minimap"]')).toBeNull()
  })

  it('sets aria-hidden and tabIndex=-1 on descendants when mobile scroll hides cluster and reveals after 1.2s idle', () => {
    vi.useFakeTimers()
    mockMobileViewport(true)
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }) as typeof window.requestAnimationFrame

    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 3200,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 100,
    })

    act(() => {
      root.render(
        <BayWorldContext.Provider value={makeCtx()}>
          <FloatingCluster
            floating={{ messengerUrl: null, zaloUrl: 'https://zalo.me/0900000000', visible: true }}
            zones={SAMPLE_ZONES}
            bayWorldEnabled
          />
        </BayWorldContext.Provider>,
      )
    })

    const cluster = container.querySelector<HTMLElement>('[data-testid="floating-cluster"]')!
    const zalo = container.querySelector<HTMLAnchorElement>('[data-testid="floating-zalo"]')!
    const mapBtn = container.querySelector<HTMLButtonElement>('[data-testid="bay-world-minimap"]')!

    expect(cluster.getAttribute('data-floating-hidden')).toBeNull()
    expect(cluster.getAttribute('aria-hidden')).toBeNull()
    expect(zalo.getAttribute('tabindex')).toBeNull()
    expect(mapBtn.getAttribute('tabindex')).toBeNull()

    // Scroll down > 24px -> hides cluster and disables keyboard focus
    act(() => {
      window.scrollY = 180
      window.dispatchEvent(new Event('scroll'))
    })

    expect(cluster.getAttribute('data-floating-hidden')).toBe('true')
    expect(cluster.getAttribute('aria-hidden')).toBe('true')
    expect(zalo.getAttribute('tabindex')).toBe('-1')
    expect(mapBtn.getAttribute('tabindex')).toBe('-1')

    // Idle > 1.2s -> reappears
    act(() => {
      vi.advanceTimersByTime(1250)
    })

    expect(cluster.getAttribute('data-floating-hidden')).toBeNull()
    expect(cluster.getAttribute('aria-hidden')).toBeNull()
    expect(zalo.getAttribute('tabindex')).toBeNull()
    expect(mapBtn.getAttribute('tabindex')).toBeNull()
  })

  it('ignores mobile scroll events while mobile menu dialog or BAY World map dialog is open', () => {
    mockMobileViewport(true)
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }) as typeof window.requestAnimationFrame

    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 3200,
    })
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      writable: true,
      value: 100,
    })

    // 1. Mobile menu dialog open in DOM -> scroll does not hide cluster
    const menuDialog = document.createElement('div')
    menuDialog.setAttribute('role', 'dialog')
    menuDialog.setAttribute('aria-modal', 'true')
    document.body.appendChild(menuDialog)

    try {
      act(() => {
        root.render(
          <BayWorldContext.Provider value={makeCtx({ isMapOpen: false })}>
            <FloatingCluster
              floating={{
                messengerUrl: null,
                zaloUrl: 'https://zalo.me/0900000000',
                visible: true,
              }}
              zones={SAMPLE_ZONES}
              bayWorldEnabled
            />
          </BayWorldContext.Provider>,
        )
      })

      const cluster = container.querySelector<HTMLElement>('[data-testid="floating-cluster"]')!
      act(() => {
        window.scrollY = 400
        window.dispatchEvent(new Event('scroll'))
      })
      expect(cluster.getAttribute('data-floating-hidden')).toBeNull()

      // 2. Remove dialog, set isMapOpen=true -> scroll still ignored
      menuDialog.remove()
      act(() => {
        root.render(
          <BayWorldContext.Provider value={makeCtx({ isMapOpen: true })}>
            <FloatingCluster
              floating={{
                messengerUrl: null,
                zaloUrl: 'https://zalo.me/0900000000',
                visible: true,
              }}
              zones={SAMPLE_ZONES}
              bayWorldEnabled
            />
          </BayWorldContext.Provider>,
        )
      })

      act(() => {
        window.scrollY = 700
        window.dispatchEvent(new Event('scroll'))
      })
      expect(cluster.getAttribute('data-floating-hidden')).toBeNull()
    } finally {
      menuDialog.remove()
    }
  })

  it('temporarily hides mobile cluster via IntersectionObserver when overlapping a data-floating-avoid CTA', () => {
    mockMobileViewport(true)

    const avoidTarget = document.createElement('a')
    avoidTarget.setAttribute('data-floating-avoid', 'true')
    document.body.appendChild(avoidTarget)

    let ioCallback: IntersectionObserverCallback | null = null
    const observed: Element[] = []
    class MockIO {
      constructor(cb: IntersectionObserverCallback) {
        ioCallback = cb
      }
      observe(el: Element) {
        observed.push(el)
      }
      disconnect() {}
      unobserve() {}
    }
    window.IntersectionObserver = MockIO as unknown as typeof IntersectionObserver

    try {
      act(() => {
        root.render(
          <BayWorldContext.Provider value={makeCtx()}>
            <FloatingCluster
              floating={{
                messengerUrl: null,
                zaloUrl: 'https://zalo.me/0900000000',
                visible: true,
              }}
              zones={SAMPLE_ZONES}
              bayWorldEnabled
            />
          </BayWorldContext.Provider>,
        )
      })

      expect(observed).toContain(avoidTarget)
      const cluster = container.querySelector<HTMLElement>('[data-testid="floating-cluster"]')!
      expect(cluster.getAttribute('data-floating-hidden')).toBeNull()

      act(() => {
        ioCallback!(
          [{ isIntersecting: true, target: avoidTarget } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        )
      })
      expect(cluster.getAttribute('data-floating-hidden')).toBe('true')
      expect(cluster.getAttribute('data-floating-reason')).toBe('avoid-cta')

      act(() => {
        ioCallback!(
          [{ isIntersecting: false, target: avoidTarget } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        )
      })
      expect(cluster.getAttribute('data-floating-hidden')).toBeNull()
    } finally {
      avoidTarget.remove()
    }
  })

  it('marks CampaignBlock and ClosingCtaBand primary CTA buttons with data-floating-avoid="true"', () => {
    act(() => {
      root.render(
        <>
          <CampaignBlock
            slotKey="home.campaign"
            eyebrow="Đang tuyển sinh"
            title="Chứng chỉ điều khiển UAV"
            secondaryCtaLabel="So sánh các hạng"
            secondaryCtaHref="/courses/"
            footnote="Ghi chú"
            courseIds={['1']}
            courses={[
              {
                id: '1',
                title: 'Chứng chỉ Hạng A',
                summary: 'Mô tả',
                startDateLabel: '12/01/2027',
                priceLabel: '6.500.000 ₫',
                ctaLabel: 'Đăng ký',
                ctaHref: '/courses/hang-a/',
              },
            ]}
          />
          <ClosingCtaBand />
        </>,
      )
    })

    const campaignCta = container.querySelector('[data-testid="campaign-course-cta"]')
    expect(campaignCta?.getAttribute('data-floating-avoid')).toBe('true')

    const closingCta = container.querySelector('#closing-cta a[data-floating-avoid="true"]')
    expect(closingCta).not.toBeNull()
  })
})
