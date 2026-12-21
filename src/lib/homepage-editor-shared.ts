import { hasAnyRole } from '@/access'
import { isPlacementDrawerCollection, type PlacementDrawerCollection } from '@/domain/placement'
import type { HomeSlotKey } from '@/lib/home-props'

export const HERO_VIDEO_HELPER_NOTE = 'MP4 tối đa 15MB, dài tối đa 35 giây'
export const HERO_VIDEO_DEFAULT_STATUS_LABEL = 'Đang dùng hình động mặc định'

export type SlotMode = 'manual' | 'auto' | 'mixed'

export const SLOT_MODE_LABELS: Record<SlotMode, string> = {
  manual: 'Chọn tay',
  auto: 'Tự động',
  mixed: 'Kết hợp',
}

export const CONTENT_TYPE_LABELS: Record<string, string> = {
  courses: 'Khóa học',
  classes: 'Lớp học',
  posts: 'Bài viết',
  projects: 'Dự án',
  'student-stories': 'Câu chuyện học viên',
  services: 'Dịch vụ',
  testimonials: 'Trích dẫn ngắn',
  people: 'Đội ngũ',
  pages: 'Trang tĩnh',
  products: 'Sản phẩm',
}

export type ConcreteHomepageCollection =
  | 'courses'
  | 'classes'
  | 'posts'
  | 'projects'
  | 'student-stories'
  | 'services'
  | 'testimonials'
  | 'people'
  | 'pages'

export interface HomepageEditorBlockDefinition {
  slotKey: HomeSlotKey
  order: number
  vietnameseName: string
  shortDescription: string
  anchor: string
  supportsHeroMedia: boolean
  gatedByStoreFlag?: boolean
}

export const HOMEPAGE_EDITOR_BLOCKS: readonly HomepageEditorBlockDefinition[] = [
  {
    slotKey: 'home.hero',
    order: 1,
    vietnameseName: 'Đầu trang',
    shortDescription:
      'Tiêu đề chính, mô tả ngắn, ảnh nền và nút kêu gọi hành động ở đầu trang chủ.',
    anchor: 'hero',
    supportsHeroMedia: true,
  },
  {
    slotKey: 'home.showreel',
    order: 2,
    vietnameseName: 'Video giới thiệu',
    shortDescription: 'Video nền chuyển động và nút xem Showreel nổi bật trên đầu trang.',
    anchor: 'showreel',
    supportsHeroMedia: true,
  },
  {
    slotKey: 'home.hot_trend',
    order: 3,
    vietnameseName: 'Đang được quan tâm',
    shortDescription: 'Dải thẻ cuộn ngang giới thiệu khóa học, dự án và bài viết nổi bật.',
    anchor: 'hot-trend',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.courses',
    order: 4,
    vietnameseName: 'Khóa học',
    shortDescription: 'Lưới chương trình đào tạo theo nhóm lĩnh vực và học phí tham khảo.',
    anchor: 'courses',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.schedule',
    order: 5,
    vietnameseName: 'Lịch khai giảng',
    shortDescription: 'Danh sách các lớp học sắp khai giảng và tình trạng chỗ ngồi thực tế.',
    anchor: 'schedule',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.projects',
    order: 6,
    vietnameseName: 'Dự án',
    shortDescription: 'Khối trưng bày các dự án quay chụp, khảo sát và bay thực tế đã triển khai.',
    anchor: 'projects',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.student_stories',
    order: 7,
    vietnameseName: 'Câu chuyện học viên',
    shortDescription: 'Hành trình học viên đi làm và nhận dự án thực tế sau khóa học.',
    anchor: 'student-stories',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.why_bay',
    order: 8,
    vietnameseName: 'Vì sao chọn BAY',
    shortDescription: 'Các điểm mạnh cốt lõi và lợi thế đào tạo thực chiến của học viện.',
    anchor: 'why-bay',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.community',
    order: 9,
    vietnameseName: 'Cộng đồng',
    shortDescription: 'Bài viết kiến thức bay và cảm nhận thực tế từ cộng đồng học viên.',
    anchor: 'community',
    supportsHeroMedia: false,
  },
  {
    slotKey: 'home.store',
    order: 10,
    vietnameseName: 'BAY Store',
    shortDescription:
      'Khối giới thiệu thiết bị bay chính hãng (hiển thị khi bật tính năng BAY Store).',
    anchor: 'store',
    supportsHeroMedia: false,
    gatedByStoreFlag: true,
  },
]

const BLOCK_DEF_BY_KEY = new Map<HomeSlotKey, HomepageEditorBlockDefinition>(
  HOMEPAGE_EDITOR_BLOCKS.map((def) => [def.slotKey, def]),
)

