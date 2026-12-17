import {
  type ClassEnrollmentStatus,
  type ClassPublishStatus,
  computeClassStatus,
  type ComputedClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
} from '@/domain/class'
import { isSafeNavigationUrl } from '@/domain/navigation'
import type { ResolvedPlacementItem } from '@/domain/placement'
import type { ListingCardItem } from '@/components/listing'
import {
  type CourseCertificateInfo,
  extractCourseCertificateInfo,
} from '@/lib/course-detail-helpers'
import {
  computeCourseDisplayPrice,
  mapStudentStoriesBlockProps,
  type SlotHeadingMeta,
  type StudentStoryCardProps,
} from '@/lib/home-props'
import {
  buildTelHref,
  type ClassStatusBadgeSpec,
  getClassStatusBadgeSpec,
} from '@/lib/layout-props'
import { buildInitials, extractMediaAsset, type MediaAssetProps } from '@/lib/media-asset'
import { formatVnd, isValidVnd } from '@/lib/money'
import { extractPlainTextFromLexical } from '@/lib/richtext'
import {
  buildContentCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
  extractRelationId,
} from '@/lib/seo'
import {
  type DateInput,
  formatVnDate,
  formatVnWeekday,
  getVnDateParts,
  toDate,
  toVnDateKey,
} from '@/lib/time'

export const COURSE_LEARNING_MODE_LABELS: Record<'offline' | 'online' | 'hybrid', string> = {
  offline: 'Trực tiếp (Offline)',
  online: 'Trực tuyến (Online)',
  hybrid: 'Kết hợp (Hybrid)',
}

export const COURSE_LEVEL_VALUES = ['beginner', 'intermediate', 'advanced'] as const
export type CourseLevelValue = (typeof COURSE_LEVEL_VALUES)[number]

export const COURSE_LEVEL_LABELS: Record<CourseLevelValue, string> = {
  beginner: 'Cơ bản (Người mới)',
  intermediate: 'Trung cấp',
  advanced: 'Chuyên sâu',
}

export function isCourseLevelValue(value: unknown): value is CourseLevelValue {
  return (
    typeof value === 'string' && (COURSE_LEVEL_VALUES as readonly string[]).includes(value.trim())
  )
}

export interface SeatProgressProps {
  capacity: number
  seatsLeft: number
  seatsTaken: number
  occupancyPercent: number
  tone: 'success' | 'warning' | 'danger'
  label: string
}

/**
 * UX-01: Pure helper computing class seat occupancy progress bar percentage, semantic color tone,
 * and aggregate label (e.g. "Còn 10/12 chỗ"). Contains strictly aggregate counts, zero PII.
 */
export function computeSeatProgress(params: {
  capacity: number
  seatsLeft: number
  enrollmentStatus: ClassEnrollmentStatus
  postponed: boolean
}): SeatProgressProps {
  const safeCapacity =
    typeof params.capacity === 'number' && Number.isFinite(params.capacity) && params.capacity > 0
      ? Math.trunc(params.capacity)
      : 0
  const safeSeatsLeft =
    typeof params.seatsLeft === 'number' && Number.isFinite(params.seatsLeft)
      ? Math.min(safeCapacity, Math.max(0, Math.trunc(params.seatsLeft)))
      : 0
  const seatsTaken = Math.max(0, safeCapacity - safeSeatsLeft)
  const occupancyPercent =
    safeCapacity > 0
      ? Math.min(100, Math.max(0, Math.round((seatsTaken / safeCapacity) * 100)))
      : 100

  let tone: 'success' | 'warning' | 'danger'
  if (params.postponed) {
    tone = 'warning'
  } else if (
    params.enrollmentStatus === 'full' ||
    params.enrollmentStatus === 'closed' ||
    safeSeatsLeft === 0
  ) {
    tone = 'danger'
  } else if (params.enrollmentStatus === 'almost_full' || occupancyPercent >= 75) {
    tone = 'warning'
  } else {
    tone = 'success'
  }

  let label: string
  if (params.enrollmentStatus === 'full' || (safeCapacity > 0 && safeSeatsLeft === 0)) {
    label = `Đã đủ ${safeCapacity}/${safeCapacity} chỗ`
  } else if (params.enrollmentStatus === 'closed' && !params.postponed) {
    label = `Đóng đăng ký (${seatsTaken}/${safeCapacity} chỗ)`
  } else {
    label = `Còn ${safeSeatsLeft}/${safeCapacity} chỗ`
  }

  return {
    capacity: safeCapacity,
    seatsLeft: safeSeatsLeft,
    seatsTaken,
    occupancyPercent,
    tone,
    label,
  }
}

