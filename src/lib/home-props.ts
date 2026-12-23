import {
  type ClassEnrollmentStatus,
  type ClassPublishStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  hasCourseDisplayedClasses,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
  isClassPublishStatus,
} from '@/domain/class'
import type { PlacementContentType, ResolvedPlacementItem } from '@/domain/placement'
import {
  extractMediaAsset,
  extractPrimaryVideo,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import { formatFromVnd, formatVnd, isValidVnd } from '@/lib/money'
import { extractRelationId, resolveSiteName } from '@/lib/seo'
import { type DateInput, formatVnDate, formatVnDayMonth, formatVnWeekday } from '@/lib/time'

import type { SlotHeadingMeta } from './home-secondary-props'

export * from './home-blocks-props'
export * from './home-secondary-props'

export const HOME_SLOT_KEYS = [
  'home.hero',
  'home.showreel',
  'home.campaign',
  'home.hot_trend',
  'home.courses',
  'home.explore',
  'home.schedule',
  'home.projects',
  'home.student_stories',
  'home.proof',
  'home.why_bay',
  'home.community',
  'home.store',
] as const

export type HomeSlotKey = (typeof HOME_SLOT_KEYS)[number]

export interface ShowreelPlaybackEnvironment {
  prefersReducedMotion: boolean
  saveData: boolean
  effectiveType?: string | null
}

/**
 * BR-VID-02: Stops background showreel autoplay on reduced-motion preference, Save-Data, or 2G networks.
 */
export function shouldAutoplayShowreel(env: ShowreelPlaybackEnvironment): boolean {
  if (env.prefersReducedMotion || env.saveData) {
    return false
  }
  const netType = env.effectiveType?.toLowerCase().trim()
  if (netType === 'slow-2g' || netType === '2g') {
    return false
  }
  return true
}

export const HERO_MOBILE_VIDEO_BREAKPOINT_PX = 768

/**
 * UX-04: Selects mobile background video on viewports < 768px if configured;
 * falls back to desktop video if mobile variant is absent, or null if desktop video is unset.
 */
export function selectHeroBackgroundClipUrl(params: {
  desktopUrl: string | null | undefined
  mobileUrl?: string | null | undefined
  viewportWidth: number
}): string | null {
  const desktop = cleanString(params.desktopUrl)
  if (!desktop) {
    return null
  }
  const mobile = cleanString(params.mobileUrl)
  if (
    mobile &&
    Number.isFinite(params.viewportWidth) &&
    params.viewportWidth < HERO_MOBILE_VIDEO_BREAKPOINT_PX
  ) {
    return mobile
  }
  return desktop
}

export const EARLY_SIGNUP_LABEL = 'Đăng ký sớm'

/**
 * BR-CRS-01 / AC-CRS-01: Displays "Từ {min priceVnd}" when publicly listed classes exist,
 * else `referencePriceVnd`, else "Liên hệ".
 */
export function computeCourseDisplayPrice(params: {
  classPrices: readonly number[]
  referencePriceVnd?: number | null
}): string {
  const validClassPrices = params.classPrices.filter((p) => isValidVnd(p))
  if (validClassPrices.length > 0) {
    return formatFromVnd(Math.min(...validClassPrices))
  }
  if (isValidVnd(params.referencePriceVnd)) {
    return formatVnd(params.referencePriceVnd)
  }
  return 'Liên hệ'
}

/**
 * E4-03 / BR-CRS-01 / BR-CRS-02:
 * Computes the price/status label for course cards on `/courses/` and homepage cards:
 * - Has publicly displayed classes -> "Từ {min priceVnd}" (AC-CRS-01).
 * - No displayed classes & `acceptsWaitlist = true` -> "Đăng ký sớm".
 * - No displayed classes & `acceptsWaitlist = false` -> `referencePriceVnd` or "Liên hệ".
 */
export function computeCourseCardPriceLabel(params: {
  hasDisplayedClasses: boolean
  classPrices: readonly number[]
  acceptsWaitlist: boolean
  referencePriceVnd?: number | null
}): string {
  if (params.hasDisplayedClasses) {
    return computeCourseDisplayPrice({
      classPrices: params.classPrices,
      referencePriceVnd: params.referencePriceVnd,
    })
  }
  if (params.acceptsWaitlist) {
    return EARLY_SIGNUP_LABEL
  }
  return computeCourseDisplayPrice({
    classPrices: [],
    referencePriceVnd: params.referencePriceVnd,
  })
}

export type HeroSecondaryCtaMode = 'auto' | 'map' | 'showreel' | 'none'
export type ResolvedHeroSecondaryCta = 'map' | 'showreel' | 'none'

export const HERO_SECONDARY_CTA_MODES = ['auto', 'map', 'showreel', 'none'] as const

export function normalizeHeroSecondaryCtaMode(value: unknown): HeroSecondaryCtaMode {
  if (value === 'auto' || value === 'map' || value === 'showreel' || value === 'none') {
    return value
  }
  return 'auto'
}

/**
 * HOME-02: Pure resolver determining which secondary CTA appears in the homepage Hero:
 * - `none`: hidden.
 * - `showreel`: showreel button when a showreel video exists, otherwise hidden.
 * - `map`: BAY World map button when BAY World is enabled; falls back to showreel when off.
 * - `auto` (default): map button when BAY World is enabled, otherwise showreel (if video exists).
 */
export function resolveHeroSecondaryCta(
  mode: HeroSecondaryCtaMode | null | undefined,
  bayWorldEnabled: boolean,
  hasShowreelVideo: boolean,
): ResolvedHeroSecondaryCta {
  const effectiveMode = normalizeHeroSecondaryCtaMode(mode)

  if (effectiveMode === 'none') {
    return 'none'
  }
  if (effectiveMode === 'showreel') {
    return hasShowreelVideo ? 'showreel' : 'none'
  }
  if (bayWorldEnabled) {
    return 'map'
  }
  return hasShowreelVideo ? 'showreel' : 'none'
}

export interface HeroBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  primaryCtaLabel: string
  primaryCtaHref: string
  poster: MediaAssetProps | null
  clipUrl: string | null
  clipMobileUrl?: string | null
  clipAlt?: string | null
  showreelLabel: string | null
  showreelVideo: VideoFacadeData | null
  heroSecondaryCta?: HeroSecondaryCtaMode
}

