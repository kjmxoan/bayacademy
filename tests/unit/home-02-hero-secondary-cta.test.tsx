// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Payload } from 'payload'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HeroBlock } from '@/blocks/HeroBlock'
import { Slots } from '@/collections/Slots'
import { BayWorldContext, type BayWorldContextValue } from '@/components/layout/BayWorldContext'
import type { ResolvedPlacementItem } from '@/domain/placement'
import {
  type HeroBlockProps,
  type HeroSecondaryCtaMode,
  mapHeroBlockProps,
  resolveHeroSecondaryCta,
} from '@/lib/home-props'
import {
  buildHomepageEditorViewData,
  HomepageEditorError,
  type HomepageEditorRawBlockInput,
  updateHomepageHeroSecondaryCta,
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

const SAMPLE_VIDEO = {
  provider: 'youtube' as const,
  videoId: 'dQw4w9WgXcQ',
  embedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  autoplayEmbedUrl: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1',
  watchUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  title: 'Showreel BAY Academy',
  poster: {
    url: '/api/media/file/hero-poster.webp',
    alt: 'Poster showreel',
    width: 1600,
    height: 900,
  },
  durationSec: 20,
  durationLabel: '0:20',
  caption: null,
  featured: true,
}

function makeBayWorldCtx(overrides: Partial<BayWorldContextValue> = {}): BayWorldContextValue {
  return {
    enabled: true,
    zones: [],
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

describe('HOME-02 — Hero secondary CTA ("Mở bản đồ BAY World" vs "Xem showreel")', () => {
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

  it('defines heroSecondaryCta select field on Slots (home.hero only) with exact labels and default auto', () => {
    const field = Slots.fields.find(
      (f): f is Extract<(typeof Slots.fields)[number], { name: string }> =>
        'name' in f && f.name === 'heroSecondaryCta',
    )
    expect(field).toBeDefined()
    expect(field?.type).toBe('select')
    if (field && field.type === 'select') {
      expect(field.label).toBe('Nút phụ của hero')
      expect(field.defaultValue).toBe('auto')
      expect(field.options).toEqual([
        {
          label: 'Tự động: Mở bản đồ khi BAY World bật, ngược lại Xem showreel',
          value: 'auto',
        },
        { label: 'Mở bản đồ BAY World', value: 'map' },
        { label: 'Xem showreel', value: 'showreel' },
        { label: 'Không hiện nút phụ', value: 'none' },
      ])
      expect(typeof field.admin?.description).toBe('string')
      expect(String(field.admin?.description).trim().length).toBeGreaterThan(10)
      const cond = field.admin?.condition
      expect(typeof cond).toBe('function')
      expect(
        cond!(
          { key: 'home.hero' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(true)
      expect(
        cond!(
          { key: 'home.showreel' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(false)
      expect(
        cond!(
          { key: 'home.courses' },
          {},
          { blockData: {}, operation: 'update', path: [], user: null },
        ),
      ).toBe(false)
    }
  })

  it('resolveHeroSecondaryCta handles every combination of mode, bayWorldEnabled, and hasShowreelVideo', () => {
    const cases: Array<
      [HeroSecondaryCtaMode | null | undefined, boolean, boolean, 'map' | 'showreel' | 'none']
    > = [
      // auto (and null/undefined legacy default)
      ['auto', true, true, 'map'],
      ['auto', true, false, 'map'],
      ['auto', false, true, 'showreel'],
      ['auto', false, false, 'none'],
      [undefined, true, true, 'map'],
      [null, false, true, 'showreel'],
      // map (falls back to showreel when BAY World is off)
      ['map', true, true, 'map'],
      ['map', true, false, 'map'],
      ['map', false, true, 'showreel'],
      ['map', false, false, 'none'],
      // showreel (hides when no video)
      ['showreel', true, true, 'showreel'],
      ['showreel', true, false, 'none'],
      ['showreel', false, true, 'showreel'],
      ['showreel', false, false, 'none'],
      // none (always hidden)
      ['none', true, true, 'none'],
      ['none', true, false, 'none'],
      ['none', false, true, 'none'],
      ['none', false, false, 'none'],
    ]

    for (const [mode, bayWorldEnabled, hasShowreelVideo, expected] of cases) {
      expect(
        resolveHeroSecondaryCta(mode, bayWorldEnabled, hasShowreelVideo),
        `mode=${String(mode)} bayWorld=${String(bayWorldEnabled)} video=${String(hasShowreelVideo)}`,
      ).toBe(expected)
    }
  })

  it('mapHeroBlockProps carries heroSecondaryCta from home.hero slot (defaulting to auto)', () => {
    const heroItems: ResolvedPlacementItem<Record<string, unknown>>[] = [
      {
        source: 'manual',
        contentType: 'courses',
        contentId: 101,
        data: { id: 101, title: 'Khóa học bay', slug: 'khoa-hoc-bay' },
      },
    ]

    const mappedDefault = mapHeroBlockProps({
      siteName: 'BAY Academy',
      heroSlot: { key: 'home.hero', title: 'Đào tạo bay UAV' },
      heroItems,
      showreelSlot: null,
      showreelItems: [],
    })
    expect(mappedDefault?.heroSecondaryCta).toBe('auto')

    const mappedShowreel = mapHeroBlockProps({
      siteName: 'BAY Academy',
      heroSlot: { key: 'home.hero', title: 'Đào tạo bay UAV', heroSecondaryCta: 'showreel' },
      heroItems,
      showreelSlot: null,
      showreelItems: [],
    })
    expect(mappedShowreel?.heroSecondaryCta).toBe('showreel')
  })

  it('HeroBlock switches between Map trigger (+ HUD "BAY WORLD · PHÍM M"), Showreel trigger, and none', async () => {
    const baseProps: HeroBlockProps = {
      slotKey: 'home.hero',
      eyebrow: 'BAY Academy',
      title: 'Đào tạo bay UAV bài bản',
      subtitle: 'Mô tả ngắn.',
      primaryCtaLabel: 'Khám phá khóa học',
      primaryCtaHref: '/courses/',
      poster: null,
      clipUrl: null,
      showreelLabel: 'Showreel BAY Academy',
      showreelVideo: SAMPLE_VIDEO,
      heroSecondaryCta: 'auto',
    }

    // 1. BAY World ON + auto -> "Mở bản đồ BAY World", no Showreel button, HUD = "BAY WORLD · PHÍM M"
    const openMap = vi.fn()
    await act(async () => {
      root.render(
        <BayWorldContext.Provider value={makeBayWorldCtx({ openBayWorldMap: openMap })}>
          <HeroBlock {...baseProps} bayWorldEnabled />
        </BayWorldContext.Provider>,
      )
    })

    const mapBtn = container.querySelector<HTMLButtonElement>('[data-testid="hero-map-cta"]')
    expect(mapBtn).not.toBeNull()
    expect(mapBtn!.textContent).toContain('Mở bản đồ BAY World')
    expect(mapBtn!.getAttribute('aria-haspopup')).toBe('dialog')
    expect(container.textContent).not.toContain('Xem showreel')
    expect(container.querySelector('[data-testid="hero-fpv-bottom-right"]')?.textContent).toBe(
      'BAY WORLD · PHÍM M',
    )

    await act(async () => {
      mapBtn!.click()
    })
    expect(openMap).toHaveBeenCalledTimes(1)
    expect(openMap).toHaveBeenCalledWith(mapBtn)

    // 2. BAY World ON + mode='showreel' -> renders "Xem showreel", HUD keeps "SHOWREEL BAY ACADEMY"
    await act(async () => {
      root.render(
        <BayWorldContext.Provider value={makeBayWorldCtx()}>
          <HeroBlock {...baseProps} heroSecondaryCta="showreel" bayWorldEnabled />
        </BayWorldContext.Provider>,
      )
    })
    expect(container.querySelector('[data-testid="hero-map-cta"]')).toBeNull()
    expect(container.textContent).toContain('Xem showreel')
    expect(container.querySelector('[data-testid="hero-fpv-bottom-right"]')?.textContent).toBe(
      'SHOWREEL BAY ACADEMY',
    )

    // 3. BAY World ON + mode='none' -> renders neither button
    await act(async () => {
      root.render(
        <BayWorldContext.Provider value={makeBayWorldCtx()}>
          <HeroBlock {...baseProps} heroSecondaryCta="none" bayWorldEnabled />
        </BayWorldContext.Provider>,
      )
    })
    expect(container.querySelector('[data-testid="hero-map-cta"]')).toBeNull()
    expect(container.textContent).not.toContain('Xem showreel')

    // 4. BAY World OFF + auto -> falls back to "Xem showreel"
    await act(async () => {
      root.render(<HeroBlock {...baseProps} heroSecondaryCta="auto" bayWorldEnabled={false} />)
    })
    expect(container.querySelector('[data-testid="hero-map-cta"]')).toBeNull()
    expect(container.textContent).toContain('Xem showreel')
    expect(container.querySelector('[data-testid="hero-fpv-bottom-right"]')?.textContent).toBe(
      'SHOWREEL BAY ACADEMY',
    )
  })

  it('maps heroSecondaryCta in Homepage Editor view data and enforces RBAC in updateHomepageHeroSecondaryCta', async () => {
    const rawBlocks: HomepageEditorRawBlockInput[] = [
      {
        slotKey: 'home.hero',
        slotId: 101,
        slotLabel: 'Trang chủ — Hero chính',
        slotTitle: 'Đào tạo bay UAV',
        slotSubtitle: null,
        enabled: true,
        showBackdropMedia: true,
        heroSecondaryCta: 'showreel',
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
        slotTitle: 'Showreel',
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

    expect(viewData.blocks[0]?.heroSecondaryCta).toBe('showreel')
    expect(viewData.blocks[1]?.heroSecondaryCta).toBe('auto')

    const findByID = vi.fn().mockImplementation(async ({ id }: { id: number }) => {
      if (id === 101) return { id: 101, key: 'home.hero', heroSecondaryCta: 'auto' }
      if (id === 102) return { id: 102, key: 'home.showreel' }
      return null
    })
    const update = vi
      .fn()
      .mockResolvedValue({ id: 101, key: 'home.hero', heroSecondaryCta: 'showreel' })
    const mockPayload = { findByID, update } as unknown as Payload

    const admin = { id: 1, roles: ['admin'], active: true }
    const editor = { id: 2, roles: ['editor'], active: true }
    const consultant = { id: 3, roles: ['consultant'], active: true }

    await expect(
      updateHomepageHeroSecondaryCta(mockPayload, {
        user: consultant,
        slotId: 101,
        heroSecondaryCta: 'showreel',
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })

    await expect(
      updateHomepageHeroSecondaryCta(mockPayload, {
        user: null,
        slotId: 101,
        heroSecondaryCta: 'map',
      }),
    ).rejects.toBeInstanceOf(HomepageEditorError)

    await expect(
      updateHomepageHeroSecondaryCta(mockPayload, {
        user: admin,
        slotId: 102,
        heroSecondaryCta: 'map',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })

    await expect(
      updateHomepageHeroSecondaryCta(mockPayload, {
        user: admin,
        slotId: 101,
        heroSecondaryCta: 'invalid' as HeroSecondaryCtaMode,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' })

    expect(update).not.toHaveBeenCalled()

    await updateHomepageHeroSecondaryCta(mockPayload, {
      user: admin,
      slotId: 101,
      heroSecondaryCta: 'showreel',
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'slots',
        id: 101,
        data: { heroSecondaryCta: 'showreel' },
        user: admin,
        overrideAccess: false,
      }),
    )

    await updateHomepageHeroSecondaryCta(mockPayload, {
      user: editor,
      slotId: 101,
      heroSecondaryCta: 'none',
    })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'slots',
        id: 101,
        data: { heroSecondaryCta: 'none' },
        user: editor,
        overrideAccess: false,
      }),
    )
  })
})