export interface CourseContactConfig {
  zaloUrl: string | null
  hotline: string | null
  hotlineHref: string | null
}

export interface CourseLocationOptionProps {
  id: string
  name: string
  city: string | null
  label: string
}

export const DEFAULT_CONSENT_TEXT =
  'Tôi đồng ý để BAY Academy liên hệ và xử lý thông tin theo Chính sách bảo mật.'

export const DEFAULT_PRIVACY_POLICY_HREF = '/p/chinh-sach-bao-mat/'

export const DEFAULT_WAITLIST_THRESHOLD = 5

export interface CourseClassInput {
  id: number | string
  name: string
  _status?: 'draft' | 'published' | null
  publishStatus?: ClassPublishStatus | null
  startDate: DateInput
  endDate?: DateInput | null
  registrationDeadline?: DateInput | null
  scheduleNote?: string | null
  locationId?: number | string | null
  locationName?: string | null
  locationCity?: string | null
  locationAddress?: string | null
  capacity: number
  priceVnd: number
  manuallyClosed?: boolean | null
  postponed?: boolean | null
  postponedNote?: string | null
  seatsTaken?: number
}

export interface CourseClassRowProps {
  id: string
  name: string
  startDateLabel: string
  startDayNumber: string
  startMonthShort: string
  endDateLabel: string | null
  weekdayLabel: string
  locationId: string | null
  locationLabel: string
  locationAddress: string | null
  scheduleNote: string | null
  priceVnd: number
  priceLabel: string
  enrollmentStatus: ClassEnrollmentStatus
  capacity: number
  seatsTaken: number
  seatsLeft: number
  occupancyPercent: number
  seatProgressTone: 'success' | 'warning' | 'danger'
  seatProgressLabel: string
  postponed: boolean
  postponedNote: string | null
  badge: ClassStatusBadgeSpec
  canRegister: boolean
  ctaMode: 'class' | 'waitlist'
  ctaLabel: string
}

export interface CoursePastClassRowProps {
  id: string
  name: string
  startDateLabel: string
  startDayNumber: string
  startMonthShort: string
  endDateLabel: string | null
  locationLabel: string
  scheduleNote: string | null
  statusLabel: 'Đang diễn ra' | 'Đã kết thúc'
}

export interface CoursePublicWaitlistGroup {
  groupKey: string
  locationId: string | null
  locationName: string
  preferredMonth: string | null
  monthLabel: string
  memberCount: number
  threshold: number
  progressPercent: number
  isReady: boolean
  isAlmostReady: boolean
}

export interface CourseInstructorProps {
  id: string
  name: string
  initials: string
  roleTitle: string | null
  bioExcerpt: string | null
  avatar: MediaAssetProps | null
}

export interface CourseFaqItemProps {
  id: string
  question: string
  answer: string
}

export interface CourseTermPillProps {
  id: string
  name: string
  slug: string
  href: string
}

export interface CourseTestimonialItemProps {
  id: string
  quote: string
  authorName: string
  authorInitials: string
  rating: number | null
  avatar: MediaAssetProps | null
  photo: MediaAssetProps | null
}

export interface CourseTestimonialsSectionProps {
  slotKey: string
  title: string
  subtitle: string | null
  items: CourseTestimonialItemProps[]
}

export interface CourseStoriesSectionProps {
  slotKey: string
  title: string
  subtitle: string | null
  stories: StudentStoryCardProps[]
}