export interface HotTrendCardProps {
  id: string
  contentType: PlacementContentType
  typeLabel: string | null
  title: string
  href: string
  meta: string | null
  image: MediaAssetProps | null
}

export interface HotTrendBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  items: HotTrendCardProps[]
}

export interface CourseTaxonomyTermInput {
  id: number | string
  name: string
  slug: string
  description?: string | null
  parentId?: number | string | null
  order?: number | null
  visible?: boolean | null
  vocabularyKey?: string | null
}

export interface CourseClassSummaryInput {
  id: number | string
  courseId: number | string
  _status?: 'draft' | 'published' | null
  publishStatus?: ClassPublishStatus | null
  startDate: DateInput
  endDate?: DateInput | null
  registrationDeadline?: DateInput | null
  capacity: number
  priceVnd: number
  manuallyClosed?: boolean | null
  postponed?: boolean | null
  seatsTaken?: number
  locationId?: number | string | null
}

export interface CourseGridItemProps {
  id: string
  title: string
  href: string
  status: ClassEnrollmentStatus | 'waitlist' | null
  seatsLeft: number | null
  postponed: boolean
}

export interface CourseGridGroupProps {
  id: string
  title: string
  description: string | null
  href: string | null
  priceLabel: string
  courses: CourseGridItemProps[]
}

export interface CourseGridBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  groups: CourseGridGroupProps[]
}

