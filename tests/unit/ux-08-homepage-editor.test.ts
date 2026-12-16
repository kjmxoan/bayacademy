import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_GROUPS,
  isCustomNavItemVisibleForUser,
} from '@/collections/admin-groups'
import { HOME_SLOT_KEYS } from '@/lib/home-props'
import {
  buildHomepageEditorViewData,
  canAccessHomepageEditor,
  HERO_VIDEO_DEFAULT_STATUS_LABEL,
  HERO_VIDEO_HELPER_NOTE,
  HOMEPAGE_EDITOR_BLOCKS,
  type HomepageEditorRawBlockInput,
} from '@/lib/homepage-editor'

describe('UX-08 — Homepage editor view data builder (block order, labels, video status, RBAC)', () => {
  it('defines homepage blocks in the exact public homepage order with required Vietnamese names and anchors', () => {
    expect(HOMEPAGE_EDITOR_BLOCKS.map((b) => b.slotKey)).toEqual([...HOME_SLOT_KEYS])

    const byKey = new Map(HOMEPAGE_EDITOR_BLOCKS.map((b) => [b.slotKey, b]))
    expect(byKey.get('home.hero')?.vietnameseName).toBe('Đầu trang')
    expect(byKey.get('home.hero')?.supportsHeroMedia).toBe(true)
    expect(byKey.get('home.hero')?.anchor).toBe('hero')

    expect(byKey.get('home.showreel')?.vietnameseName).toBe('Video giới thiệu')
    expect(byKey.get('home.showreel')?.supportsHeroMedia).toBe(true)
    expect(byKey.get('home.showreel')?.anchor).toBe('showreel')

    expect(byKey.get('home.courses')?.vietnameseName).toBe('Khóa học')
    expect(byKey.get('home.courses')?.anchor).toBe('courses')

    expect(byKey.get('home.schedule')?.vietnameseName).toBe('Lịch khai giảng')
    expect(byKey.get('home.schedule')?.anchor).toBe('schedule')

    expect(byKey.get('home.projects')?.vietnameseName).toBe('Dự án')
    expect(byKey.get('home.projects')?.anchor).toBe('projects')

    expect(byKey.get('home.community')?.vietnameseName).toBe('Cộng đồng')
    expect(byKey.get('home.community')?.anchor).toBe('community')

    expect(byKey.get('home.store')?.vietnameseName).toBe('BAY Store')
    expect(byKey.get('home.store')?.anchor).toBe('store')

    // Only Đầu trang & Video giới thiệu expose hero media/video quick selectors
    const heroMediaKeys = HOMEPAGE_EDITOR_BLOCKS.filter((b) => b.supportsHeroMedia).map(
      (b) => b.slotKey,
    )
    expect(heroMediaKeys).toEqual(['home.hero', 'home.showreel'])

    expect(HERO_VIDEO_HELPER_NOTE).toBe('MP4 tối đa 15MB, dài tối đa 35 giây')
    expect(HERO_VIDEO_DEFAULT_STATUS_LABEL).toBe('Đang dùng hình động mặc định')
  })

  it('orders cards strictly by public web order even when DB rows arrive shuffled, maps mode labels, and computes video status', () => {
    const rawBlocks: HomepageEditorRawBlockInput[] = [
      {
        slotKey: 'home.projects',
        slotId: 106,
        slotLabel: 'Trang chủ — Dự án thực tế',
        slotTitle: 'Dự án thực tế BAY đã triển khai',
        slotSubtitle: 'Video và hình ảnh thực tế',
        enabled: true,
        mode: 'mixed',
        limit: 3,
        allowedTypes: ['projects'],
        activeItems: [
          {
            contentType: 'projects',
            docId: 301,
            title: 'Dự án TVC Phú Quốc',
            thumbnailUrl: '/api/media/file/proj-1.png',
            thumbnailAlt: 'TVC Phú Quốc',
            source: 'auto',
            placementItemId: null,
          },
          {
            contentType: 'projects',
            docId: 302,
            title: 'Khảo sát cầu Nhật Tân',
            thumbnailUrl: null,
            thumbnailAlt: null,
            source: 'auto',
            placementItemId: null,
          },
        ],
        manualItems: [],
        heroMedia: null,
      },
      {
        slotKey: 'home.hero',
        slotId: 101,
        slotLabel: 'Trang chủ — Hero chính',
        slotTitle: 'Đào tạo bay UAV bài bản',
        slotSubtitle: 'Lộ trình từ mô phỏng đến sân bay',
        enabled: true,
        mode: 'manual',
        limit: 1,
        allowedTypes: ['courses', 'projects', 'pages'],
        activeItems: [
          {
            contentType: 'courses',
            docId: 201,
            title: 'FPV Cinematic',
            thumbnailUrl: '/api/media/file/hero-course.png',
            thumbnailAlt: 'FPV Cinematic',
            source: 'manual',
            placementItemId: 501,
          },
        ],
        manualItems: [
          {
            id: 501,
            contentType: 'courses',
            docId: 201,
            title: 'FPV Cinematic',
            thumbnailUrl: '/api/media/file/hero-course.png',
            order: 1,
            enabled: true,
            startAt: null,
            endAt: null,
            note: null,
          },
        ],
        heroMedia: {
          primaryPlacementItemId: 501,
          primaryContentType: 'courses',
          primaryContentId: 201,
          primaryContentTitle: 'FPV Cinematic',
          imageFieldName: 'heroImage',
          backgroundImageId: 901,
          backgroundImageUrl: '/api/media/file/hero-course.png',
          backgroundImageAlt: 'FPV Cinematic',
          desktopVideoId: null,
          desktopVideoTitle: null,
          desktopVideoUrl: null,
          desktopVideoDurationSeconds: null,
          mobileVideoId: null,
          mobileVideoTitle: null,
          mobileVideoUrl: null,
        },
      },
      {
        slotKey: 'home.showreel',
        slotId: 102,
        slotLabel: 'Trang chủ — Video nền Showreel',
        slotTitle: 'Showreel BAY Academy',
        slotSubtitle: null,
        enabled: true,
        mode: 'manual',
        limit: 1,
        allowedTypes: ['projects', 'courses'],
        activeItems: [
          {
            contentType: 'projects',
            docId: 301,
            title: 'Dự án Showreel',
            thumbnailUrl: '/api/media/file/showreel.png',
            thumbnailAlt: 'Showreel',
            source: 'manual',
            placementItemId: 502,
          },
        ],
        manualItems: [
          {
            id: 502,
            contentType: 'projects',
            docId: 301,
            title: 'Dự án Showreel',
            thumbnailUrl: '/api/media/file/showreel.png',
            order: 1,
            enabled: true,
            startAt: null,
            endAt: null,
            note: null,
          },
        ],
        heroMedia: {
          primaryPlacementItemId: 502,
          primaryContentType: 'projects',
          primaryContentId: 301,
          primaryContentTitle: 'Dự án Showreel',
          imageFieldName: 'cover',
          backgroundImageId: 902,
          backgroundImageUrl: '/api/media/file/showreel.png',
          backgroundImageAlt: 'Showreel',
          desktopVideoId: 701,
          desktopVideoTitle: 'Showreel FPV 2026',
          desktopVideoUrl: '/api/background-videos/file/showreel.mp4',
          desktopVideoDurationSeconds: 18,
          mobileVideoId: 702,
          mobileVideoTitle: 'Showreel FPV Mobile',
          mobileVideoUrl: '/api/background-videos/file/showreel-mobile.mp4',
        },
      },
      {
        slotKey: 'home.schedule',
        slotId: 105,
        slotLabel: 'Trang chủ — Lịch khai giảng sắp tới',
        slotTitle: 'Lịch khai giảng sắp tới',
        slotSubtitle: null,
        enabled: false,
        mode: 'auto',
        limit: 6,
        allowedTypes: ['classes'],
        activeItems: [
          {
            contentType: 'classes',
            docId: 401,
            title: 'Lớp UAV Hạng A Hà Nội',
            thumbnailUrl: null,
            thumbnailAlt: null,
            source: 'auto',
            placementItemId: null,
          },
        ],
        manualItems: [],
        heroMedia: null,
      },
      {
        slotKey: 'home.store',
        slotId: 110,
        slotLabel: 'Trang chủ — BAY Store',
        slotTitle: 'BAY Store',
        slotSubtitle: null,
        enabled: true,
        mode: 'manual',
        limit: 4,
        allowedTypes: ['products'],
        activeItems: [],
        manualItems: [],
        heroMedia: null,
      },
    ]

    const viewData = buildHomepageEditorViewData({
      blocks: rawBlocks,
      backgroundVideos: [
        {
          id: 701,
          title: 'Showreel FPV 2026',
          url: '/api/background-videos/file/showreel.mp4',
          durationSeconds: 18,
          filesize: 4_200_000,
        },
        {
          id: 702,
          title: 'Showreel FPV Mobile',
          url: '/api/background-videos/file/showreel-mobile.mp4',
          durationSeconds: 15,
          filesize: 2_100_000,
        },
      ],
      mediaItems: [
        {
          id: 901,
          alt: 'FPV Cinematic',
          filename: 'hero-course.png',
          url: '/api/media/file/hero-course.png',
        },
      ],
      storeFeatureEnabled: false,
    })

    // Exact public web order preserved regardless of raw DB input order
    expect(viewData.blocks.map((b) => b.slotKey)).toEqual([
      'home.hero',
      'home.showreel',
      'home.schedule',
      'home.projects',
      'home.store',
    ])

    const hero = viewData.blocks[0]!
    expect(hero.vietnameseName).toBe('Đầu trang')
    expect(hero.modeLabel).toBe('Chọn tay')
    expect(hero.displayedCount).toBe(1)
    expect(hero.previewHref).toBe('/#hero')
    expect(hero.heroMedia?.hasVideo).toBe(false)
    expect(hero.heroMedia?.videoStatusLabel).toBe('Đang dùng hình động mặc định')

    const showreel = viewData.blocks[1]!
    expect(showreel.vietnameseName).toBe('Video giới thiệu')
    expect(showreel.previewHref).toBe('/#showreel')
    expect(showreel.heroMedia?.hasVideo).toBe(true)
    expect(showreel.heroMedia?.videoStatusLabel).toContain('Showreel FPV 2026')
    expect(showreel.heroMedia?.videoStatusLabel).toContain('di động')

    const schedule = viewData.blocks[2]!
    expect(schedule.vietnameseName).toBe('Lịch khai giảng')
    expect(schedule.modeLabel).toBe('Tự động')
    // Disabled block shows 0 displayed items on web
    expect(schedule.displayedCount).toBe(0)

    const projects = viewData.blocks[3]!
    expect(projects.vietnameseName).toBe('Dự án')
    expect(projects.modeLabel).toBe('Kết hợp')
    expect(projects.displayedCount).toBe(2)
    expect(projects.previewHref).toBe('/#projects')

    const store = viewData.blocks[4]!
    expect(store.vietnameseName).toBe('BAY Store')
    expect(store.storeGatedOff).toBe(true)
    expect(store.displayedCount).toBe(0)
  })

  it('grants access strictly to active admin and editor users, denying consultant, inactive, and anonymous users', () => {
    expect(canAccessHomepageEditor({ id: 1, roles: ['admin'], active: true })).toBe(true)
    expect(canAccessHomepageEditor({ id: 2, roles: ['editor'], active: true })).toBe(true)
    expect(canAccessHomepageEditor({ id: 3, roles: ['consultant'], active: true })).toBe(false)
    expect(canAccessHomepageEditor({ id: 4, roles: ['admin'], active: false })).toBe(false)
    expect(canAccessHomepageEditor({ id: 5, roles: ['editor'], active: false })).toBe(false)
    expect(canAccessHomepageEditor(null)).toBe(false)
    expect(canAccessHomepageEditor(undefined)).toBe(false)
  })

  it('registers /admin/trang-chu view in payload config and exposes Trang chủ nav item in Nội dung website strictly to Admin and Editor', async () => {
    const navItem = ADMIN_CUSTOM_NAV_ITEMS.find((item) => item.href === '/admin/trang-chu')
    expect(navItem).toBeDefined()
    expect(navItem?.label).toBe('Trang chủ')
    expect(navItem?.group).toBe(ADMIN_GROUPS.WEBSITE_CONTENT)
    expect(navItem?.position).toBe('start')

    const admin = { id: 1, roles: ['admin'], active: true }
    const editor = { id: 2, roles: ['editor'], active: true }
    const consultant = { id: 3, roles: ['consultant'], active: true }
    expect(isCustomNavItemVisibleForUser(navItem!, admin)).toBe(true)
    expect(isCustomNavItemVisibleForUser(navItem!, editor)).toBe(true)
    expect(isCustomNavItemVisibleForUser(navItem!, consultant)).toBe(false)

    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise
    const views = config.admin?.components?.views as
      Record<string, { path?: string; Component?: string }> | undefined
    expect(views?.homepageEditor?.path).toBe('/trang-chu')
    expect(views?.homepageEditor?.Component).toContain('HomepageEditorView')
  })

  it('never uses overrideAccess: true in homepage-editor Local API module', () => {
    const source = fs.readFileSync(
      path.resolve(process.cwd(), 'src/lib/homepage-editor.ts'),
      'utf8',
    )
    expect(source).not.toMatch(/overrideAccess\s*:\s*true/)
    expect(source).toMatch(/overrideAccess\s*:\s*false/)
  })
})