export interface CourseDetailProps {
  id: string
  title: string
  slug: string
  isDraft: boolean
  summary: string | null
  heroImage: MediaAssetProps | null
  learningModeLabel: string | null
  levelLabel: string | null
  durationLabel: string | null
  terms: CourseTermPillProps[]
  priceLabel: string
  acceptsWaitlist: boolean
  hasDisplayedClasses: boolean
  hasAcceptingClasses: boolean
  openClassCount: number
  nowIso: string
  waitlistThreshold: number
  availableLocations: CourseLocationOptionProps[]
  consentText: string
  privacyPolicyHref: string
  intro: unknown
  outcomes: unknown
  audienceNote: unknown
  prerequisites: unknown
  curriculum: unknown
  certificateInfo: CourseCertificateInfo | null
  instructors: CourseInstructorProps[]
  faq: CourseFaqItemProps[]
  classes: CourseClassRowProps[]
  pastClasses: CoursePastClassRowProps[]
  waitlistGroups: CoursePublicWaitlistGroup[]
  stories: CourseStoriesSectionProps | null
  testimonials: CourseTestimonialsSectionProps | null
  relatedProjects: ListingCardItem[]
  contact: CourseContactConfig
}

export interface CourseSeoMetadataResult {
  title: string
  description: string
  canonical: string
  ogImageUrl: string | null
  ogImageAlt: string | null
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function hasLexicalContent(value: unknown): boolean {
  return extractPlainTextFromLexical(value, 24).length > 0
}

/**
 * BR-CLS-03 / BR-CLS-04 / BR-CLS-05:
 * Maps computed class status to exact Vietnamese course-page badge labels:
 * - open -> "Còn chỗ"
 * - almost_full -> "Còn N chỗ"
 * - full -> "Đã đủ chỗ"
 * - postponed -> "Tạm hoãn"
 * - closed -> "Đóng đăng ký"
 */
export function getCourseClassBadgeSpec(computed: ComputedClassStatus): ClassStatusBadgeSpec {
  return getClassStatusBadgeSpec({
    status: computed.enrollmentStatus,
    seatsLeft: computed.enrollmentStatus === 'almost_full' ? computed.seatsLeft : null,
    postponed: computed.postponed,
  })
}

export function buildCourseContactConfig(
  contact?: {
    zaloUrl?: string | null
    hotline?: string | null
  } | null,
): CourseContactConfig {
  const rawZalo = cleanString(contact?.zaloUrl)
  const zaloUrl = rawZalo && isSafeNavigationUrl(rawZalo) ? rawZalo : null
  const hotline = cleanString(contact?.hotline)
  const hotlineHref = buildTelHref(hotline)
  return {
    zaloUrl,
    hotline,
    hotlineHref,
  }
}

/**
 * BR-CLS-05 & AC-CLS-03: Filters to published upcoming classes, sorts by startDate asc,
 * computes status purely from `src/domain/class/status.ts`, and chooses class vs waitlist CTA.
 */
export function formatClassLocationLabel(
  locationName?: string | null,
  locationCity?: string | null,
): string {
  const name = cleanString(locationName)
  const city = cleanString(locationCity)
  if (!name && !city) {
    return 'Liên hệ'
  }
  if (!name) {
    return city!
  }
  if (!city) {
    return name
  }
  // Avoid repeating city when location name already includes it (e.g. "Sân bay Hòa Lạc — Hà Nội")
  if (name.toLocaleLowerCase('vi').includes(city.toLocaleLowerCase('vi'))) {
    return name
  }
  return `${name} · ${city}`
}

export function mapCourseClassesToProps(params: {
  classes: readonly CourseClassInput[]
  now: DateInput
  almostFullSeats?: number
}): CourseClassRowProps[] {
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const listed: Array<{ sortTime: number; row: CourseClassRowProps }> = []

  for (const cls of params.classes) {
    let startTime: number
    try {
      startTime = toDate(cls.startDate).getTime()
    } catch {
      continue
    }

    const computed = computeClassStatus(
      {
        _status: cls._status ?? 'draft',
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        capacity: cls.capacity,
        manuallyClosed: cls.manuallyClosed === true,
        postponed: cls.postponed === true,
      },
      {
        now: params.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats,
      },
    )

    if (!isClassPubliclyListed(computed)) {
      continue
    }

    const canRegister = isClassAcceptingRegistration(computed.enrollmentStatus)
    const priceVnd = isValidVnd(cls.priceVnd) ? cls.priceVnd : 0

    let endDateLabel: string | null = null
    if (cls.endDate) {
      try {
        endDateLabel = formatVnDate(cls.endDate)
      } catch {
        endDateLabel = null
      }
    }

    const locationLabel = formatClassLocationLabel(cls.locationName, cls.locationCity)

    const vnStart = getVnDateParts(cls.startDate)
    const startDayNumber = String(vnStart.day).padStart(2, '0')
    const startMonthShort = `TH${String(vnStart.month).padStart(2, '0')}`
    const seatProgress = computeSeatProgress({
      capacity: cls.capacity,
      seatsLeft: computed.seatsLeft,
      enrollmentStatus: computed.enrollmentStatus,
      postponed: computed.postponed,
    })

    listed.push({
      sortTime: startTime,
      row: {
        id: String(cls.id),
        name: cleanString(cls.name) || 'Đợt khai giảng',
        startDateLabel: formatVnDate(cls.startDate),
        startDayNumber,
        startMonthShort,
        endDateLabel,
        weekdayLabel: formatVnWeekday(cls.startDate),
        locationId:
          cls.locationId !== undefined && cls.locationId !== null ? String(cls.locationId) : null,
        locationLabel,
        locationAddress: cleanString(cls.locationAddress),
        scheduleNote: cleanString(cls.scheduleNote),
        priceVnd,
        priceLabel: formatVnd(priceVnd),
        enrollmentStatus: computed.enrollmentStatus,
        capacity: seatProgress.capacity,
        seatsTaken: seatProgress.seatsTaken,
        seatsLeft: computed.seatsLeft,
        occupancyPercent: seatProgress.occupancyPercent,
        seatProgressTone: seatProgress.tone,
        seatProgressLabel: seatProgress.label,
        postponed: computed.postponed,
        postponedNote: computed.postponed ? cleanString(cls.postponedNote) : null,
        badge: getCourseClassBadgeSpec(computed),
        canRegister,
        ctaMode: canRegister ? 'class' : 'waitlist',
        ctaLabel: canRegister ? 'Đăng ký' : 'Đăng ký chờ đợt sau',
      },
    })
  }

  return listed.sort((a, b) => a.sortTime - b.sortTime).map((entry) => entry.row)
}

/**
 * UX-01: Extracts published non-cancelled, non-hidden classes that have already started or finished
 * (VN timezone) for the collapsible "Xem N lớp đã khai giảng" archive on the course detail page.
 * Sorted newest first; strictly non-PII.
 */
export function mapPastCourseClassesToProps(params: {
  classes: readonly CourseClassInput[]
  now: DateInput
  almostFullSeats?: number
}): CoursePastClassRowProps[] {
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const past: Array<{ sortTime: number; row: CoursePastClassRowProps }> = []

  for (const cls of params.classes) {
    let startTime: number
    try {
      startTime = toDate(cls.startDate).getTime()
    } catch {
      continue
    }

    const computed = computeClassStatus(
      {
        _status: cls._status ?? 'draft',
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        capacity: cls.capacity,
        manuallyClosed: cls.manuallyClosed === true,
        postponed: cls.postponed === true,
      },
      {
        now: params.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats,
      },
    )

    if (
      computed.publishStatus !== 'published' ||
      (computed.progressStatus !== 'ongoing' && computed.progressStatus !== 'finished')
    ) {
      continue
    }

    const vnStart = getVnDateParts(cls.startDate)
    const startDayNumber = String(vnStart.day).padStart(2, '0')
    const startMonthShort = `TH${String(vnStart.month).padStart(2, '0')}`

    let endDateLabel: string | null = null
    if (cls.endDate) {
      try {
        endDateLabel = formatVnDate(cls.endDate)
      } catch {
        endDateLabel = null
      }
    }

    const locationLabel = formatClassLocationLabel(cls.locationName, cls.locationCity)

    past.push({
      sortTime: startTime,
      row: {
        id: String(cls.id),
        name: cleanString(cls.name) || 'Đợt khai giảng',
        startDateLabel: formatVnDate(cls.startDate),
        startDayNumber,
        startMonthShort,
        endDateLabel,
        locationLabel,
        scheduleNote: cleanString(cls.scheduleNote),
        statusLabel: computed.progressStatus === 'ongoing' ? 'Đang diễn ra' : 'Đã kết thúc',
      },
    })
  }

  return past.sort((a, b) => b.sortTime - a.sortTime).map((entry) => entry.row)
}

function deriveDurationFromClasses(classes: readonly CourseClassInput[]): string | null {
  for (const cls of classes) {
    if (!cls.startDate || !cls.endDate) {
      continue
    }
    try {
      const startKey = toVnDateKey(cls.startDate)
      const endKey = toVnDateKey(cls.endDate)
      const startMs = Date.parse(`${startKey}T00:00:00Z`)
      const endMs = Date.parse(`${endKey}T00:00:00Z`)
      if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
        const days = Math.round((endMs - startMs) / 86_400_000) + 1
        if (days >= 1 && days <= 90) {
          return `${days} ngày`
        }
      }
    } catch {
      continue
    }
  }
  return null
}