export interface ScheduleRowProps {
  id: string
  dayMonth: string
  weekday: string
  className: string
  courseTitle: string | null
  priceLabel: string
  locationLabel: string
  scheduleNote: string | null
  status: ClassEnrollmentStatus
  seatsLeft: number
  postponed: boolean
  ctaLabel: string
  ctaVariant: 'primary' | 'secondary'
  ctaHref: string
}

export interface ScheduleListBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  rows: ScheduleRowProps[]
}

const CONTENT_TYPE_LABELS: Record<PlacementContentType, string> = {
  courses: 'Khóa học',
  classes: 'Lớp học',
  posts: 'Bài viết',
  projects: 'Dự án',
  'student-stories': 'Câu chuyện',
  services: 'Dịch vụ',
  testimonials: 'Cảm nhận',
  people: 'Đội ngũ',
  pages: 'Trang',
  products: 'Thiết bị',
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function buildContentHref(contentType: PlacementContentType, slug: string | null): string {
  if (!slug) {
    return '/courses/'
  }
  switch (contentType) {
    case 'courses':
      return `/courses/${slug}/`
    case 'projects':
      return `/projects/${slug}/`
    case 'posts':
      return `/blog/${slug}/`
    case 'services':
      return `/service/${slug}/`
    case 'pages':
      return `/p/${slug}/`
    case 'products':
      return `/store/${slug}/`
    default:
      return '/courses/'
  }
}

export function mapHeroBlockProps(params: {
  siteName: string
  heroSlot: SlotHeadingMeta | null
  heroItems: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  showreelSlot: SlotHeadingMeta | null
  showreelItems: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  clipUrl?: string | null
  clipMobileUrl?: string | null
  clipAlt?: string | null
}): HeroBlockProps | null {
  const heroItem = params.heroItems[0] ?? null
  const showreelItem = params.showreelItems[0] ?? null

  if (!heroItem && !showreelItem) {
    return null
  }

  const heroDoc = heroItem?.data ?? null
  const showreelDoc = showreelItem?.data ?? null

  const title =
    cleanString(params.heroSlot?.title) ||
    cleanString(heroDoc?.title) ||
    cleanString(params.showreelSlot?.title) ||
    cleanString(showreelDoc?.title)
  if (!title) {
    return null
  }

  const subtitle =
    cleanString(params.heroSlot?.subtitle) ||
    cleanString(heroDoc?.summary) ||
    cleanString(params.showreelSlot?.subtitle) ||
    cleanString(showreelDoc?.summary)

  const heroCover =
    extractMediaAsset(heroDoc?.heroImage, 'hero') ?? extractMediaAsset(heroDoc?.cover, 'hero')
  const showreelCover =
    extractMediaAsset(showreelDoc?.cover, 'hero') ??
    extractMediaAsset(showreelDoc?.heroImage, 'hero')

  const showreelVideo = showreelDoc
    ? extractPrimaryVideo(showreelDoc.videos, showreelCover ?? heroCover, 'hero')
    : heroDoc
      ? extractPrimaryVideo(heroDoc.videos, heroCover, 'hero')
      : null

  const showBackdropMedia = params.heroSlot?.showBackdropMedia !== false

  const poster = showBackdropMedia ? (showreelVideo?.poster ?? showreelCover ?? heroCover) : null
  const primaryItem = heroItem ?? showreelItem
  const primarySlug = cleanString(primaryItem?.data.slug)
  const primaryCtaHref = primaryItem
    ? buildContentHref(primaryItem.contentType, primarySlug)
    : '/courses/'

  const primaryCtaLabel =
    primaryItem?.contentType === 'projects' ? 'Xem dự án nổi bật' : 'Khám phá khóa học'

  // UX-04 / UI-10: Prefer background video configured on home.showreel placement item,
  // falling back to home.hero placement item, then explicit override props — omitted when
  // `showBackdropMedia === false` on `home.hero`.
  const backgroundSourceItem = showreelItem?.backgroundVideo?.url
    ? showreelItem
    : heroItem?.backgroundVideo?.url
      ? heroItem
      : null

  const desktopClipUrl = showBackdropMedia
    ? (cleanString(backgroundSourceItem?.backgroundVideo?.url) ?? cleanString(params.clipUrl))
    : null
  const mobileClipUrl = desktopClipUrl
    ? (cleanString(backgroundSourceItem?.backgroundVideoMobile?.url) ??
      cleanString(params.clipMobileUrl))
    : null
  const clipAlt = desktopClipUrl
    ? (cleanString(backgroundSourceItem?.backgroundVideo?.alt) ?? cleanString(params.clipAlt))
    : null

  return {
    slotKey: params.heroSlot?.key ?? params.showreelSlot?.key ?? 'home.hero',
    eyebrow: resolveSiteName(params.siteName),
    title,
    subtitle,
    primaryCtaLabel,
    primaryCtaHref,
    poster,
    clipUrl: desktopClipUrl,
    clipMobileUrl: mobileClipUrl,
    clipAlt,
    showreelLabel: showreelItem ? cleanString(params.showreelSlot?.title) : null,
    showreelVideo,
    heroSecondaryCta: normalizeHeroSecondaryCtaMode(params.heroSlot?.heroSecondaryCta),
  }
}

export function mapHotTrendBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  classes?: readonly CourseClassSummaryInput[]
  now?: DateInput
  almostFullSeats?: number
}): HotTrendBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const classesByCourseId = new Map<string, CourseClassSummaryInput[]>()
  if (params.classes) {
    for (const cls of params.classes) {
      const key = String(cls.courseId)
      const bucket = classesByCourseId.get(key) ?? []
      bucket.push(cls)
      classesByCourseId.set(key, bucket)
    }
  }
  const now = params.now ?? new Date()
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS

  const mapped: HotTrendCardProps[] = []

  for (const item of params.items) {
    const doc = item.data
    const title = cleanString(doc.title) || cleanString(doc.name)
    const slug = cleanString(doc.slug)
    if (!title) {
      continue
    }

    const image =
      extractMediaAsset(doc.heroImage, 'card') ??
      extractMediaAsset(doc.cover, 'card') ??
      extractMediaAsset(doc.avatar, 'card')

    let meta: string | null = null
    if (item.contentType === 'courses') {
      if (params.classes) {
        const courseClasses = classesByCourseId.get(String(item.contentId)) ?? []
        const hasDisplayed = hasCourseDisplayedClasses(courseClasses, { now, almostFullSeats })
        const listedPrices = hasDisplayed
          ? courseClasses
              .filter((cls) => {
                try {
                  return isClassPubliclyListed(
                    computeClassStatus(cls, {
                      now,
                      seatsTaken: cls.seatsTaken ?? 0,
                      almostFullSeats,
                    }),
                  )
                } catch {
                  return false
                }
              })
              .map((cls) => cls.priceVnd)
              .filter((price) => isValidVnd(price))
          : []
        meta = computeCourseCardPriceLabel({
          hasDisplayedClasses: hasDisplayed,
          classPrices: listedPrices,
          acceptsWaitlist: doc.acceptsWaitlist !== false,
          referencePriceVnd:
            typeof doc.referencePriceVnd === 'number' ? doc.referencePriceVnd : null,
        })
      } else if (isValidVnd(doc.referencePriceVnd)) {
        meta = formatFromVnd(doc.referencePriceVnd)
      }
    } else if (item.contentType === 'posts') {
      const publishedAt = cleanString(doc.publishedAt)
      if (publishedAt) {
        try {
          meta = formatVnDate(publishedAt)
        } catch {
          meta = cleanString(doc.excerpt)
        }
      } else {
        meta = cleanString(doc.excerpt)
      }
    } else if (item.contentType === 'projects') {
      const primaryVideo = extractPrimaryVideo(doc.videos, image, 'card')
      const parts: string[] = []
      const client = cleanString(doc.clientName)
      if (client) {
        parts.push(client)
      }
      if (primaryVideo?.durationLabel) {
        parts.push(`Video ${primaryVideo.durationLabel}`)
      }
      meta = parts.length > 0 ? parts.join(' · ') : cleanString(doc.summary)
    } else {
      meta = cleanString(doc.summary) || cleanString(doc.excerpt)
    }

    mapped.push({
      id: `${item.contentType}-${String(item.contentId)}`,
      contentType: item.contentType,
      typeLabel: cleanString(CONTENT_TYPE_LABELS[item.contentType]),
      title,
      href: buildContentHref(item.contentType, slug),
      meta,
      image,
    })
  }

  if (mapped.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Hot trend',
    title: cleanString(params.slot.title) || 'Đang được quan tâm',
    subtitle: cleanString(params.slot.subtitle),
    items: mapped,
  }
}

