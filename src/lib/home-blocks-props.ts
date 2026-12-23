import {
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
} from '@/domain/class'
import { type BayWorldZone, formatDistance, zoneForPath } from '@/lib/bay-world'
import {
  buildInitials,
  extractMediaAsset,
  extractPrimaryVideo,
  type MediaAssetProps,
  type VideoFacadeData,
} from '@/lib/media-asset'
import { formatVnd, isValidVnd } from '@/lib/money'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import { type DateInput, formatVnDate } from '@/lib/time'

import type { CourseClassSummaryInput } from './home-props'
import type { SlotHeadingMeta } from './home-secondary-props'

export interface CampaignCourseCardProps {
  id: string
  title: string
  summary: string | null
  startDateLabel: string
  priceLabel: string
  ctaLabel: string
  ctaHref: string
}

export interface CampaignBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  secondaryCtaLabel: string
  secondaryCtaHref: string
  footnote: string | null
  courses: CampaignCourseCardProps[]
  courseIds: string[]
}

export interface ExploreTileProps {
  id: string
  title: string
  description: string
  href: string
  image: MediaAssetProps
  zoneTag: string | null
}

export interface ExploreBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  items: ExploreTileProps[]
}

export interface ProofBlockProps {
  slotKey: string
  eyebrow: string
  title: string
  subtitle: string | null
  media: {
    video: VideoFacadeData | null
    image: MediaAssetProps | null
    alt: string
  }
  quote: {
    text: string
    studentName: string
    studentInitials: string
    courseTitle: string | null
    courseHref: string | null
  }
  instructor: {
    id: string
    name: string
    initials: string
    roleTitle: string | null
    bioExcerpt: string | null
    avatar: MediaAssetProps | null
    teamHref: string
    teamCtaLabel: string
  }
}

export interface CampaignSlotConfigInput {
  eyebrow?: string | null
  secondaryCtaLabel?: string | null
  secondaryCtaHref?: string | null
  footnote?: string | null
}

export interface ExploreRawItemInput {
  id?: string | null
  image?: unknown
  title?: string | null
  description?: string | null
  href?: string | null
}

export const DEFAULT_CAMPAIGN_EYEBROW = 'Đang tuyển sinh'
export const DEFAULT_CAMPAIGN_TITLE = 'Chứng chỉ điều khiển UAV'
export const DEFAULT_CAMPAIGN_SECONDARY_CTA_LABEL = 'So sánh các hạng'
export const DEFAULT_CAMPAIGN_FOOTNOTE =
  'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.'
export const DEFAULT_EXPLORE_TITLE = 'Khám phá thế giới UAV cùng BAY'
export const DEFAULT_PROOF_TITLE = 'Bay thật. Người thật.'

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function isSafeInternalHref(value: string | null): value is string {
  return Boolean(value && value.startsWith('/') && !value.startsWith('//'))
}

function toTimestampMs(value: DateInput): number {
  const date = value instanceof Date ? value : new Date(value)
  const ms = date.getTime()
  return Number.isFinite(ms) ? ms : Number.POSITIVE_INFINITY
}

/**
 * HOME-01: Selects the nearest upcoming class that is still accepting registrations
 * (`open` or `almost_full`, published, not closed/full/postponed/past deadline) for a course.
 */
export function findNearestAcceptingClass(params: {
  courseId: number | string
  classes: readonly CourseClassSummaryInput[]
  now: DateInput
  almostFullSeats?: number
}): { id: string; startDate: DateInput; formattedDate: string } | null {
  const targetCourseId = String(params.courseId)
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS

  let best: { id: string; startDate: DateInput; startMs: number } | null = null

  for (const cls of params.classes) {
    if (String(cls.courseId) !== targetCourseId) {
      continue
    }
    let computed
    try {
      computed = computeClassStatus(cls, {
        now: params.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats,
      })
    } catch {
      continue
    }
    if (!isClassAcceptingRegistration(computed.enrollmentStatus)) {
      continue
    }

    const startMs = toTimestampMs(cls.startDate)
    if (!Number.isFinite(startMs)) {
      continue
    }
    if (!best || startMs < best.startMs) {
      best = {
        id: String(cls.id),
        startDate: cls.startDate,
        startMs,
      }
    }
  }

  if (!best) {
    return null
  }

  try {
    return {
      id: best.id,
      startDate: best.startDate,
      formattedDate: formatVnDate(best.startDate),
    }
  } catch {
    return null
  }
}

/**
 * HOME-01 Block 1 (`home.campaign` — Tuyển sinh chứng chỉ):
 * Maps 1–2 published courses selected in CMS slot to black cards inside the orange campaign band.
 * Returns `null` (hides block) when no valid published course is configured.
 */
