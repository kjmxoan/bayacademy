import { isValidPreferredMonth } from '@/domain/registration/validation'
import { tryNormalizePhone } from '@/lib/phone'
import { type DateInput, toVnYearMonth } from '@/lib/time'

export const DEFAULT_WAITLIST_THRESHOLD = 5
export const DEFAULT_ALMOST_READY_LIMIT = 5
export const UNSPECIFIED_LOCATION_LABEL = 'Chưa chọn địa điểm'
export const ANY_MONTH_LABEL = 'Bất kỳ tháng'

export interface WaitlistRegistrationInput {
  id?: number | string
  status: string
  phone: string
  courseId: number
  courseTitle: string
  courseWaitlistThreshold?: number | null
  locationId: number | null
  locationName?: string | null
  preferredMonth?: string | null
}

export interface WaitlistGroup {
  groupKey: string
  courseId: number
  courseTitle: string
  locationId: number | null
  locationName: string
  preferredMonth: string | null
  monthLabel: string
  memberCount: number
  threshold: number
  progressPercent: number
  isReady: boolean
  isAlmostReady: boolean
}

export interface WaitlistGroupingOptions {
  defaultThreshold?: number | null
  almostReadyLimit?: number
  /**
   * When provided, any specific `preferredMonth` strictly before `toVnYearMonth(now)`
   * is excluded from active ready/almost-ready groups and counted in `pastMonthCount`.
   */
  now?: DateInput
}

export interface WaitlistGroupingResult {
  defaultThreshold: number
  allGroups: WaitlistGroup[]
  readyGroups: WaitlistGroup[]
  almostReadyGroups: WaitlistGroup[]
  pastMonthCount: number
}

function isPositiveInt(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
}

/**
 * BR-WL-02: Course-specific threshold overrides `SiteSettings.thresholds.waitlistThresholdDefault`,
 * falling back to 5 when neither is configured.
 */
export function resolveWaitlistThreshold(
  courseThreshold: number | null | undefined,
  defaultThreshold?: number | null,
): number {
  if (isPositiveInt(courseThreshold)) {
    return courseThreshold
  }
  if (isPositiveInt(defaultThreshold)) {
    return defaultThreshold
  }
  return DEFAULT_WAITLIST_THRESHOLD
}

/**
 * Normalizes `preferredMonth` into `YYYY-MM` or `null` (meaning "Bất kỳ tháng").
 */
export function normalizeWaitlistMonth(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }
  return isValidPreferredMonth(trimmed) ? trimmed : null
}

/**
 * Formats a normalized waitlist month (`YYYY-MM` or `null`) into Vietnamese display label:
 * `"Tháng 01/2027"` or `"Bất kỳ tháng"`.
 */
export function formatWaitlistMonthLabel(preferredMonth: string | null): string {
  if (!preferredMonth) {
    return ANY_MONTH_LABEL
  }
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(preferredMonth)
  if (match && match[1] && match[2]) {
    return `Tháng ${match[2]}/${match[1]}`
  }
  return preferredMonth
}

/**
 * E6-02 / E6-03 #6: Returns true iff a specific `YYYY-MM` month is strictly earlier than
 * the current calendar month in `Asia/Ho_Chi_Minh`. Flexible `"Bất kỳ tháng"` (`null`) is never past.
 */
export function isPastWaitlistMonth(preferredMonth: string | null, now: DateInput): boolean {
  const normalized = normalizeWaitlistMonth(preferredMonth)
  if (!normalized) {
    return false
  }
  return normalized < toVnYearMonth(now)
}

export function buildWaitlistGroupKey(
  courseId: number,
  locationId: number | null,
  preferredMonth: string | null,
): string {
  return `${courseId}:${locationId ?? 'none'}:${preferredMonth ?? 'any'}`
}

function normalizeMemberPhone(rawPhone: string): string | null {
  if (typeof rawPhone !== 'string') {
    return null
  }
  const trimmed = rawPhone.trim()
  if (trimmed.length === 0) {
    return null
  }
  return tryNormalizePhone(trimmed) ?? trimmed
}

function compareWaitlistGroups(a: WaitlistGroup, b: WaitlistGroup): number {
  // 1. Nearest specific month first (YYYY-MM ascending); "Bất kỳ tháng" (null) comes after specific months
  if (a.preferredMonth !== b.preferredMonth) {
    if (a.preferredMonth === null) {
      return 1
    }
    if (b.preferredMonth === null) {
      return -1
    }
    const monthCmp = a.preferredMonth.localeCompare(b.preferredMonth)
    if (monthCmp !== 0) {
      return monthCmp
    }
  }

  // 2. Member count descending
  if (b.memberCount !== a.memberCount) {
    return b.memberCount - a.memberCount
  }

  // 3. Deterministic tie-breakers
  const titleCmp = a.courseTitle.localeCompare(b.courseTitle, 'vi')
  if (titleCmp !== 0) {
    return titleCmp
  }
  const locCmp = a.locationName.localeCompare(b.locationName, 'vi')
  if (locCmp !== 0) {
    return locCmp
  }
  if (a.courseId !== b.courseId) {
    return a.courseId - b.courseId
  }
  return (a.locationId ?? -1) - (b.locationId ?? -1)
}

interface CourseLocationBucket {
  courseId: number
  courseTitle: string
  courseWaitlistThreshold: number | null
  locationId: number | null
  locationName: string
  anyMonthPhones: Set<string>
  specificMonths: Map<string, Set<string>>
}

