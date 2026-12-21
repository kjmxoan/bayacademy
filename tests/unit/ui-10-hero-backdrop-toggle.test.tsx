// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Payload } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HeroBlock } from '@/blocks/HeroBlock'
import { Slots } from '@/collections/Slots'
import type { ResolvedPlacementItem } from '@/domain/placement'
import { type HeroBlockProps, mapHeroBlockProps, mapHotTrendBlockProps } from '@/lib/home-props'
import {
  buildHomepageEditorViewData,
  HomepageEditorError,
  type HomepageEditorRawBlockInput,
  toggleHomepageHeroBackdropMedia,
} from '@/lib/homepage-editor'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/image', () => ({
  default: ({
    src,
    alt,
    fill: _fill,
    fetchPriority: _fp,
    ...rest
  }: {
    src: string
    alt: string
    fill?: boolean
    fetchPriority?: string
    [key: string]: unknown
  }) => React.createElement('img', { src, alt, ...rest }),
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

vi.mock('next/dynamic', () => ({
  default: () => {
    const MockDynamicCanvas = ({ hasBackdropMedia }: { hasBackdropMedia?: boolean }) =>
      React.createElement('canvas', {
        'data-testid': 'hero-fpv-horizon-canvas',
        'data-has-backdrop-media': hasBackdropMedia ? 'true' : 'false',
        'aria-hidden': 'true',
      })
    return MockDynamicCanvas
  },
}))

const sampleMedia = {
  id: 11,
  url: '/api/media/file/hero-poster.png',
  alt: 'Ảnh bìa Hero BAY Academy',
  width: 1600,
  height: 900,
  sizes: {
    hero: { url: '/api/media/file/hero-poster-1600.webp', width: 1600, height: 900 },
    card: { url: '/api/media/file/hero-poster-800.webp', width: 800, height: 600 },
  },
}

const sampleHeroItems: ResolvedPlacementItem<Record<string, unknown>>[] = [
  {
    source: 'manual',
    contentType: 'courses',
    contentId: 101,
    backgroundVideo: {
      url: '/api/background-videos/file/hero-desktop.mp4',
      alt: 'Video nền Hero desktop',
      width: 1920,
      height: 1080,
      durationSeconds: 15,
    },
    backgroundVideoMobile: {
      url: '/api/background-videos/file/hero-mobile.mp4',
      alt: 'Video nền Hero mobile',
      width: 720,
      height: 1280,
      durationSeconds: 15,
    },
    data: {
      id: 101,
      title: 'Khóa học bay thực chiến',
      slug: 'khoa-hoc-bay-thuc-chien',
      summary: 'Tóm tắt khóa học bay thực chiến.',
      heroImage: sampleMedia,
    },
  },
]

const sampleShowreelItems: ResolvedPlacementItem<Record<string, unknown>>[] = [
  {
    source: 'manual',
    contentType: 'projects',
    contentId: 201,
    backgroundVideo: {
      url: '/api/background-videos/file/showreel-desktop.mp4',
      alt: 'Video nền Showreel desktop',
      width: 1920,
      height: 1080,
      durationSeconds: 18,
    },
    backgroundVideoMobile: {
      url: '/api/background-videos/file/showreel-mobile.mp4',
      alt: 'Video nền Showreel mobile',
      width: 720,
      height: 1280,
      durationSeconds: 18,
    },
    data: {
      id: 201,
      title: 'Dự án Showreel 2026',
      slug: 'du-an-showreel-2026',
      cover: sampleMedia,
      videos: [
        {
          provider: 'youtube',
          videoId: 'dQw4w9WgXcQ',
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: 'Showreel BAY Academy',
          poster: sampleMedia,
          durationSec: 20,
          featured: true,
        },
      ],
    },
  },
]

