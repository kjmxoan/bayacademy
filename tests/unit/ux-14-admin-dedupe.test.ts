import { describe, expect, it } from 'vitest'

import { placementAccess, taxonomyAccess } from '@/access'
import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_GROUPS,
  isCustomNavItemVisibleForUser,
  isStarterContentMenuEnabled,
} from '@/collections/admin-groups'
import { BackgroundVideos } from '@/collections/BackgroundVideos'
import { PlacementItems } from '@/collections/PlacementItems'
import { Slots } from '@/collections/Slots'
import { StudentStories } from '@/collections/StudentStories'
import { Testimonials } from '@/collections/Testimonials'
import { Vocabularies } from '@/collections/Vocabularies'
import { Navigation } from '@/globals/Navigation'
import { SiteSettings } from '@/globals/SiteSettings'
import { buildGettingStartedChecklist } from '@/lib/admin-dashboard'
import { updateHomepageTrustStatsSchema } from '@/lib/homepage-editor'
import { filterHomepageBackgroundMedia } from '@/lib/homepage-editor-shared'
import type { LaunchReadinessSummary } from '@/lib/system-status'

const adminUser = { id: 1, roles: ['admin'], active: true }
const editorUser = { id: 2, roles: ['editor'], active: true }
const consultantUser = { id: 3, roles: ['consultant'], active: true }
const inactiveAdmin = { id: 4, roles: ['admin'], active: false }

function evalHidden(hidden: unknown, user: Record<string, unknown> | null): boolean {
  if (typeof hidden === 'function') {
    return Boolean((hidden as (args: { user: unknown }) => boolean)({ user }))
  }
  return Boolean(hidden)
}