export interface HomepageEditorActiveItem {
  contentType: string
  docId: number | string
  title: string
  thumbnailUrl: string | null
  thumbnailAlt: string | null
  source: 'manual' | 'auto'
  placementItemId: number | null
}

export interface HomepageEditorManualItem {
  id: number
  contentType: string
  docId: number | string
  title: string
  thumbnailUrl: string | null
  order: number
  enabled: boolean
  startAt: string | null
  endAt: string | null
  note: string | null
}

export interface HomepageEditorRawHeroMedia {
  primaryPlacementItemId: number | null
  primaryContentType: string | null
  primaryContentId: number | null
  primaryContentTitle: string | null
  imageFieldName: 'heroImage' | 'cover' | null
  backgroundImageId: number | null
  backgroundImageUrl: string | null
  backgroundImageAlt: string | null
  desktopVideoId: number | null
  desktopVideoTitle: string | null
  desktopVideoUrl: string | null
  desktopVideoDurationSeconds: number | null
  mobileVideoId: number | null
  mobileVideoTitle: string | null
  mobileVideoUrl: string | null
}

export interface HomepageEditorHeroMedia extends HomepageEditorRawHeroMedia {
  hasVideo: boolean
  videoStatusLabel: string
  helperNote: string
}

export interface HomepageEditorRawBlockInput {
  slotKey: HomeSlotKey
  slotId: number
  slotLabel: string
  slotTitle: string | null
  slotSubtitle: string | null
  enabled: boolean
  showBackdropMedia?: boolean | null
  mode: SlotMode
  limit: number
  allowedTypes: string[]
  activeItems: HomepageEditorActiveItem[]
  manualItems: HomepageEditorManualItem[]
  heroMedia: HomepageEditorRawHeroMedia | null
}

export interface HomepageEditorBlockCard {
  slotKey: HomeSlotKey
  order: number
  vietnameseName: string
  shortDescription: string
  anchor: string
  previewHref: string
  slotId: number
  slotLabel: string
  slotTitle: string | null
  slotSubtitle: string | null
  enabled: boolean
  showBackdropMedia: boolean
  mode: SlotMode
  modeLabel: string
  limit: number
  allowedTypes: string[]
  displayedCount: number
  activeItems: HomepageEditorActiveItem[]
  manualItems: HomepageEditorManualItem[]
  supportsHeroMedia: boolean
  heroMedia: HomepageEditorHeroMedia | null
  storeGatedOff: boolean
}

export interface HomepageEditorVideoOption {
  id: number
  title: string
  url: string | null
  durationSeconds: number | null
  filesize: number | null
}

export interface HomepageEditorMediaOption {
  id: number
  alt: string
  filename: string
  url: string | null
}

export interface HomepageTrustStatItem {
  id?: string
  value: string
  label: string
}

export interface HomepageMediaFilterCandidate {
  id: number
  mimeType?: string | null
}

/**
 * UX-14: Filters media items for `/admin/trang-chu` background image picker:
 * keeps strictly image/* assets and excludes media used as site logo/logoOnDark/favicon.
 */
export function filterHomepageBackgroundMedia<T extends HomepageMediaFilterCandidate>(
  mediaDocs: readonly T[],
  excludedBrandMediaIds: ReadonlySet<number>,
): T[] {
  return mediaDocs.filter((doc) => {
    const mime = typeof doc.mimeType === 'string' ? doc.mimeType.trim().toLowerCase() : ''
    if (!mime.startsWith('image/')) {
      return false
    }
    if (excludedBrandMediaIds.has(doc.id)) {
      return false
    }
    return true
  })
}

export interface HomepageEditorViewData {
  blocks: HomepageEditorBlockCard[]
  backgroundVideos: HomepageEditorVideoOption[]
  mediaItems: HomepageEditorMediaOption[]
  storeFeatureEnabled: boolean
  enabledBlockCount: number
  totalBlockCount: number
  trustStats: HomepageTrustStatItem[]
  canEditTrustStats: boolean
}

export interface HomepageSelectableDocOption {
  id: number
  title: string
  collectionSlug: ConcreteHomepageCollection
  thumbnailUrl: string | null
  statusLabel: string
}

export function canAccessHomepageEditor(user: unknown): boolean {
  return hasAnyRole(user, ['admin', 'editor'])
}

export function isDrawerSupportedCollection(slug: string): slug is PlacementDrawerCollection {
  return isPlacementDrawerCollection(slug)
}