function mapTestimonialsSection(params: {
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): CourseTestimonialsSectionProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const mapped: CourseTestimonialItemProps[] = []
  for (const item of params.items) {
    if (item.contentType !== 'testimonials') {
      continue
    }
    const doc = item.data
    const quote = cleanString(doc.quote)
    const authorName = cleanString(doc.authorName)
    if (!quote || !authorName) {
      continue
    }
    const rating =
      typeof doc.rating === 'number' &&
      Number.isInteger(doc.rating) &&
      doc.rating >= 1 &&
      doc.rating <= 5
        ? doc.rating
        : null

    mapped.push({
      id: String(item.contentId),
      quote,
      authorName,
      authorInitials: buildInitials(authorName),
      rating,
      avatar: extractMediaAsset(doc.avatar, 'thumbnail'),
      photo: extractMediaAsset(doc.photo, 'card'),
    })
  }

  if (mapped.length === 0) {
    return null
  }

  return {
    slotKey: params.slot.key,
    title: cleanString(params.slot.title) || 'Học viên nói gì về khóa học này',
    subtitle: cleanString(params.slot.subtitle),
    items: mapped,
  }
}

function mapStoriesSection(params: {
  courseId: number | string | undefined
  slot: SlotHeadingMeta | null
  items: readonly ResolvedPlacementItem<Record<string, unknown>>[]
}): CourseStoriesSectionProps | null {
  if (!params.slot || params.items.length === 0) {
    return null
  }

  const eligibleItems = params.items.filter((item) => {
    if (item.contentType !== 'student-stories') {
      return false
    }
    const doc = item.data
    if (doc._status && doc._status !== 'published') {
      return false
    }
    if (params.courseId !== undefined && 'course' in doc) {
      const storyCourseId = extractRelationId(doc.course)
      if (storyCourseId !== undefined && String(storyCourseId) !== String(params.courseId)) {
        return false
      }
    }
    return true
  })

  if (eligibleItems.length === 0) {
    return null
  }

  const mapped = mapStudentStoriesBlockProps({
    slot: params.slot,
    items: eligibleItems,
  })
  if (!mapped || mapped.stories.length === 0) {
    return null
  }

  return {
    slotKey: mapped.slotKey,
    title: cleanString(params.slot.title) || 'Học viên khóa này đang làm gì',
    subtitle: mapped.subtitle,
    stories: mapped.stories,
  }
}

