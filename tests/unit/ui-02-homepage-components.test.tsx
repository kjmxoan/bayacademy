// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ClosingCtaBand, CourseGridBlock, HeroBlock, ScheduleListBlock } from '@/blocks'
import type { CourseGridBlockProps, HeroBlockProps, ScheduleListBlockProps } from '@/lib/home-props'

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

const SAMPLE_HERO_PROPS: HeroBlockProps = {
  slotKey: 'home.hero',
  eyebrow: 'BAY Academy',
  title: 'Học bay UAV thực chiến',
  subtitle: 'Lộ trình từ cơ bản đến làm job thực tế.',
  primaryCtaLabel: 'Xem khóa học',
  primaryCtaHref: '/courses/',
  poster: {
    url: '/api/media/file/hero-poster.webp',
    alt: 'Phi công BAY Academy thực hành bay',
    width: 1600,
    height: 900,
  },
  clipUrl: null,
  clipMobileUrl: null,
  clipAlt: null,
  showreelLabel: 'Showreel 2026',
  showreelVideo: null,
}

const SAMPLE_COURSES_PROPS: CourseGridBlockProps = {
  slotKey: 'home.courses',
  eyebrow: 'Khóa học',
  title: 'Chương trình đào tạo',
  subtitle: 'Chọn lộ trình phù hợp với mục tiêu bay thực tế.',
  groups: [
    {
      id: 'group-1',
      title: 'Chứng chỉ UAV',
      description: 'Đào tạo vận hành UAV chuẩn an toàn và pháp lý.',
      href: '/courses/?linh-vuc=chung-chi-uav',
      priceLabel: 'Từ 6.500.000 ₫',
      courses: [
        {
          id: 'c1',
          title: 'Chứng chỉ UAV Hạng A',
          href: '/courses/chung-chi-uav-hang-a/',
          status: 'open',
          seatsLeft: 6,
          postponed: false,
        },
      ],
    },
    {
      id: 'group-2',
      title: 'FPV Thực Chiến',
      description: 'Làm chủ kỹ thuật bay FPV quay sự kiện và quảng cáo.',
      href: '/courses/?linh-vuc=fpv',
      priceLabel: 'Từ 9.500.000 ₫',
      courses: [
        {
          id: 'c2',
          title: 'FPV Cinematic Pro',
          href: '/courses/fpv-cinematic-pro/',
          status: 'almost_full',
          seatsLeft: 2,
          postponed: false,
        },
      ],
    },
  ],
}

const SAMPLE_SCHEDULE_PROPS: ScheduleListBlockProps = {
  slotKey: 'home.schedule',
  eyebrow: 'Lịch khai giảng',
  title: 'Lịch khai giảng sắp tới',
  subtitle: 'Giữ chỗ sớm cho đợt bay gần nhất.',
  rows: [
    {
      id: 'cls-1',
      dayMonth: '21/12',
      weekday: 'Thứ Hai',
      className: 'UAV A - K01',
      courseTitle: 'Chứng chỉ UAV Hạng A',
      priceLabel: '6.500.000 ₫',
      locationLabel: 'Hà Nội',
      scheduleNote: 'Cuối tuần',
      status: 'open',
      seatsLeft: 6,
      postponed: false,
      ctaLabel: 'Đăng ký',
      ctaVariant: 'primary',
      ctaHref: '/courses/chung-chi-uav-hang-a/',
    },
    {
      id: 'cls-2',
      dayMonth: '24/12',
      weekday: 'Thứ Năm',
      className: 'FPV Pro - K02',
      courseTitle: 'FPV Cinematic Pro',
      priceLabel: '9.500.000 ₫',
      locationLabel: 'TP.HCM',
      scheduleNote: 'Tối 2-4-6',
      status: 'almost_full',
      seatsLeft: 2,
      postponed: false,
      ctaLabel: 'Đăng ký',
      ctaVariant: 'primary',
      ctaHref: '/courses/fpv-cinematic-pro/',
    },
    {
      id: 'cls-3',
      dayMonth: '28/12',
      weekday: 'Thứ Hai',
      className: 'Flycam - K03',
      courseTitle: 'Flycam Thương Mại',
      priceLabel: '7.500.000 ₫',
      locationLabel: 'Đà Nẵng',
      scheduleNote: 'Sáng T7-CN',
      status: 'full',
      seatsLeft: 0,
      postponed: false,
      ctaLabel: 'Đăng ký đợt sau',
      ctaVariant: 'secondary',
      ctaHref: '/courses/flycam-thuong-mai/',
    },
  ],
}