export function formatHeroVideoStatusLabel(heroMedia: {
  desktopVideoId: number | null
  desktopVideoTitle: string | null
  desktopVideoDurationSeconds?: number | null
  mobileVideoId: number | null
}): { hasVideo: boolean; videoStatusLabel: string } {
  if (!heroMedia.desktopVideoId) {
    return {
      hasVideo: false,
      videoStatusLabel: HERO_VIDEO_DEFAULT_STATUS_LABEL,
    }
  }
  const title = heroMedia.desktopVideoTitle?.trim() || `Video #${heroMedia.desktopVideoId}`
  const durationSuffix =
    typeof heroMedia.desktopVideoDurationSeconds === 'number' &&
    heroMedia.desktopVideoDurationSeconds > 0
      ? ` (${Math.round(heroMedia.desktopVideoDurationSeconds)}s)`
      : ''
  const mobileSuffix = heroMedia.mobileVideoId ? ' · có bản di động' : ''
  return {
    hasVideo: true,
    videoStatusLabel: `Đang dùng video nền: ${title}${durationSuffix}${mobileSuffix}`,
  }
}

/**
 * Pure view data builder for `/admin/trang-chu` (unit-tested in UX-08).
 * Guarantees public homepage order, Vietnamese display names, mode labels,
 * displayed item counts, and Hero video status messages.
 */
export function buildHomepageEditorViewData(input: {
  blocks: readonly HomepageEditorRawBlockInput[]
  backgroundVideos: readonly HomepageEditorVideoOption[]
  mediaItems: readonly HomepageEditorMediaOption[]
  storeFeatureEnabled: boolean
  trustStats?: readonly HomepageTrustStatItem[]
  canEditTrustStats?: boolean
}): HomepageEditorViewData {
  const byKey = new Map<HomeSlotKey, HomepageEditorRawBlockInput>()
  for (const block of input.blocks) {
    if (BLOCK_DEF_BY_KEY.has(block.slotKey)) {
      byKey.set(block.slotKey, block)
    }
  }

  const orderedCards: HomepageEditorBlockCard[] = []

  for (const def of HOMEPAGE_EDITOR_BLOCKS) {
    const raw = byKey.get(def.slotKey)
    if (!raw) {
      continue
    }

    const storeGatedOff = Boolean(def.gatedByStoreFlag && !input.storeFeatureEnabled)
    const displayedCount = !raw.enabled || storeGatedOff ? 0 : raw.activeItems.length

    let heroMedia: HomepageEditorHeroMedia | null = null
    if (def.supportsHeroMedia) {
      const rawHero: HomepageEditorRawHeroMedia = raw.heroMedia ?? {
        primaryPlacementItemId: null,
        primaryContentType: null,
        primaryContentId: null,
        primaryContentTitle: null,
        imageFieldName: null,
        backgroundImageId: null,
        backgroundImageUrl: null,
        backgroundImageAlt: null,
        desktopVideoId: null,
        desktopVideoTitle: null,
        desktopVideoUrl: null,
        desktopVideoDurationSeconds: null,
        mobileVideoId: null,
        mobileVideoTitle: null,
        mobileVideoUrl: null,
      }
      const { hasVideo, videoStatusLabel } = formatHeroVideoStatusLabel(rawHero)
      heroMedia = {
        ...rawHero,
        hasVideo,
        videoStatusLabel,
        helperNote: HERO_VIDEO_HELPER_NOTE,
      }
    }

    orderedCards.push({
      slotKey: def.slotKey,
      order: def.order,
      vietnameseName: def.vietnameseName,
      shortDescription: def.shortDescription,
      anchor: def.anchor,
      previewHref: `/#${def.anchor}`,
      slotId: raw.slotId,
      slotLabel: raw.slotLabel,
      slotTitle: raw.slotTitle,
      slotSubtitle: raw.slotSubtitle,
      enabled: raw.enabled,
      showBackdropMedia: raw.showBackdropMedia !== false,
      mode: raw.mode,
      modeLabel: SLOT_MODE_LABELS[raw.mode] ?? raw.mode,
      limit: raw.limit,
      allowedTypes: raw.allowedTypes,
      displayedCount,
      activeItems: raw.activeItems,
      manualItems: [...raw.manualItems].sort((a, b) => a.order - b.order || a.id - b.id),
      supportsHeroMedia: def.supportsHeroMedia,
      heroMedia,
      storeGatedOff,
    })
  }

  const enabledBlockCount = orderedCards.filter((b) => b.enabled && !b.storeGatedOff).length

  return {
    blocks: orderedCards,
    backgroundVideos: [...input.backgroundVideos],
    mediaItems: [...input.mediaItems],
    storeFeatureEnabled: input.storeFeatureEnabled,
    enabledBlockCount,
    totalBlockCount: orderedCards.length,
    trustStats: (input.trustStats ?? []).map((item) => ({
      ...(item.id ? { id: item.id } : {}),
      value: item.value,
      label: item.label,
    })),
    canEditTrustStats: input.canEditTrustStats === true,
  }
}