export function mapCourseDetailProps(params: {
  course: Record<string, unknown>
  classes: readonly CourseClassInput[]
  waitlistGroups?: readonly CoursePublicWaitlistGroup[]
  storiesSlot?: SlotHeadingMeta | null
  storiesItems?: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  testimonialsSlot?: SlotHeadingMeta | null
  testimonialsItems?: readonly ResolvedPlacementItem<Record<string, unknown>>[]
  relatedProjects?: readonly ListingCardItem[]
  contact: CourseContactConfig
  now: DateInput
  almostFullSeats?: number
  waitlistThresholdDefault?: number
  consentText?: string | null
  privacyPolicyHref?: string | null
  vocabularyKey?: string
}): CourseDetailProps {
  const doc = params.course
  const vocabKey = params.vocabularyKey ?? 'linh-vuc'

  const listedClasses = mapCourseClassesToProps({
    classes: params.classes,
    now: params.now,
    almostFullSeats: params.almostFullSeats,
  })
  const pastClasses = mapPastCourseClassesToProps({
    classes: params.classes,
    now: params.now,
    almostFullSeats: params.almostFullSeats,
  })

  const priceLabel = computeCourseDisplayPrice({
    classPrices: listedClasses.map((cls) => cls.priceVnd),
    referencePriceVnd: typeof doc.referencePriceVnd === 'number' ? doc.referencePriceVnd : null,
  })

  const rawLearningMode = cleanString(doc.learningMode)
  const learningModeLabel =
    rawLearningMode === 'offline' || rawLearningMode === 'online' || rawLearningMode === 'hybrid'
      ? COURSE_LEARNING_MODE_LABELS[rawLearningMode]
      : null

  const rawLevel = cleanString(doc.level)
  const levelLabel = isCourseLevelValue(rawLevel) ? COURSE_LEVEL_LABELS[rawLevel] : null
  const durationLabel = cleanString(doc.durationLabel) ?? deriveDurationFromClasses(params.classes)
  const openClassCount = listedClasses.filter((cls) => cls.canRegister).length

  const terms: CourseTermPillProps[] = []
  if (Array.isArray(doc.terms)) {
    for (const rawTerm of doc.terms) {
      if (!rawTerm || typeof rawTerm !== 'object') {
        continue
      }
      const term = rawTerm as Record<string, unknown>
      if (term.visible === false) {
        continue
      }
      const name = cleanString(term.name)
      const slug = cleanString(term.slug)
      const id = extractRelationId(term)
      if (name && slug && id !== undefined) {
        terms.push({
          id: String(id),
          name,
          slug,
          href: `/courses/?${encodeURIComponent(vocabKey)}=${encodeURIComponent(slug)}`,
        })
      }
    }
  }

  const instructors: CourseInstructorProps[] = []
  if (Array.isArray(doc.instructors)) {
    for (const rawPerson of doc.instructors) {
      if (!rawPerson || typeof rawPerson !== 'object') {
        continue
      }
      const person = rawPerson as Record<string, unknown>
      if (person._status && person._status !== 'published') {
        continue
      }
      const name = cleanString(person.name)
      if (!name) {
        continue
      }
      const rawBio =
        typeof person.bio === 'string'
          ? cleanString(person.bio)
          : cleanString(extractPlainTextFromLexical(person.bio, 180))

      instructors.push({
        id: String(person.id ?? name),
        name,
        initials: buildInitials(name),
        roleTitle: cleanString(person.roleTitle),
        bioExcerpt: rawBio,
        avatar: extractMediaAsset(person.avatar, 'thumbnail'),
      })
    }
  }

  const faq: CourseFaqItemProps[] = []
  if (Array.isArray(doc.faq)) {
    for (let index = 0; index < doc.faq.length; index += 1) {
      const entry = doc.faq[index]
      if (!entry || typeof entry !== 'object') {
        continue
      }
      const row = entry as Record<string, unknown>
      const question = cleanString(row.question)
      const answer = cleanString(row.answer)
      if (question && answer) {
        faq.push({
          id: cleanString(row.id) ?? `faq-${index}`,
          question,
          answer,
        })
      }
    }
  }

  const stories = mapStoriesSection({
    courseId: extractRelationId(doc),
    slot: params.storiesSlot ?? null,
    items: params.storiesItems ?? [],
  })

  const testimonials = mapTestimonialsSection({
    slot: params.testimonialsSlot ?? null,
    items: params.testimonialsItems ?? [],
  })

  const availableLocations: CourseLocationOptionProps[] = []
  if (Array.isArray(doc.availableLocations)) {
    for (const rawLoc of doc.availableLocations) {
      if (!rawLoc || typeof rawLoc !== 'object') {
        continue
      }
      const loc = rawLoc as Record<string, unknown>
      if (loc.active === false) {
        continue
      }
      const id = extractRelationId(loc)
      const name = cleanString(loc.name)
      const city = cleanString(loc.city)
      if (id !== undefined && (name || city)) {
        availableLocations.push({
          id: String(id),
          name: name ?? city ?? 'Cơ sở',
          city,
          label: city ?? name ?? 'Cơ sở',
        })
      }
    }
  }

  const courseThreshold =
    typeof doc.waitlistThreshold === 'number' &&
    Number.isInteger(doc.waitlistThreshold) &&
    doc.waitlistThreshold >= 1
      ? doc.waitlistThreshold
      : null
  const defaultThreshold =
    typeof params.waitlistThresholdDefault === 'number' &&
    Number.isInteger(params.waitlistThresholdDefault) &&
    params.waitlistThresholdDefault >= 1
      ? params.waitlistThresholdDefault
      : DEFAULT_WAITLIST_THRESHOLD
  const waitlistThreshold = courseThreshold ?? defaultThreshold

  const resolvedConsentText = cleanString(params.consentText) ?? DEFAULT_CONSENT_TEXT
  const resolvedPrivacyHref = cleanString(params.privacyPolicyHref) ?? DEFAULT_PRIVACY_POLICY_HREF

  return {
    id: String(doc.id ?? doc.slug ?? ''),
    title: cleanString(doc.title) || 'Khóa học',
    slug: cleanString(doc.slug) || '',
    isDraft: doc._status !== 'published',
    summary: cleanString(doc.summary),
    heroImage: extractMediaAsset(doc.heroImage, 'hero'),
    learningModeLabel,
    levelLabel,
    durationLabel,
    terms,
    priceLabel,
    acceptsWaitlist: doc.acceptsWaitlist !== false,
    hasDisplayedClasses: listedClasses.length > 0,
    hasAcceptingClasses: openClassCount > 0,
    openClassCount,
    nowIso: toDate(params.now).toISOString(),
    waitlistThreshold,
    availableLocations,
    consentText: resolvedConsentText,
    privacyPolicyHref: resolvedPrivacyHref,
    intro: hasLexicalContent(doc.intro) ? doc.intro : null,
    outcomes: hasLexicalContent(doc.outcomes) ? doc.outcomes : null,
    audienceNote: hasLexicalContent(doc.audienceNote) ? doc.audienceNote : null,
    prerequisites: hasLexicalContent(doc.prerequisites) ? doc.prerequisites : null,
    curriculum: hasLexicalContent(doc.curriculum) ? doc.curriculum : null,
    certificateInfo: extractCourseCertificateInfo(doc),
    instructors,
    faq,
    classes: listedClasses,
    pastClasses,
    waitlistGroups: [...(params.waitlistGroups ?? [])],
    stories,
    testimonials,
    relatedProjects: [...(params.relatedProjects ?? [])],
    contact: params.contact,
  }
}

export function buildCourseSeoMetadata(params: {
  course: Record<string, unknown>
  siteUrl?: string
}): CourseSeoMetadataResult {
  const doc = params.course
  const meta =
    doc.meta && typeof doc.meta === 'object' ? (doc.meta as Record<string, unknown>) : null
  const slug = cleanString(doc.slug) || ''
  const title = cleanString(meta?.title) || buildDefaultSeoTitle(cleanString(doc.title))
  const description =
    cleanString(meta?.description) || buildDefaultSeoDescription(cleanString(doc.summary))
  const canonical = buildContentCanonicalUrl('courses', slug, params.siteUrl)

  const ogMedia = extractMediaAsset(meta?.image, 'hero') ?? extractMediaAsset(doc.heroImage, 'hero')

  return {
    title,
    description,
    canonical,
    ogImageUrl: ogMedia?.url ?? null,
    ogImageAlt: ogMedia?.alt || cleanString(doc.title),
  }
}