describe('UI-02 — Homepage BAY Return Home components', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    vi.useFakeTimers()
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
    vi.useRealTimers()
  })

  it('HeroBlock sets data-theme="dark", renders aria-hidden FPV HUD (HOMEPOINT, ALT 12m, GPS 18, REC, crosshair) with zero <canvas>, and ticks timer when motion is allowed', async () => {
    await act(async () => {
      root.render(<HeroBlock {...SAMPLE_HERO_PROPS} />)
    })

    const hero = container.querySelector('section#hero')
    expect(hero?.getAttribute('data-theme')).toBe('dark')
    expect(hero?.getAttribute('data-slot-key')).toBe('home.hero')
    expect(container.querySelector('canvas')).toBeNull()

    const hud = container.querySelector('[data-testid="hero-fpv-hud"]')
    expect(hud).not.toBeNull()
    expect(hud?.getAttribute('aria-hidden')).toBe('true')
    expect(hud?.textContent).toContain('HOMEPOINT')
    expect(hud?.textContent).toContain('ALT 12m')
    expect(hud?.textContent).toContain('GPS 18')
    expect(hud?.textContent).toContain('REC')
    expect(container.querySelector('[data-testid="hero-fpv-crosshair"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="hero-fpv-battery"]')).not.toBeNull()

    const timer = container.querySelector('[data-testid="hero-fpv-timer"]')
    expect(timer?.textContent).toBe('00:00:00')

    await act(async () => {
      vi.advanceTimersByTime(3000)
    })
    expect(timer?.textContent).toBe('00:00:03')
  })

  it('HeroFpvHud stops ticking REC timer and marks reduced-motion when prefers-reduced-motion: reduce is active', async () => {
    mockMatchMedia(true)
    await act(async () => {
      root.render(<HeroBlock {...SAMPLE_HERO_PROPS} />)
    })

    const hud = container.querySelector('[data-testid="hero-fpv-hud"]')
    expect(hud?.getAttribute('data-reduced-motion')).toBe('true')

    const timer = container.querySelector('[data-testid="hero-fpv-timer"]')
    expect(timer?.textContent).toBe('00:00:00')

    await act(async () => {
      vi.advanceTimersByTime(5000)
    })
    expect(timer?.textContent).toBe('00:00:00')
  })

  it('CourseGridBlock renders a 2-column desktop card grid with mono tags, descriptions, and "Xem chi tiết →" card footers', async () => {
    await act(async () => {
      root.render(<CourseGridBlock {...SAMPLE_COURSES_PROPS} surfaceTone="dark" />)
    })

    const section = container.querySelector('section[data-slot-key="home.courses"]')
    expect(section?.getAttribute('data-theme')).toBe('dark')
    expect(section?.getAttribute('data-surface-tone')).toBe('dark')

    const cards = container.querySelectorAll('[data-testid="course-group-card"]')
    expect(cards.length).toBe(2)

    const detailLinks = Array.from(container.querySelectorAll('a')).filter((el) =>
      el.textContent?.includes('Xem chi tiết →'),
    )
    expect(detailLinks.length).toBe(2)

    const viewAllLink = Array.from(container.querySelectorAll('a')).find(
      (el) => el.textContent?.trim() === 'Xem tất cả →',
    )
    expect(viewAllLink?.getAttribute('href')).toBe('/courses/')
  })

  it('ScheduleListBlock renders a semantic table on light surface with distinct BAY Return Home status pills (almost_full, enrolling, full)', async () => {
    await act(async () => {
      root.render(<ScheduleListBlock {...SAMPLE_SCHEDULE_PROPS} surfaceTone="light" />)
    })

    const section = container.querySelector('section[data-slot-key="home.schedule"]')
    expect(section?.getAttribute('data-surface-tone')).toBe('light')
    expect(section?.getAttribute('data-theme')).not.toBe('dark')

    const table = container.querySelector('[data-testid="schedule-table"]')
    expect(table?.tagName).toBe('TABLE')
    expect(table?.textContent).toContain('Khóa')
    expect(table?.textContent).toContain('Ngày mở')
    expect(table?.textContent).toContain('Hình thức')
    expect(table?.textContent).toContain('Trạng thái')

    expect(container.querySelector('[data-pill-state="enrolling"]')).not.toBeNull()
    expect(container.querySelector('[data-pill-state="almost_full"]')).not.toBeNull()
    expect(container.querySelector('[data-pill-state="full"]')).not.toBeNull()

    const scheduleNotes = Array.from(container.querySelectorAll('[data-testid="schedule-note"]'))
    expect(scheduleNotes.length).toBe(3)
    for (const note of scheduleNotes) {
      expect(note.className).not.toMatch(/line-clamp-|truncate/)
    }
  })

  it('ClosingCtaBand supports both light (#E9E9E9) and dark-alt (#0A0A0A) surfaces with orange primary CTA to /courses/ and custom CMS overrides', async () => {
    await act(async () => {
      root.render(<ClosingCtaBand surfaceTone="dark-alt" />)
    })

    const band = container.querySelector('section#closing-cta')
    expect(band?.getAttribute('data-theme')).toBe('dark')
    expect(band?.getAttribute('data-surface-tone')).toBe('dark-alt')
    expect(band?.getAttribute('data-slot-key')).toBeNull()
    expect(band?.querySelector('h2')?.textContent?.trim()).toBe('Sẵn sàng cất cánh?')

    const defaultLink = band?.querySelector('a')
    expect(defaultLink?.getAttribute('href')).toBe('/courses/')
    expect(defaultLink?.className).toContain('bay-btn-primary')

    await act(async () => {
      root.render(
        <ClosingCtaBand
          surfaceTone="light"
          title="Đăng ký bay thử ngay hôm nay"
          ctaLabel="Chọn lớp phù hợp"
          ctaHref="/courses/?linh-vuc=fpv"
        />,
      )
    })
    expect(band?.getAttribute('data-theme')).toBeNull()
    expect(band?.getAttribute('data-surface-tone')).toBe('light')
    expect(band?.querySelector('h2')?.textContent?.trim()).toBe('Đăng ký bay thử ngay hôm nay')
    expect(band?.querySelector('a')?.textContent).toContain('Chọn lớp phù hợp')
    expect(band?.querySelector('a')?.getAttribute('href')).toBe('/courses/?linh-vuc=fpv')
  })
})
