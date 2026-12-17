// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CourseConsultButton } from '@/components/course/CourseConsultButton'
import { CourseCurriculumAccordion } from '@/components/course/CourseCurriculumAccordion'
import { CourseTuitionCard } from '@/components/course/CourseTuitionCard'
import { DetailHero, RelatedItemsSection } from '@/components/detail'
import type { ListingCardItem } from '@/components/listing'
import type { CourseDetailProps } from '@/lib/course-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill: _fill, fetchPriority: _fp, ...rest } = props
    return React.createElement('img', rest)
  },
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

function mockMatchMedia(reducedMotion: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? reducedMotion : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

const SAMPLE_COURSE: CourseDetailProps = {
  id: '1',
  title: 'Chứng chỉ UAV Hạng A',
  slug: 'chung-chi-uav-hang-a',
  isDraft: false,
  summary: 'Đào tạo vận hành UAV chuẩn an toàn và pháp lý.',
  heroImage: null,
  learningModeLabel: 'Kết hợp (Hybrid)',
  levelLabel: 'Cơ bản (Người mới)',
  durationLabel: '3 ngày thực chiến',
  terms: [{ id: '1', name: 'Hạng A', slug: 'hang-a', href: '/courses/?linh-vuc=hang-a' }],
  priceLabel: 'Từ 6.500.000 ₫',
  acceptsWaitlist: true,
  hasDisplayedClasses: true,
  hasAcceptingClasses: true,
  openClassCount: 2,
  nowIso: '2026-12-17T00:00:00.000Z',
  waitlistThreshold: 5,
  availableLocations: [{ id: '1', name: 'Hà Nội', city: 'Hà Nội', label: 'Hà Nội' }],
  consentText: 'Tôi đồng ý theo Chính sách bảo mật.',
  privacyPolicyHref: '/p/chinh-sach-bao-mat/',
  intro: null,
  outcomes: null,
  audienceNote: null,
  prerequisites: null,
  curriculum: null,
  certificateInfo: null,
  instructors: [],
  faq: [],
  classes: [
    {
      id: '10',
      name: 'UAV A - K01',
      startDateLabel: '07/01/2027',
      startDayNumber: '07',
      startMonthShort: 'TH01',
      endDateLabel: '09/01/2027',
      weekdayLabel: 'Thứ Năm',
      locationId: '1',
      locationLabel: 'Hà Nội',
      locationAddress: null,
      scheduleNote: 'Sáng 08:00–11:30',
      priceVnd: 6_500_000,
      priceLabel: '6.500.000 ₫',
      enrollmentStatus: 'almost_full',
      capacity: 10,
      seatsTaken: 8,
      seatsLeft: 2,
      occupancyPercent: 80,
      seatProgressTone: 'warning',
      seatProgressLabel: 'Còn 2/10 chỗ',
      postponed: false,
      postponedNote: null,
      badge: { label: 'Còn 2 chỗ', tone: 'warning' },
      canRegister: true,
      ctaMode: 'class',
      ctaLabel: 'Đăng ký',
    },
  ],
  pastClasses: [],
  waitlistGroups: [],
  stories: null,
  testimonials: null,
  relatedProjects: [],
  contact: {
    zaloUrl: 'https://zalo.me/0900000000',
    hotline: '0900 000 000',
    hotlineHref: 'tel:0900000000',
  },
}

const SAMPLE_RELATED: ListingCardItem[] = [
  {
    id: 'p1',
    title: 'Luật bay UAV 2026',
    href: '/blog/luat-bay-uav-2026/',
    categoryLabel: 'Kiến thức',
    summary: 'Quy định xin phép bay hợp pháp.',
    meta: '10/12/2026',
    image: null,
  },
  {
    id: 'p2',
    title: 'Chọn Flycam cho người mới',
    href: '/blog/chon-flycam/',
    categoryLabel: 'Kiến thức',
    summary: 'Tiêu chí chọn thiết bị phù hợp.',
    meta: '09/12/2026',
    image: null,
  },
  {
    id: 'p3',
    title: 'An toàn pin LiPo FPV',
    href: '/blog/an-toan-pin-lipo/',
    categoryLabel: 'Kiến thức',
    summary: 'Hướng dẫn bảo quản và sạc pin.',
    meta: '08/12/2026',
    image: null,
  },
]

describe('UI-04 — Detail page components (DetailHero, CurriculumAccordion, ConsultButton, TuitionCard, RelatedItems)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockMatchMedia(false)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('DetailHero renders dark theme, "← Khám phá BAY" back link, orange mono eyebrow, H1, and mono metadata', async () => {
    await act(async () => {
      root.render(
        <DetailHero
          backHref="/blog/"
          backLabel="← Khám phá BAY"
          eyebrow="BAY ACADEMY / KIẾN THỨC"
          title="Quy định pháp lý bay UAV mới nhất"
          summary="Tổng hợp hồ sơ và thủ tục bay hợp pháp."
          metaItems={[
            { label: 'Ngày đăng', value: '12/12/2026' },
            { label: 'Tác giả', value: 'Nguyễn Minh Quân' },
          ]}
        />,
      )
    })

    const hero = container.querySelector('section[data-testid="detail-hero"]')
    expect(hero?.getAttribute('data-theme')).toBe('dark')

    const backLink = hero?.querySelector<HTMLAnchorElement>('[data-testid="detail-back-link"]')
    expect(backLink?.getAttribute('href')).toBe('/blog/')
    expect(backLink?.textContent?.trim()).toBe('← Khám phá BAY')

    const eyebrow = hero?.querySelector('[data-testid="detail-eyebrow"]')
    expect(eyebrow?.className).toContain('bay-mono-tag')
    expect(eyebrow?.textContent?.trim()).toBe('BAY ACADEMY / KIẾN THỨC')

    expect(hero?.querySelector('h1')?.textContent?.trim()).toBe('Quy định pháp lý bay UAV mới nhất')
    const meta = hero?.querySelector('[data-testid="detail-meta"]')
    expect(meta?.textContent).toContain('12/12/2026')
    expect(meta?.textContent).toContain('Nguyễn Minh Quân')
  })

  it('CourseCurriculumAccordion renders keyboard-accessible <details>/<summary> modules with first open by default', async () => {
    const curriculum = {
      root: {
        type: 'root',
        children: [
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Buổi 1: Lý thuyết' }] },
          { type: 'paragraph', children: [{ type: 'text', text: 'Học luật bay và an toàn.' }] },
          { type: 'heading', tag: 'h2', children: [{ type: 'text', text: 'Buổi 2: Thực hành' }] },
          { type: 'paragraph', children: [{ type: 'text', text: 'Bay trực tiếp tại sân bay.' }] },
        ],
      },
    }

    await act(async () => {
      root.render(<CourseCurriculumAccordion content={curriculum} />)
    })

    const items = container.querySelectorAll<HTMLDetailsElement>(
      '[data-testid="course-curriculum-item"]',
    )
    expect(items.length).toBe(2)
    expect(items[0]?.open).toBe(true)
    expect(items[1]?.open).toBe(false)
    expect(items[0]?.querySelector('summary')?.textContent).toContain('Buổi 1: Lý thuyết')
    expect(items[1]?.querySelector('summary')?.textContent).toContain('Buổi 2: Thực hành')
  })

  it('CourseConsultButton scrolls smoothly (or auto under reduced-motion) and focuses the first form input', async () => {
    const scrollIntoViewMock = vi.fn()
    const targetSection = document.createElement('section')
    targetSection.id = 'dang-ky-khoa-hoc'
    targetSection.scrollIntoView = scrollIntoViewMock
    const input = document.createElement('input')
    input.name = 'fullName'
    targetSection.appendChild(input)
    document.body.appendChild(targetSection)

    try {
      await act(async () => {
        root.render(<CourseConsultButton targetId="dang-ky-khoa-hoc" label="Tư vấn khóa học" />)
      })

      const btn = container.querySelector<HTMLButtonElement>(
        '[data-testid="course-consult-scroll-btn"]',
      )
      expect(btn).not.toBeNull()
      expect(btn?.className).toContain('bay-btn-primary')

      await act(async () => {
        btn!.click()
      })

      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
      expect(document.activeElement).toBe(input)

      // Reduced motion -> behavior: 'auto'
      mockMatchMedia(true)
      scrollIntoViewMock.mockClear()
      ;(document.activeElement as HTMLElement | null)?.blur()

      await act(async () => {
        btn!.click()
      })
      expect(scrollIntoViewMock).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
      expect(document.activeElement).toBe(input)
    } finally {
      targetSection.remove()
    }
  })

  it('CourseTuitionCard displays "Học phí tham chiếu", "Học phí từ", upcoming classes with UI-02 status pills, and "Tư vấn khóa học"', async () => {
    await act(async () => {
      root.render(<CourseTuitionCard course={SAMPLE_COURSE} />)
    })

    const card = container.querySelector('[data-testid="course-tuition-card"]')
    expect(card?.textContent).toContain('Học phí tham chiếu')
    expect(card?.textContent).toContain('Học phí từ')
    expect(card?.textContent).toContain('Lớp học sắp tới')
    expect(card?.textContent).toContain('Tư vấn khóa học')
    expect(card?.textContent).toContain('Chọn lớp khai giảng')
    expect(card?.textContent).toContain('Nhận tư vấn')

    const pill = card?.querySelector('[data-pill-state="almost_full"]')
    expect(pill).not.toBeNull()
  })

  it('RelatedItemsSection renders "Bài liên quan" with 3 ListingCards in a 3-column grid', async () => {
    await act(async () => {
      root.render(
        <RelatedItemsSection title="Bài liên quan" viewAllHref="/blog/" items={SAMPLE_RELATED} />,
      )
    })

    const section = container.querySelector('[data-testid="detail-related-section"]')
    expect(section?.querySelector('h2')?.textContent?.trim()).toBe('Bài liên quan')
    const cards = section?.querySelectorAll('[data-testid="listing-card"]')
    expect(cards?.length).toBe(3)
  })
})