function findRootVisibleTerm(
  termId: string,
  termById: Map<string, CourseTaxonomyTermInput>,
): CourseTaxonomyTermInput | null {
  const visited = new Set<string>()
  let current = termById.get(termId) ?? null
  let lastVisible: CourseTaxonomyTermInput | null = null

  while (current) {
    const key = String(current.id)
    if (visited.has(key)) {
      break
    }
    visited.add(key)
    if (current.visible !== false) {
      lastVisible = current
    }
    if (current.parentId === null || current.parentId === undefined) {
      return current.visible !== false ? current : lastVisible
    }
    const parent = termById.get(String(current.parentId)) ?? null
    if (!parent) {
      return lastVisible
    }
    current = parent
  }

  return lastVisible
}

function resolveCourseStatus(params: {
  classes: readonly CourseClassSummaryInput[]
  acceptsWaitlist: boolean
  now: DateInput
  almostFullSeats: number
}): {
  status: ClassEnrollmentStatus | 'waitlist' | null
  seatsLeft: number | null
  postponed: boolean
  listedPrices: number[]
} {
  const computedList = params.classes
    .map((cls) => ({
      cls,
      status: computeClassStatus(cls, {
        now: params.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats: params.almostFullSeats,
      }),
    }))
    .filter(({ status }) => isClassPubliclyListed(status))

  const listedPrices = computedList.map(({ cls }) => cls.priceVnd).filter((p) => isValidVnd(p))

  const openEntry = computedList.find(({ status }) => status.enrollmentStatus === 'open')
  if (openEntry) {
    return {
      status: 'open',
      seatsLeft: openEntry.status.seatsLeft,
      postponed: false,
      listedPrices,
    }
  }

  const almostFullEntry = computedList.find(
    ({ status }) => status.enrollmentStatus === 'almost_full',
  )
  if (almostFullEntry) {
    return {
      status: 'almost_full',
      seatsLeft: almostFullEntry.status.seatsLeft,
      postponed: false,
      listedPrices,
    }
  }

  const fullEntry = computedList.find(({ status }) => status.enrollmentStatus === 'full')
  if (fullEntry) {
    return { status: 'full', seatsLeft: 0, postponed: false, listedPrices }
  }

  const postponedEntry = computedList.find(({ status }) => status.postponed)
  if (postponedEntry) {
    return { status: 'closed', seatsLeft: 0, postponed: true, listedPrices }
  }

  const closedEntry = computedList.find(({ status }) => status.enrollmentStatus === 'closed')
  if (closedEntry) {
    return { status: 'closed', seatsLeft: 0, postponed: false, listedPrices }
  }

  return {
    status: params.acceptsWaitlist ? 'waitlist' : null,
    seatsLeft: null,
    postponed: false,
    listedPrices,
  }
}