/**
 * BR-WL-01 & BR-WL-02 pure waitlist grouping engine:
 * - Includes ONLY records with `status === 'WAITING'`.
 * - Groups by `(courseId, locationId, preferredMonth)` counting distinct normalized phone numbers.
 * - Missing `locationId` is grouped into `"Chưa chọn địa điểm"` for that course.
 * - Flexible-month tickets (`preferredMonth === null`) are unioned into EVERY specific month
 *   of the same `(courseId, locationId)` without double-counting identical phones.
 * - If a `(courseId, locationId)` has ONLY flexible-month tickets, emits 1 `"Bất kỳ tháng"` group.
 * - Ready groups: `memberCount >= threshold`.
 * - Almost-ready groups: `memberCount < threshold` and `memberCount >= 60% * threshold`
 *   (exact integer comparison `memberCount * 5 >= threshold * 3`), capped to `almostReadyLimit` (default 5).
 * - Never includes customer phones or PII in the returned structure.
 */
export function groupWaitlistRegistrations(
  records: readonly WaitlistRegistrationInput[],
  options: WaitlistGroupingOptions = {},
): WaitlistGroupingResult {
  const defaultThreshold = isPositiveInt(options.defaultThreshold)
    ? options.defaultThreshold
    : DEFAULT_WAITLIST_THRESHOLD
  const almostReadyLimit =
    typeof options.almostReadyLimit === 'number' &&
    Number.isInteger(options.almostReadyLimit) &&
    options.almostReadyLimit >= 0
      ? options.almostReadyLimit
      : DEFAULT_ALMOST_READY_LIMIT

  const currentVnMonth = options.now !== undefined ? toVnYearMonth(options.now) : null
  const buckets = new Map<string, CourseLocationBucket>()
  let pastMonthCount = 0

  for (const record of records) {
    if (record.status !== 'WAITING') {
      continue
    }
    if (!isPositiveInt(record.courseId)) {
      continue
    }

    const phone = normalizeMemberPhone(record.phone)
    if (!phone) {
      continue
    }

    const month = normalizeWaitlistMonth(record.preferredMonth)
    if (currentVnMonth !== null && month !== null && month < currentVnMonth) {
      pastMonthCount += 1
      continue
    }

    const locationId = isPositiveInt(record.locationId) ? record.locationId : null
    const bucketKey = `${record.courseId}:${locationId ?? 'none'}`

    let bucket = buckets.get(bucketKey)
    if (!bucket) {
      const courseTitle = record.courseTitle.trim() || `Khóa học #${record.courseId}`
      const locationName =
        locationId === null
          ? UNSPECIFIED_LOCATION_LABEL
          : record.locationName?.trim() || `Địa điểm #${locationId}`

      bucket = {
        courseId: record.courseId,
        courseTitle,
        courseWaitlistThreshold: isPositiveInt(record.courseWaitlistThreshold)
          ? record.courseWaitlistThreshold
          : null,
        locationId,
        locationName,
        anyMonthPhones: new Set<string>(),
        specificMonths: new Map<string, Set<string>>(),
      }
      buckets.set(bucketKey, bucket)
    } else if (
      bucket.courseWaitlistThreshold === null &&
      isPositiveInt(record.courseWaitlistThreshold)
    ) {
      bucket.courseWaitlistThreshold = record.courseWaitlistThreshold
    }

    if (month === null) {
      bucket.anyMonthPhones.add(phone)
    } else {
      let monthPhones = bucket.specificMonths.get(month)
      if (!monthPhones) {
        monthPhones = new Set<string>()
        bucket.specificMonths.set(month, monthPhones)
      }
      monthPhones.add(phone)
    }
  }

  const allGroups: WaitlistGroup[] = []

  const pushGroup = (
    bucket: CourseLocationBucket,
    preferredMonth: string | null,
    memberCount: number,
  ): void => {
    if (memberCount <= 0) {
      return
    }
    const threshold = resolveWaitlistThreshold(bucket.courseWaitlistThreshold, defaultThreshold)
    const isReady = memberCount >= threshold
    const isAlmostReady = !isReady && memberCount * 5 >= threshold * 3
    const progressPercent = Math.round((memberCount / threshold) * 100)

    allGroups.push({
      groupKey: buildWaitlistGroupKey(bucket.courseId, bucket.locationId, preferredMonth),
      courseId: bucket.courseId,
      courseTitle: bucket.courseTitle,
      locationId: bucket.locationId,
      locationName: bucket.locationName,
      preferredMonth,
      monthLabel: formatWaitlistMonthLabel(preferredMonth),
      memberCount,
      threshold,
      progressPercent,
      isReady,
      isAlmostReady,
    })
  }

  for (const bucket of buckets.values()) {
    if (bucket.specificMonths.size > 0) {
      for (const [month, monthPhones] of bucket.specificMonths.entries()) {
        const mergedPhones = new Set<string>(monthPhones)
        for (const anyPhone of bucket.anyMonthPhones) {
          mergedPhones.add(anyPhone)
        }
        pushGroup(bucket, month, mergedPhones.size)
      }
    } else if (bucket.anyMonthPhones.size > 0) {
      pushGroup(bucket, null, bucket.anyMonthPhones.size)
    }
  }

  allGroups.sort(compareWaitlistGroups)

  const readyGroups = allGroups.filter((group) => group.isReady)
  const almostReadyGroups = allGroups
    .filter((group) => group.isAlmostReady)
    .slice(0, almostReadyLimit)

  return {
    defaultThreshold,
    allGroups,
    readyGroups,
    almostReadyGroups,
    pastMonthCount,
  }
}