describe('UI-10 — Hero backdrop media toggle (schema, home-props, HeroBlock, Homepage Editor)', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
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

  it('defines showBackdropMedia checkbox on Slots with Vietnamese label, default true, and condition for home.hero', () => {
    const field = Slots.fields.find(
      (f): f is Extract<(typeof Slots.fields)[number], { name: string }> =>
        'name' in f && f.name === 'showBackdropMedia',
    )
    expect(field).toBeDefined()
    expect(field?.type).toBe('checkbox')
    if (field && field.type === 'checkbox') {
      expect(field.label).toBe('Hiện ảnh/video nền ở Hero')
      expect(field.defaultValue).toBe(true)
      expect(typeof field.admin?.description).toBe('string')
      expect(String(field.admin?.description).trim().length).toBeGreaterThan(10)
      expect(typeof field.admin?.condition).toBe('function')
      const cond = field.admin!.condition!
      expect(
        cond(
          { key: 'home.hero' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(true)
      expect(
        cond(
          { key: 'home.courses' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(false)
      expect(
        cond(
          { key: 'home.showreel' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(false)
    }
  })

  it('mapHeroBlockProps returns poster & clip video when showBackdropMedia is true or omitted (legacy), and strips both when false', () => {
    // 1. Explicit true -> keeps poster and background video clips
    const enabledProps = mapHeroBlockProps({
      siteName: 'BAY Academy',
      heroSlot: {
        key: 'home.hero',
        title: 'Đào tạo bay UAV bài bản',
        subtitle: 'Lộ trình từ mô phỏng đến sân bay.',
        showBackdropMedia: true,
      },
      heroItems: sampleHeroItems,
      showreelSlot: { key: 'home.showreel', title: 'Showreel BAY Academy' },
      showreelItems: sampleShowreelItems,
    })

    expect(enabledProps).not.toBeNull()
    expect(enabledProps?.poster?.url).toBe('/api/media/file/hero-poster-1600.webp')
    expect(enabledProps?.clipUrl).toBe('/api/background-videos/file/showreel-desktop.mp4')
    expect(enabledProps?.clipMobileUrl).toBe('/api/background-videos/file/showreel-mobile.mp4')
    expect(enabledProps?.clipAlt).toBe('Video nền Showreel desktop')
    expect(enabledProps?.showreelVideo?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )

    // 2. Omitted / null (legacy records) -> treated as true
    for (const legacyVal of [undefined, null] as const) {
      const legacyProps = mapHeroBlockProps({
        siteName: 'BAY Academy',
        heroSlot: {
          key: 'home.hero',
          title: 'Đào tạo bay UAV bài bản',
          showBackdropMedia: legacyVal,
        },
        heroItems: sampleHeroItems,
        showreelSlot: { key: 'home.showreel', title: 'Showreel BAY Academy' },
        showreelItems: sampleShowreelItems,
      })
      expect(legacyProps?.poster?.url).toBe('/api/media/file/hero-poster-1600.webp')
      expect(legacyProps?.clipUrl).toBe('/api/background-videos/file/showreel-desktop.mp4')
      expect(legacyProps?.clipMobileUrl).toBe('/api/background-videos/file/showreel-mobile.mp4')
    }

    // 3. Explicit false -> returns poster = null and strips all clip video props even with explicit overrides
    const disabledProps = mapHeroBlockProps({
      siteName: 'BAY Academy',
      heroSlot: {
        key: 'home.hero',
        title: 'Đào tạo bay UAV bài bản',
        subtitle: 'Lộ trình từ mô phỏng đến sân bay.',
        showBackdropMedia: false,
      },
      heroItems: sampleHeroItems,
      showreelSlot: { key: 'home.showreel', title: 'Showreel BAY Academy' },
      showreelItems: sampleShowreelItems,
      clipUrl: '/api/background-videos/file/override.mp4',
      clipMobileUrl: '/api/background-videos/file/override-mobile.mp4',
      clipAlt: 'Override clip',
    })

    expect(disabledProps).not.toBeNull()
    expect(disabledProps?.title).toBe('Đào tạo bay UAV bài bản')
    expect(disabledProps?.primaryCtaHref).toBe('/courses/khoa-hoc-bay-thuc-chien/')
    expect(disabledProps?.poster).toBeNull()
    expect(disabledProps?.clipUrl).toBeNull()
    expect(disabledProps?.clipMobileUrl).toBeNull()
    expect(disabledProps?.clipAlt).toBeNull()
    // Interactive "Xem showreel" modal trigger stays intact
    expect(disabledProps?.showreelVideo?.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    )

    // 4. Other blocks still extract images completely unaffected
    const hotTrend = mapHotTrendBlockProps({
      slot: { key: 'home.hot_trend', title: 'Đang được quan tâm', showBackdropMedia: false },
      items: sampleHeroItems,
    })
    expect(hotTrend?.items[0]?.image?.url).toBe('/api/media/file/hero-poster-800.webp')
  })

  it('HeroBlock renders only HeroFpvHorizon with hasBackdropMedia=false and zero <img>/<video> when poster and clipUrl are null', async () => {
    const baseProps: HeroBlockProps = {
      slotKey: 'home.hero',
      eyebrow: 'BAY Academy',
      title: 'Đào tạo bay UAV bài bản',
      subtitle: 'Lộ trình từ mô phỏng đến sân bay thực hành.',
      primaryCtaLabel: 'Khám phá khóa học',
      primaryCtaHref: '/courses/',
      poster: null,
      clipUrl: null,
      clipMobileUrl: null,
      clipAlt: null,
      showreelLabel: 'Showreel BAY Academy',
      showreelVideo: null,
    }

    await act(async () => {
      root.render(<HeroBlock {...baseProps} />)
    })

    const horizon = container.querySelector('[data-testid="hero-fpv-horizon"]')
    expect(horizon).not.toBeNull()
    expect(horizon?.getAttribute('data-has-backdrop-media')).toBe('false')
    expect(container.querySelector('[data-testid="hero-showreel-media"]')).toBeNull()
    expect(container.querySelectorAll('img')).toHaveLength(0)
    expect(container.querySelectorAll('video')).toHaveLength(0)

    // When poster is present -> HeroFpvHorizon receives hasBackdropMedia=true and poster <img> renders
    await act(async () => {
      root.render(
        <HeroBlock
          {...baseProps}
          poster={{
            url: '/api/media/file/hero-poster-1600.webp',
            alt: 'Ảnh bìa Hero',
            width: 1600,
            height: 900,
          }}
        />,
      )
    })

    const horizonWithMedia = container.querySelector('[data-testid="hero-fpv-horizon"]')
    expect(horizonWithMedia?.getAttribute('data-has-backdrop-media')).toBe('true')
    expect(container.querySelector('[data-testid="hero-showreel-media"]')).not.toBeNull()
    expect(container.querySelectorAll('img')).toHaveLength(1)
  })

  it('maps showBackdropMedia in buildHomepageEditorViewData (default true) and enforces RBAC in toggleHomepageHeroBackdropMedia', async () => {
    const rawBlocks: HomepageEditorRawBlockInput[] = [
      {
        slotKey: 'home.hero',
        slotId: 101,
        slotLabel: 'Trang chủ — Hero chính',
        slotTitle: 'Đào tạo bay UAV bài bản',
        slotSubtitle: null,
        enabled: true,
        showBackdropMedia: false,
        mode: 'manual',
        limit: 1,
        allowedTypes: ['courses'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
      {
        slotKey: 'home.showreel',
        slotId: 102,
        slotLabel: 'Trang chủ — Showreel',
        slotTitle: 'Showreel BAY',
        slotSubtitle: null,
        enabled: true,
        mode: 'manual',
        limit: 1,
        allowedTypes: ['projects'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
    ]

    const viewData = buildHomepageEditorViewData({
      blocks: rawBlocks,
      backgroundVideos: [],
      mediaItems: [],
      storeFeatureEnabled: false,
    })

    expect(viewData.blocks[0]?.slotKey).toBe('home.hero')
    expect(viewData.blocks[0]?.showBackdropMedia).toBe(false)
    // Legacy/omitted defaults to true
    expect(viewData.blocks[1]?.showBackdropMedia).toBe(true)

    // Mock Payload for RBAC + overrideAccess: false verification
    const findByID = vi.fn().mockImplementation(async ({ id }: { id: number }) => {
      if (id === 101) return { id: 101, key: 'home.hero', showBackdropMedia: true }
      if (id === 102) return { id: 102, key: 'home.showreel' }
      return null
    })
    const update = vi
      .fn()
      .mockResolvedValue({ id: 101, key: 'home.hero', showBackdropMedia: false })
    const mockPayload = { findByID, update } as unknown as Payload

    const admin = { id: 1, roles: ['admin'], active: true }
    const editor = { id: 2, roles: ['editor'], active: true }
    const consultant = { id: 3, roles: ['consultant'], active: true }

    // Consultant and anonymous are strictly forbidden
    await expect(
      toggleHomepageHeroBackdropMedia(mockPayload, {
        user: consultant,
        slotId: 101,
        showBackdropMedia: false,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await expect(
      toggleHomepageHeroBackdropMedia(mockPayload, {
        user: null,
        slotId: 101,
        showBackdropMedia: false,
      }),
    ).rejects.toBeInstanceOf(HomepageEditorError)
    expect(update).not.toHaveBeenCalled()

    // Non-hero slot is rejected
    await expect(
      toggleHomepageHeroBackdropMedia(mockPayload, {
        user: admin,
        slotId: 102,
        showBackdropMedia: false,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })
    expect(update).not.toHaveBeenCalled()

    // Active admin & editor can toggle using overrideAccess: false
    await toggleHomepageHeroBackdropMedia(mockPayload, {
      user: admin,
      slotId: 101,
      showBackdropMedia: false,
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'slots',
        id: 101,
        data: { showBackdropMedia: false },
        user: admin,
        overrideAccess: false,
      }),
    )

    await toggleHomepageHeroBackdropMedia(mockPayload, {
      user: editor,
      slotId: 101,
      showBackdropMedia: true,
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'slots',
        id: 101,
        data: { showBackdropMedia: true },
        user: editor,
        overrideAccess: false,
      }),
    )
  })
})