export function mapCourseGridBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  terms: readonly CourseTaxonomyTermInput[]
  classes: readonly CourseClassSummaryInput[]
  now: DateInput
  almostFullSeats?: number
}): CourseGridBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const termById = new Map<string, CourseTaxonomyTermInput>()
  for (const term of params.terms) {
    termById.set(String(term.id), term)
  }

  const classesByCourseId = new Map<string, CourseClassSummaryInput[]>()
  for (const cls of params.classes) {
    const key = String(cls.courseId)
    const bucket = classesByCourseId.get(key) ?? []
    bucket.push(cls)
    classesByCourseId.set(key, bucket)
  }

  interface MutableGroup {
    term: CourseTaxonomyTermInput | null
    courses: CourseGridItemProps[]
    classPrices: number[]
    referencePrices: number[]
    hasDisplayedClasses: boolean
    anyAcceptsWaitlist: boolean
  }

  const groupMap = new Map<string, MutableGroup>()

  for (const item of params.items) {
    if (item.contentType !== 'courses') {
      continue
    }
    const doc = item.data
    const title = cleanString(doc.title)
    const slug = cleanString(doc.slug)
    if (!title || !slug) {
      continue
    }

    const courseKey = String(item.contentId)
    const courseClasses = classesByCourseId.get(courseKey) ?? []
    const acceptsWaitlist = doc.acceptsWaitlist !== false
    const courseHasDisplayedClasses = hasCourseDisplayedClasses(courseClasses, {
      now: params.now,
      almostFullSeats,
    })
    const courseStatus = resolveCourseStatus({
      classes: courseClasses,
      acceptsWaitlist,
      now: params.now,
      almostFullSeats,
    })

    const courseItem: CourseGridItemProps = {
      id: courseKey,
      title,
      href: `/courses/${slug}/`,
      status: courseStatus.status,
      seatsLeft: courseStatus.seatsLeft,
      postponed: courseStatus.postponed,
    }

    let rootTerm: CourseTaxonomyTermInput | null = null
    if (Array.isArray(doc.terms)) {
      for (const rawTerm of doc.terms) {
        const termId = extractRelationId(rawTerm)
        if (termId !== undefined) {
          rootTerm = findRootVisibleTerm(String(termId), termById)
          if (rootTerm) {
            break
          }
        }
      }
    }

    const groupKey = rootTerm ? `term:${String(rootTerm.id)}` : `course:${courseKey}`
    const existing = groupMap.get(groupKey) ?? {
      term: rootTerm,
      courses: [],
      classPrices: [],
      referencePrices: [],
      hasDisplayedClasses: false,
      anyAcceptsWaitlist: false,
    }
    existing.courses.push(courseItem)
    existing.classPrices.push(...courseStatus.listedPrices)
    if (courseHasDisplayedClasses) {
      existing.hasDisplayedClasses = true
    }
    if (acceptsWaitlist) {
      existing.anyAcceptsWaitlist = true
    }
    if (isValidVnd(doc.referencePriceVnd)) {
      existing.referencePrices.push(doc.referencePriceVnd)
    }
    groupMap.set(groupKey, existing)
  }

  const groups: CourseGridGroupProps[] = Array.from(groupMap.entries())
    .sort(([, a], [, b]) => {
      if (a.term && b.term) {
        const orderDiff = (a.term.order ?? 0) - (b.term.order ?? 0)
        return orderDiff !== 0 ? orderDiff : a.term.name.localeCompare(b.term.name, 'vi')
      }
      if (a.term) {
        return -1
      }
      if (b.term) {
        return 1
      }
      return 0
    })
    .map(([key, bucket]) => {
      const minRefPrice =
        bucket.referencePrices.length > 0 ? Math.min(...bucket.referencePrices) : null
      const priceLabel = bucket.hasDisplayedClasses
        ? bucket.classPrices.length > 0
          ? formatFromVnd(Math.min(...bucket.classPrices))
          : minRefPrice !== null
            ? formatVnd(minRefPrice)
            : 'Liên hệ'
        : bucket.anyAcceptsWaitlist
          ? EARLY_SIGNUP_LABEL
          : minRefPrice !== null
            ? bucket.courses.length > 1
              ? formatFromVnd(minRefPrice)
              : formatVnd(minRefPrice)
            : 'Liên hệ'

      const vocabKey = cleanString(bucket.term?.vocabularyKey)
      const href = bucket.term
        ? vocabKey
          ? `/courses/?${encodeURIComponent(vocabKey)}=${encodeURIComponent(bucket.term.slug)}`
          : '/courses/'
        : (bucket.courses[0]?.href ?? '/courses/')

      return {
        id: key,
        title: bucket.term?.name ?? bucket.courses[0]?.title ?? 'Chương trình đào tạo',
        description: cleanString(bucket.term?.description),
        href,
        priceLabel,
        courses: bucket.courses,
      }
    })

  if (groups.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Khóa học',
    title: cleanString(params.slot.title) || 'Chương trình đào tạo',
    subtitle: cleanString(params.slot.subtitle),
    groups,
  }
}