export function mapCampaignBlockProps(params: {
  slot: SlotHeadingMeta | null
  config?: CampaignSlotConfigInput | null
  courses: readonly Record<string, unknown>[]
  classes: readonly CourseClassSummaryInput[]
  now: DateInput
  almostFullSeats?: number
}): CampaignBlockProps | null {
  if (!params.slot || params.courses.length === 0) {
    return null
  }

  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const cards: CampaignCourseCardProps[] = []
  const seenIds = new Set<string>()

  for (const doc of params.courses) {
    if (cards.length >= 2) {
      break
    }
    if (doc._status !== 'published') {
      continue
    }
    const id = doc.id !== undefined && doc.id !== null ? String(doc.id) : null
    const title = cleanString(doc.title)
    const slug = cleanString(doc.slug)
    if (!id || !title || !slug || seenIds.has(id)) {
      continue
    }
    seenIds.add(id)

    const nearest = findNearestAcceptingClass({
      courseId: id,
      classes: params.classes,
      now: params.now,
      almostFullSeats,
    })

    const priceLabel = isValidVnd(doc.referencePriceVnd)
      ? formatVnd(doc.referencePriceVnd)
      : 'Liên hệ'

    cards.push({
      id,
      title,
      summary: cleanString(doc.summary),
      startDateLabel: nearest ? nearest.formattedDate : 'Chờ đủ lớp',
      priceLabel,
      ctaLabel: 'Đăng ký',
      ctaHref: `/courses/${slug}/`,
    })
  }

  if (cards.length === 0) {
    return null
  }

  const rawSecondaryHref = cleanString(params.config?.secondaryCtaHref)
  const secondaryCtaHref = isSafeInternalHref(rawSecondaryHref) ? rawSecondaryHref : '/courses/'

  return {
    slotKey: params.slot.key,
    eyebrow: cleanString(params.config?.eyebrow) ?? DEFAULT_CAMPAIGN_EYEBROW,
    title: cleanString(params.slot.title) ?? DEFAULT_CAMPAIGN_TITLE,
    secondaryCtaLabel:
      cleanString(params.config?.secondaryCtaLabel) ?? DEFAULT_CAMPAIGN_SECONDARY_CTA_LABEL,
    secondaryCtaHref,
    footnote:
      params.config?.footnote === ''
        ? null
        : (cleanString(params.config?.footnote) ?? DEFAULT_CAMPAIGN_FOOTNOTE),
    courses: cards,
    courseIds: cards.map((c) => c.id),
  }
}

/**
 * HOME-01 Block 2 (`home.explore` — Khám phá):
 * Renders 3–4 vertical 3:4 photo tiles (16:10 on mobile). Automatically hides if fewer than 3 valid
 * tiles exist. Adds `"ZONE CODE · D 450m"` telemetry tag strictly when `bayWorldEnabled = true`
 * and `zoneForPath(href, zones)` matches a configured zone.
 */
export function mapExploreBlockProps(params: {
  slot: SlotHeadingMeta | null
  items: readonly ExploreRawItemInput[]
  bayWorldEnabled: boolean
  zones: readonly BayWorldZone[]
}): ExploreBlockProps | null {
  if (!params.slot || !Array.isArray(params.items) || params.items.length < 3) {
    return null
  }

  const mapped: ExploreTileProps[] = []

  for (let i = 0; i < params.items.length && mapped.length < 4; i += 1) {
    const raw = params.items[i]
    if (!raw) {
      continue
    }
    const title = cleanString(raw.title)
    const description = cleanString(raw.description)
    const href = cleanString(raw.href)
    const image = extractMediaAsset(raw.image, 'card') ?? extractMediaAsset(raw.image, 'hero')
    if (!title || !description || !isSafeInternalHref(href) || !image) {
      continue
    }

    let zoneTag: string | null = null
    if (params.bayWorldEnabled && params.zones.length > 0) {
      const matchedZone = zoneForPath(href, params.zones)
      if (matchedZone) {
        zoneTag = `${matchedZone.zoneCode} · D ${formatDistance(matchedZone.distanceM)}`
      }
    }

    mapped.push({
      id: cleanString(raw.id) ?? `explore-${i + 1}`,
      title,
      description,
      href,
      image,
      zoneTag,
    })
  }

  if (mapped.length < 3) {
    return null
  }

  return {
    slotKey: params.slot.key,
    eyebrow: 'Khám phá',
    title: cleanString(params.slot.title) ?? DEFAULT_EXPLORE_TITLE,
    subtitle: cleanString(params.slot.subtitle),
    items: mapped,
  }
}

function limitToTwoSentences(text: string): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (!normalized) {
    return ''
  }
  const parts = normalized.match(/[^.!?]+[.!?]*/g)
  if (!parts || parts.length <= 2) {
    return normalized
  }
  return parts
    .slice(0, 2)
    .map((part) => part.trim())
    .join(' ')
}

