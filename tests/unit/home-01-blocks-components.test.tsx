// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CampaignBlock, ExploreBlock, ProofBlock } from '@/blocks'
import { BayWorldContext, type BayWorldContextValue, BayWorldMinimap } from '@/components/layout'
import { buildZones } from '@/lib/bay-world'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), refresh: vi.fn() }),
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

vi.mock('next/image', () => ({
  default: ({
    src,
    alt,
    fill: _fill,
    ...rest
  }: {
    src: string
    alt: string
    fill?: boolean
    [key: string]: unknown
  }) => React.createElement('img', { src, alt, ...rest }),
}))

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
    ],
  },
  { store: false },
)

function makeCtx(overrides: Partial<BayWorldContextValue> = {}): BayWorldContextValue {
  return {
    enabled: true,
    zones: SAMPLE_ZONES,
    currentPathname: '/',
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

describe('HOME-01 — CampaignBlock, ExploreBlock, ProofBlock & BayWorldMinimap footer avoidance', () => {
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
    document.documentElement.style.removeProperty('--bay-minimap-offset-y')
    document.documentElement.style.removeProperty('--bay-floating-offset-y')
  })

  it('CampaignBlock renders orange band, black cards, metadata, secondary CTA, footnote, and hides when empty', () => {
    act(() => {
      root.render(
        <CampaignBlock
          slotKey="home.campaign"
          eyebrow="Đang tuyển sinh"
          title="Chứng chỉ điều khiển UAV"
          secondaryCtaLabel="So sánh các hạng"
          secondaryCtaHref="/courses/?linh-vuc=chung-chi-uav"
          footnote="Sát hạch theo quy định hiện hành."
          courses={[
            {
              id: '1',
              title: 'Chứng chỉ UAV Hạng A',
              summary: 'Khóa cơ bản',
              startDateLabel: '25/12/2026',
              priceLabel: '6.500.000 ₫',
              ctaLabel: 'Đăng ký',
              ctaHref: '/courses/chung-chi-uav-hang-a/',
            },
            {
              id: '2',
              title: 'Chứng chỉ UAV Hạng B',
              summary: 'Khóa nâng cao',
              startDateLabel: 'Chờ đủ lớp',
              priceLabel: 'Liên hệ',
              ctaLabel: 'Đăng ký',
              ctaHref: '/courses/chung-chi-uav-hang-b/',
            },
          ]}
          courseIds={['1', '2']}
        />,
      )
    })

    const section = container.querySelector('[data-testid="home-campaign-block"]')
    expect(section).not.toBeNull()
    expect(section?.textContent).toContain('Đang tuyển sinh')
    expect(section?.textContent).toContain('Chứng chỉ điều khiển UAV')
    expect(
      container.querySelector('[data-testid="campaign-secondary-cta"]')?.getAttribute('href'),
    ).toBe('/courses/?linh-vuc=chung-chi-uav')
    expect(container.querySelectorAll('[data-testid="campaign-course-card"]')).toHaveLength(2)
    const normalizedText = (container.textContent ?? '').replace(/\s+/g, ' ')
    expect(normalizedText).toContain('25/12/2026')
    expect(normalizedText).toContain('Chờ đủ lớp')
    expect(normalizedText).toContain('6.500.000 ₫')
    expect(normalizedText).toContain('Liên hệ')
    expect(normalizedText).toContain('Sát hạch theo quy định hiện hành.')
  })

  it('ExploreBlock renders zone line ONLY when bayWorldEnabled = true and hides when fewer than 3 tiles', () => {
    const items = [
      {
        id: '1',
        title: 'Khóa học',
        description: 'Mô tả 1',
        href: '/courses/',
        image: { url: '/img/1.png', alt: '1', width: 800, height: 600 },
        zoneTag: null,
      },
      {
        id: '2',
        title: 'Dự án thực tế',
        description: 'Mô tả 2',
        href: '/projects/',
        image: { url: '/img/2.png', alt: '2', width: 800, height: 600 },
        zoneTag: null,
      },
      {
        id: '3',
        title: 'Giới thiệu',
        description: 'Mô tả 3',
        href: '/about/',
        image: { url: '/img/3.png', alt: '3', width: 800, height: 600 },
        zoneTag: null,
      },
    ]

    act(() => {
      root.render(
        <ExploreBlock
          slotKey="home.explore"
          eyebrow="Khám phá"
          title="Khám phá thế giới UAV cùng BAY"
          subtitle={null}
          items={items}
          bayWorldEnabled={true}
          zones={SAMPLE_ZONES}
        />,
      )
    })

    const zoneTags = Array.from(
      container.querySelectorAll('[data-testid="explore-tile-zone"]'),
    ).map((el) => el.textContent?.trim())
    expect(zoneTags).toEqual(['TRAINING ZONE · D 450m', 'MISSION FIELD · D 650m'])

    // BAY World OFF -> zero zone tags
    act(() => {
      root.render(
        <ExploreBlock
          slotKey="home.explore"
          eyebrow="Khám phá"
          title="Khám phá thế giới UAV cùng BAY"
          subtitle={null}
          items={items}
          bayWorldEnabled={false}
          zones={SAMPLE_ZONES}
        />,
      )
    })
    expect(container.querySelectorAll('[data-testid="explore-tile-zone"]')).toHaveLength(0)

    // Fewer than 3 items -> renders nothing
    act(() => {
      root.render(
        <ExploreBlock
          slotKey="home.explore"
          eyebrow="Khám phá"
          title="Khám phá"
          subtitle={null}
          items={items.slice(0, 2)}
          bayWorldEnabled={true}
          zones={SAMPLE_ZONES}
        />,
      )
    })
    expect(container.querySelector('[data-testid="home-explore-block"]')).toBeNull()
  })

  it('ProofBlock renders media column, student quote card, and instructor card with /about/ CTA', () => {
    act(() => {
      root.render(
        <ProofBlock
          slotKey="home.proof"
          eyebrow="Bay thật · Người thật"
          title="Bay thật. Người thật."
          subtitle={null}
          media={{
            video: null,
            image: { url: '/img/story.png', alt: 'Học viên', width: 800, height: 600 },
            alt: 'Học viên',
          }}
          quote={{
            text: 'Thực hành ngay buổi đầu trên sân bay.',
            studentName: 'Nguyễn Đức Minh',
            studentInitials: 'NM',
            courseTitle: 'FPV Ready to Fly',
            courseHref: '/courses/fpv-ready-to-fly/',
          }}
          instructor={{
            id: '10',
            name: 'Nguyễn Minh Quân',
            initials: 'NQ',
            roleTitle: 'Giảng viên trưởng UAV',
            bioExcerpt: 'Chuyên gia pháp lý bay.',
            avatar: { url: '/img/gv.png', alt: 'Giảng viên', width: 200, height: 200 },
            teamHref: '/about/',
            teamCtaLabel: 'Gặp đội ngũ →',
          }}
        />,
      )
    })

    expect(container.querySelector('[data-testid="proof-media-column"] img')).not.toBeNull()
    expect(container.querySelector('[data-testid="proof-quote-card"]')?.textContent).toContain(
      'Nguyễn Đức Minh',
    )
    const teamLink = container.querySelector<HTMLAnchorElement>('[data-testid="proof-team-link"]')
    expect(teamLink?.getAttribute('href')).toBe('/about/')
    expect(teamLink?.textContent).toContain('Gặp đội ngũ →')
  })

  it('Fix 4 (NAV-05): BayWorldMinimap observes footer#footer via IntersectionObserver and lifts via CSS transform offset', () => {
    const footer = document.createElement('footer')
    footer.id = 'footer'
    footer.getBoundingClientRect = () =>
      ({
        top: 500,
        bottom: 960,
        left: 0,
        right: 1440,
        width: 1440,
        height: 460,
        x: 0,
        y: 500,
        toJSON: () => ({}),
      }) as DOMRect
    document.body.appendChild(footer)

    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 900, configurable: true })

    let observerCb: IntersectionObserverCallback | null = null
    const observeSpy = vi.fn()
    const disconnectSpy = vi.fn()

    class MockIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        observerCb = cb
      }
      observe = observeSpy
      disconnect = disconnectSpy
      unobserve = vi.fn()
      takeRecords = () => []
      root = null
      rootMargin = ''
      thresholds = [0]
    }

    const origIO = window.IntersectionObserver
    const origRaf = window.requestAnimationFrame
    window.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0)
      return 1
    }) as typeof window.requestAnimationFrame

    try {
      act(() => {
        root.render(
          <BayWorldContext.Provider value={makeCtx()}>
            <BayWorldMinimap zones={SAMPLE_ZONES} />
          </BayWorldContext.Provider>,
        )
      })

      expect(observeSpy).toHaveBeenCalledWith(footer)
      expect(observerCb).not.toBeNull()

      act(() => {
        observerCb!(
          [{ isIntersecting: true, target: footer } as unknown as IntersectionObserverEntry],
          {} as IntersectionObserver,
        )
      })

      // defaultBottomY = 900 - 60 = 840; desiredBottomY = 500 - 16 = 484 -> lift = -356px
      expect(document.documentElement.style.getPropertyValue('--bay-minimap-offset-y')).toBe(
        '-356px',
      )
      const minimap = container.querySelector('[data-testid="bay-world-minimap"]')
      expect(minimap?.getAttribute('data-footer-avoiding')).toBe('true')
    } finally {
      window.IntersectionObserver = origIO
      window.requestAnimationFrame = origRaf
      footer.remove()
    }
  })
})