export function mapScheduleListBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  now: DateInput
  almostFullSeats?: number
  seatsTakenByClassId?: ReadonlyMap<string, number>
  /** HOME-01: Exclude classes belonging to courses already featured in an active `home.campaign` slot. */
  excludeCourseIds?: ReadonlySet<string>
}): ScheduleListBlockProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const excludeCourseIds = params.excludeCourseIds
  const rows: ScheduleRowProps[] = []

  for (const item of params.items) {
    if (item.contentType !== 'classes') {
      continue
    }
    const doc = item.data
    const className = cleanString(doc.name)
    const startDate = doc.startDate as DateInput | undefined
    if (!className || !startDate) {
      continue
    }

    if (excludeCourseIds && excludeCourseIds.size > 0) {
      const courseId = extractRelationId(doc.course)
      if (courseId !== undefined && excludeCourseIds.has(String(courseId))) {
        continue
      }
    }

    const computed = computeClassStatus(
      {
        _status: doc._status === 'published' ? 'published' : 'draft',
        publishStatus: isClassPublishStatus(doc.publishStatus) ? doc.publishStatus : null,
        startDate,
        endDate: (doc.endDate as DateInput | null | undefined) ?? null,
        registrationDeadline: (doc.registrationDeadline as DateInput | null | undefined) ?? null,
        capacity: typeof doc.capacity === 'number' ? doc.capacity : 0,
        manuallyClosed: doc.manuallyClosed === true,
        postponed: doc.postponed === true,
      },
      {
        now: params.now,
        seatsTaken: params.seatsTakenByClassId?.get(String(item.contentId)) ?? 0,
        almostFullSeats,
      },
    )

    if (!isClassPubliclyListed(computed)) {
      continue
    }

    const courseObj =
      doc.course && typeof doc.course === 'object' ? (doc.course as Record<string, unknown>) : null
    const courseSlug = cleanString(courseObj?.slug)
    const locationObj =
      doc.location && typeof doc.location === 'object'
        ? (doc.location as Record<string, unknown>)
        : null

    const accepting = isClassAcceptingRegistration(computed.enrollmentStatus)
    const priceVnd = isValidVnd(doc.priceVnd) ? doc.priceVnd : 0

    rows.push({
      id: String(item.contentId),
      dayMonth: formatVnDayMonth(startDate),
      weekday: formatVnWeekday(startDate),
      className,
      courseTitle: cleanString(courseObj?.title),
      priceLabel: formatVnd(priceVnd),
      locationLabel: cleanString(locationObj?.city) || cleanString(locationObj?.name) || 'Liên hệ',
      scheduleNote: cleanString(doc.scheduleNote),
      status: computed.enrollmentStatus,
      seatsLeft: computed.seatsLeft,
      postponed: computed.postponed,
      ctaLabel: accepting ? 'Đăng ký' : 'Đăng ký đợt sau',
      ctaVariant: accepting ? 'primary' : 'secondary',
      ctaHref: courseSlug ? `/courses/${courseSlug}/` : '/courses/',
    })
  }

  if (rows.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Lịch khai giảng',
    title: cleanString(params.slot.title) || 'Lịch khai giảng sắp tới',
    subtitle: cleanString(params.slot.subtitle),
    rows,
  }
}