export function extractProofQuote(storyDoc: Record<string, unknown>): string | null {
  const summary = cleanString(storyDoc.summary)
  if (summary) {
    return limitToTwoSentences(summary)
  }
  const outcome = cleanString(storyDoc.outcomeHeadline)
  if (outcome) {
    return limitToTwoSentences(outcome)
  }
  const fromBody = cleanString(extractPlainTextFromLexical(storyDoc.body, 220))
  return fromBody ? limitToTwoSentences(fromBody) : null
}

/**
 * HOME-01 Block 3 (`home.proof` — Bay thật. Người thật.):
 * Requires BOTH a published + consent-confirmed student story (with media + quote) AND a published
 * person from `people`. Automatically returns `null` if either side is missing, draft, or unconsented.
 */
export function mapProofBlockProps(params: {
  slot: SlotHeadingMeta | null
  story: Record<string, unknown> | null | undefined
  person: Record<string, unknown> | null | undefined
}): ProofBlockProps | null {
  if (!params.slot || !params.story || !params.person) {
    return null
  }

  const story = params.story
  const person = params.person

  // Enforce published + consentConfirmed on student story, and published on person
  if (story._status !== 'published' || story.consentConfirmed !== true) {
    return null
  }
  if (person._status !== 'published') {
    return null
  }

  const studentName = cleanString(story.studentName)
  const quoteText = extractProofQuote(story)
  const personName = cleanString(person.name)
  if (!studentName || !quoteText || !personName) {
    return null
  }

  const galleryFirst =
    Array.isArray(story.gallery) && story.gallery[0] && typeof story.gallery[0] === 'object'
      ? (extractMediaAsset((story.gallery[0] as Record<string, unknown>).image, 'hero') ??
        extractMediaAsset((story.gallery[0] as Record<string, unknown>).image, 'card'))
      : null
  const avatarLarge =
    extractMediaAsset(story.avatar, 'hero') ?? extractMediaAsset(story.avatar, 'card')
  const fallbackImage = galleryFirst ?? avatarLarge
  const video = extractPrimaryVideo(story.videos, fallbackImage, 'hero')

  if (!video && !fallbackImage) {
    return null
  }

  const courseObj =
    story.course && typeof story.course === 'object'
      ? (story.course as Record<string, unknown>)
      : null
  const courseTitle = cleanString(courseObj?.title)
  const courseSlug = cleanString(courseObj?.slug)

  const personAvatar =
    extractMediaAsset(person.avatar, 'thumbnail') ?? extractMediaAsset(person.avatar, 'card')
  const personBio = cleanString(extractPlainTextFromLexical(person.bio, 140))

  return {
    slotKey: params.slot.key,
    eyebrow: 'Bay thật · Người thật',
    title: cleanString(params.slot.title) ?? DEFAULT_PROOF_TITLE,
    subtitle: cleanString(params.slot.subtitle),
    media: {
      video,
      image: fallbackImage,
      alt: cleanString(story.title) ?? studentName,
    },
    quote: {
      text: quoteText,
      studentName,
      studentInitials: buildInitials(studentName),
      courseTitle,
      courseHref: courseSlug ? `/courses/${courseSlug}/` : null,
    },
    instructor: {
      id: String(person.id ?? personName),
      name: personName,
      initials: buildInitials(personName),
      roleTitle: cleanString(person.roleTitle),
      bioExcerpt: personBio,
      avatar: personAvatar,
      teamHref: '/about/',
      teamCtaLabel: 'Gặp đội ngũ →',
    },
  }
}

/**
 * Sorts homepage body slot keys according to `displayOrder` persisted on `slots`,
 * falling back to each slot's canonical default order when unset.
 * `home.hero` and `home.showreel` always remain pinned at the top.
 */
export function sortHomepageSlotKeys<T extends string>(
  keys: readonly T[],
  displayOrderByKey: ReadonlyMap<string, number | null | undefined>,
  defaultOrderByKey: ReadonlyMap<string, number>,
): T[] {
  const pinned: T[] = []
  const body: T[] = []

  for (const key of keys) {
    if (key === 'home.hero' || key === 'home.showreel') {
      pinned.push(key)
    } else {
      body.push(key)
    }
  }

  pinned.sort((a, b) => (defaultOrderByKey.get(a) ?? 0) - (defaultOrderByKey.get(b) ?? 0))

  body.sort((a, b) => {
    const orderA = displayOrderByKey.get(a)
    const orderB = displayOrderByKey.get(b)
    const effectiveA =
      typeof orderA === 'number' && Number.isFinite(orderA)
        ? orderA
        : (defaultOrderByKey.get(a) ?? 999)
    const effectiveB =
      typeof orderB === 'number' && Number.isFinite(orderB)
        ? orderB
        : (defaultOrderByKey.get(b) ?? 999)
    if (effectiveA !== effectiveB) {
      return effectiveA - effectiveB
    }
    return (defaultOrderByKey.get(a) ?? 999) - (defaultOrderByKey.get(b) ?? 999)
  })

  return [...pinned, ...body]
}