describe('UX-14 — Role-based admin.hidden gates, labels, and deduplication rules', () => {
  it('hides slots, placement-items, and vocabularies from non-admins without changing API access', () => {
    for (const collection of [Slots, PlacementItems, Vocabularies]) {
      expect(evalHidden(collection.admin?.hidden, adminUser)).toBe(false)
      expect(evalHidden(collection.admin?.hidden, editorUser)).toBe(true)
      expect(evalHidden(collection.admin?.hidden, consultantUser)).toBe(true)
      expect(evalHidden(collection.admin?.hidden, inactiveAdmin)).toBe(true)
      expect(evalHidden(collection.admin?.hidden, null)).toBe(true)
    }

    // Labels & descriptions updated per UX-14 item 1
    expect(Slots.slug).toBe('slots')
    expect(Slots.labels).toEqual({
      singular: 'Khối hiển thị (nâng cao)',
      plural: 'Khối hiển thị (nâng cao)',
    })
    expect(Slots.admin?.description).toBe(
      'Khối trang chủ sửa ở màn Trang chủ. Ở đây chỉ dùng cho khối trang khóa học.',
    )

    expect(PlacementItems.slug).toBe('placement-items')
    expect(PlacementItems.labels).toEqual({
      singular: 'Nội dung trong khối (nâng cao)',
      plural: 'Nội dung trong khối (nâng cao)',
    })
    expect(PlacementItems.admin?.description).toBe(
      'Khối trang chủ sửa ở màn Trang chủ. Ở đây chỉ dùng cho khối trang khóa học.',
    )

    // API access stays intact so Editor can still manage homepage via `/admin/trang-chu`
    expect(Slots.access).toBe(placementAccess)
    expect(PlacementItems.access).toBe(placementAccess)
    expect(Vocabularies.access).toBe(taxonomyAccess)
    expect(placementAccess.update({ req: { user: editorUser } } as never)).toBe(true)
    expect(taxonomyAccess.read({ req: { user: editorUser } } as never)).toBe(true)
  })

  it('moves background-videos into Nâng cao (hidden from Consultant) and updates student-stories/testimonials labels without changing slugs', () => {
    expect(BackgroundVideos.slug).toBe('background-videos')
    expect(BackgroundVideos.admin?.group).toBe(ADMIN_GROUPS.ADVANCED)
    expect(evalHidden(BackgroundVideos.admin?.hidden, adminUser)).toBe(false)
    expect(evalHidden(BackgroundVideos.admin?.hidden, editorUser)).toBe(false)
    expect(evalHidden(BackgroundVideos.admin?.hidden, consultantUser)).toBe(true)

    expect(StudentStories.slug).toBe('student-stories')
    expect(StudentStories.labels).toEqual({
      singular: 'Câu chuyện học viên',
      plural: 'Câu chuyện học viên',
    })
    expect(StudentStories.admin?.description).toBe('Bài dài, có trang riêng')

    expect(Testimonials.slug).toBe('testimonials')
    expect(Testimonials.labels).toEqual({
      singular: 'Trích dẫn ngắn',
      plural: 'Trích dẫn ngắn',
    })
    expect(Testimonials.admin?.description).toBe(
      '1–2 câu cảm nhận, hiện trong khối trên trang chủ/khóa học',
    )
  })

  it('restricts Navigation "Chế độ nâng cao" tab strictly to Admin while hiding "Số liệu trang chủ" tab in SiteSettings', () => {
    const editViews = Navigation.admin?.components?.views?.edit as
      | Record<string, { tab?: { condition?: (args: { req: { user: unknown } }) => boolean } }>
      | undefined
    const advancedCondition = editViews?.advanced?.tab?.condition
    expect(advancedCondition).toBeTypeOf('function')
    expect(advancedCondition?.({ req: { user: adminUser } })).toBe(true)
    expect(advancedCondition?.({ req: { user: editorUser } })).toBe(false)
    expect(advancedCondition?.({ req: { user: consultantUser } })).toBe(false)

    // SiteSettings hides "Số liệu trang chủ" tab in UI while keeping `trustStats` field intact
    const tabsField = SiteSettings.fields.find((f) => f.type === 'tabs')
    expect(tabsField?.type).toBe('tabs')
    if (tabsField?.type === 'tabs') {
      const trustTab = tabsField.tabs.find((t) => t.label === 'Số liệu trang chủ')
      expect(trustTab).toBeDefined()
      expect(trustTab?.fields.some((f) => 'name' in f && f.name === 'trustStats')).toBe(true)
      const cond = trustTab?.admin?.condition
      expect(cond).toBeTypeOf('function')
      expect(
        cond?.({}, {}, { blockData: {}, operation: 'update', path: [], user: adminUser as never }),
      ).toBe(false)
    }
  })

  it('gates /admin/noi-dung-khoi-tao menu item behind SHOW_STARTER_CONTENT=true (hidden by default)', () => {
    const starterNav = ADMIN_CUSTOM_NAV_ITEMS.find((item) => item.id === 'admin-starter-content')
    expect(starterNav).toBeDefined()

    expect(isStarterContentMenuEnabled({})).toBe(false)
    expect(isStarterContentMenuEnabled({ SHOW_STARTER_CONTENT: 'false' })).toBe(false)
    expect(isStarterContentMenuEnabled({ SHOW_STARTER_CONTENT: 'true' })).toBe(true)

    // Default env -> hidden even for Admin
    expect(isCustomNavItemVisibleForUser(starterNav!, adminUser, {})).toBe(false)
    expect(
      isCustomNavItemVisibleForUser(starterNav!, adminUser, { SHOW_STARTER_CONTENT: 'false' }),
    ).toBe(false)

    // SHOW_STARTER_CONTENT=true -> visible ONLY for Admin
    expect(
      isCustomNavItemVisibleForUser(starterNav!, adminUser, { SHOW_STARTER_CONTENT: 'true' }),
    ).toBe(true)
    expect(
      isCustomNavItemVisibleForUser(starterNav!, editorUser, { SHOW_STARTER_CONTENT: 'true' }),
    ).toBe(false)
    expect(
      isCustomNavItemVisibleForUser(starterNav!, consultantUser, { SHOW_STARTER_CONTENT: 'true' }),
    ).toBe(false)
  })

  it('filters background media picker to image/* only and excludes logo, logoOnDark, and favicon IDs', () => {
    const mediaDocs = [
      { id: 1, mimeType: 'image/png', filename: 'logo.png' },
      { id: 2, mimeType: 'image/webp', filename: 'logo-dark.webp' },
      { id: 3, mimeType: 'image/svg+xml', filename: 'favicon.svg' },
      { id: 4, mimeType: 'image/jpeg', filename: 'hero-drone.jpg' },
      { id: 5, mimeType: 'application/pdf', filename: 'brochure.pdf' },
      { id: 6, mimeType: 'video/mp4', filename: 'clip.mp4' },
      { id: 7, mimeType: null, filename: 'unknown' },
      { id: 8, mimeType: 'image/webp', filename: 'hero-fpv.webp' },
    ]

    const excludedBrandIds = new Set<number>([1, 2, 3])
    const filtered = filterHomepageBackgroundMedia(mediaDocs, excludedBrandIds)
    expect(filtered.map((m) => m.id)).toEqual([4, 8])

    // Zod validation for Trust Stats
    expect(
      updateHomepageTrustStatsSchema.safeParse({
        items: [{ value: '1.500+', label: 'Học viên tốt nghiệp' }],
      }).success,
    ).toBe(true)
    expect(updateHomepageTrustStatsSchema.safeParse({ items: [] }).success).toBe(true)
    expect(
      updateHomepageTrustStatsSchema.safeParse({
        items: [{ value: '   ', label: 'Thiếu giá trị' }],
      }).success,
    ).toBe(false)
  })

  it('keeps strictly one button pointing to Cài đặt hệ thống inside the onboarding checklist', () => {
    const mockReadiness: LaunchReadinessSummary = {
      passedCount: 2,
      totalCount: 6,
      isReady: false,
      items: [
        {
          id: 'site_env',
          title: 'Env',
          status: 'warn',
          statusLabel: 'Cần chú ý',
          summary: 'Staging',
          guidance: '',
        },
        {
          id: 'sample_data',
          title: 'Mẫu',
          status: 'warn',
          statusLabel: 'Cần chú ý',
          summary: '',
          guidance: '',
        },
        {
          id: 'admin_accounts',
          title: 'Admin',
          status: 'ok',
          statusLabel: 'OK',
          summary: '',
          guidance: '',
        },
        {
          id: 'site_settings_ready',
          title: 'Settings',
          status: 'ok',
          statusLabel: 'OK',
          summary: '',
          guidance: '',
        },
        {
          id: 'legal_pages',
          title: 'Legal',
          status: 'ok',
          statusLabel: 'OK',
          summary: '',
          guidance: '',
        },
        {
          id: 'og_and_favicon',
          title: 'OG',
          status: 'ok',
          statusLabel: 'OK',
          summary: '',
          guidance: '',
        },
      ],
    }

    const checklist = buildGettingStartedChecklist({
      launchReadiness: mockReadiness,
      hasLogo: true,
    })
    const siteSettingsButtons = checklist.items.filter(
      (item) => item.href === '/admin/globals/site-settings',
    )
    expect(siteSettingsButtons).toHaveLength(1)
    expect(siteSettingsButtons[0]?.done).toBe(true)
  })
})
