import { REGISTRATION_STATUSES, type RegistrationStatus } from '@/domain/registration/constants'
import { isValidPreferredMonth } from '@/domain/registration/validation'
import { isValidSlug } from '@/lib/slug'

export const MAX_LIST_PAGE = 100
export const CLASS_LIST_PAGE_SIZE = 25
export const MAX_CLASS_SEARCH_LENGTH = 100

export const CLASS_LIST_PHASES = ['all', 'upcoming', 'ongoing', 'finished', 'cancelled'] as const
export type ClassListPhase = (typeof CLASS_LIST_PHASES)[number]

const CLASS_LIST_PHASE_SET = new Set<string>(CLASS_LIST_PHASES)

export interface ClassListUrlFilters {
  phase: ClassListPhase
  uncompleted?: boolean
  courseId?: number
  locationId?: number
  q?: string
  page: number
  view: 'progress' | 'full'
}

const DIGITS_ONLY_REGEX = /^[0-9]+$/
const POSITIVE_INT_ID_REGEX = /^[1-9][0-9]{0,9}$/
const REGISTRATION_STATUS_SET = new Set<string>(REGISTRATION_STATUSES)

export interface RegistrationListUrlFilters {
  status?: RegistrationStatus
  courseId?: number
  classId?: number
  preferredLocationId?: number | 'none'
  preferredMonth?: string | 'any' | 'past'
  includeAnyMonth?: boolean
  page?: number
}

function firstParam(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function parsePositiveIntId(raw: string | string[] | undefined): number | null {
  const val = firstParam(raw)
  if (!val || !POSITIVE_INT_ID_REGEX.test(val)) {
    return null
  }
  const parsed = Number.parseInt(val, 10)
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null
}

/**
 * Whitelist-only sanitizer for Admin Registration List URL searchParams (E5-08 / E6-02).
 * - Accepts ONLY non-PII structural filter keys: `status`, `course`, `class`, `location` (`<id>` | `"none"`),
 *   `month` (`YYYY-MM` | `"any"`), `includeAnyMonth` (`"1"` | `"true"`, only with a specific month), and `page`.
 * - Strictly discards `search`, `phone`, `email`, `fullName`, `utm_*`, and any unknown parameter
 *   so customer PII is never read from or persisted in URLs.
 */
export function parseRegistrationListSearchParams(
  searchParams?: Record<string, string | string[] | undefined>,
): RegistrationListUrlFilters {
  if (!searchParams) {
    return {}
  }

  const out: RegistrationListUrlFilters = {}

  const rawStatus = firstParam(searchParams.status)
  if (rawStatus && REGISTRATION_STATUS_SET.has(rawStatus)) {
    out.status = rawStatus as RegistrationStatus
  }

  const courseId = parsePositiveIntId(searchParams.course)
  if (courseId !== null) {
    out.courseId = courseId
  }

  const classId = parsePositiveIntId(searchParams.class)
  if (classId !== null) {
    out.classId = classId
  }

  const rawLocation = firstParam(searchParams.location)
  if (rawLocation === 'none') {
    out.preferredLocationId = 'none'
  } else {
    const locationId = parsePositiveIntId(searchParams.location)
    if (locationId !== null) {
      out.preferredLocationId = locationId
    }
  }

  const rawMonth = firstParam(searchParams.month)
  if (rawMonth === 'any' || rawMonth === 'past') {
    out.preferredMonth = rawMonth
  } else if (rawMonth && isValidPreferredMonth(rawMonth)) {
    out.preferredMonth = rawMonth
    const rawIncludeAny = firstParam(searchParams.includeAnyMonth)
    if (rawIncludeAny === '1' || rawIncludeAny === 'true') {
      out.includeAnyMonth = true
    }
  }

  const validPage = parseValidPageParam(searchParams.page)
  if (validPage !== null && validPage > 1) {
    out.page = validPage
  }

  return out
}

/**
 * Builds a clean, strictly non-PII admin link opening the E5-08 registration list
 * pre-filtered to a specific waitlist group (`status=WAITING`, course, location, month).
 */
export function buildWaitlistRegistrationsHref(params: {
  courseId: number
  locationId: number | null
  preferredMonth: string | null
}): string {
  const query = new URLSearchParams()
  query.set('status', 'WAITING')
  query.set('course', String(params.courseId))
  query.set('location', params.locationId !== null ? String(params.locationId) : 'none')
  if (params.preferredMonth) {
    query.set('month', params.preferredMonth)
    query.set('includeAnyMonth', '1')
  } else {
    query.set('month', 'any')
  }
  return `/admin/collections/registrations?${query.toString()}`
}

/**
 * Builds an Admin-only link to Payload's class create screen prefilled from a ready waitlist group.
 * Strictly non-PII (contains only numeric IDs and YYYY-MM / "any").
 */
export function buildCreateClassFromWaitlistHref(params: {
  courseId: number
  locationId: number | null
  preferredMonth: string | null
}): string {
  const query = new URLSearchParams()
  query.set('fromWaitlist', '1')
  query.set('course', String(params.courseId))
  if (params.locationId !== null) {
    query.set('location', String(params.locationId))
  }
  query.set('month', params.preferredMonth ?? 'any')
  return `/admin/collections/classes/create?${query.toString()}`
}

/**
 * Builds the non-PII link opening WAITING registrations whose preferredMonth has passed (VN time).
 */
export function buildPastMonthWaitlistHref(): string {
  return '/admin/collections/registrations?status=WAITING&month=past'
}

/**
 * Whitelist-only sanitizer for Admin Classes List URL searchParams (UX-02).
 * - Accepts ONLY `phase`, `course`, `location`, `q`, `page`, and `view` (`"full"`).
 * - Discards every unknown/invalid param safely and falls back to defaults.
 */
export function parseClassListSearchParams(
  searchParams?: Record<string, string | string[] | undefined>,
): ClassListUrlFilters {
  if (!searchParams) {
    return { phase: 'all', page: 1, view: 'progress' }
  }

  const rawPhase = firstParam(searchParams.phase)
  const rawUncompleted = firstParam(searchParams.uncompleted)
  const wantsUncompleted = rawUncompleted === '1' || rawUncompleted === 'true'
  const parsedPhase: ClassListPhase =
    rawPhase && CLASS_LIST_PHASE_SET.has(rawPhase)
      ? (rawPhase as ClassListPhase)
      : wantsUncompleted
        ? 'finished'
        : 'all'
  const uncompleted = wantsUncompleted && parsedPhase === 'finished'

  const courseId = parsePositiveIntId(searchParams.course)
  const locationId = parsePositiveIntId(searchParams.location)

  const rawQ = firstParam(searchParams.q)
  const normalizedQ = rawQ
    ? rawQ.replace(/\s+/g, ' ').trim().slice(0, MAX_CLASS_SEARCH_LENGTH)
    : null

  const validPage = parseValidPageParam(searchParams.page)
  const page = validPage ?? 1

  const rawView = firstParam(searchParams.view)
  const view: 'progress' | 'full' = rawView === 'full' ? 'full' : 'progress'

  const out: ClassListUrlFilters = { phase: parsedPhase, page, view }
  if (uncompleted) {
    out.uncompleted = true
  }
  if (courseId !== null) {
    out.courseId = courseId
  }
  if (locationId !== null) {
    out.locationId = locationId
  }
  if (normalizedQ && normalizedQ.length > 0) {
    out.q = normalizedQ
  }
  return out
}

/**
 * Builds a clean URL for `/admin/collections/classes`, omitting default filter values.
 */
export function buildClassListHref(filters: Partial<ClassListUrlFilters>): string {
  if (filters.view === 'full') {
    return '/admin/collections/classes?view=full'
  }

  const query = new URLSearchParams()
  if (filters.phase && filters.phase !== 'all') {
    query.set('phase', filters.phase)
  }
  if (filters.uncompleted === true && filters.phase === 'finished') {
    query.set('uncompleted', '1')
  }
  if (
    typeof filters.courseId === 'number' &&
    Number.isInteger(filters.courseId) &&
    filters.courseId > 0
  ) {
    query.set('course', String(filters.courseId))
  }
  if (
    typeof filters.locationId === 'number' &&
    Number.isInteger(filters.locationId) &&
    filters.locationId > 0
  ) {
    query.set('location', String(filters.locationId))
  }
  if (typeof filters.q === 'string' && filters.q.trim().length > 0) {
    query.set('q', filters.q.trim().slice(0, MAX_CLASS_SEARCH_LENGTH))
  }
  if (typeof filters.page === 'number' && Number.isInteger(filters.page) && filters.page > 1) {
    query.set('page', String(filters.page))
  }

  const qs = query.toString()
  return qs ? `/admin/collections/classes?${qs}` : '/admin/collections/classes'
}

/**
 * Strictly validates a pagination query param as an integer in [1, MAX_LIST_PAGE].
 * Takes at most the first value if an array is supplied; returns `null` for invalid inputs.
 */
export function parseValidPageParam(raw: string | string[] | undefined): number | null {
  const first = Array.isArray(raw) ? raw[0] : raw
  if (typeof first !== 'string') {
    return null
  }
  const trimmed = first.trim()
  if (!DIGITS_ONLY_REGEX.test(trimmed)) {
    return null
  }
  const parsed = Number.parseInt(trimmed, 10)
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > MAX_LIST_PAGE) {
    return null
  }
  return parsed
}

export interface SanitizeFilterQueryInput {
  searchParams: Record<string, string | string[] | undefined>
  allowedVocabularyKeys: Iterable<string>
  allowPage?: boolean
}

/**
 * Whitelist-only sanitizer for public list query parameters:
 * - Retains ONLY keys belonging to active CMS `allowedVocabularyKeys` (and `"page"` if `allowPage=true`).
 * - Discards all tracking/unknown params (`utm_*`, `fbclid`, `gclid`, arbitrary keys).
 * - Validates each taxonomy value with `isValidSlug`, taking at most 1 value per key.
 * - Bounds `"page"` to integer 1..100 and omits `page=1` so default page shares the empty cache key.
 */
export function sanitizeFilterQueryParams(
  params: SanitizeFilterQueryInput,
): Record<string, string> {
  const allowedSet = new Set<string>()
  for (const rawKey of params.allowedVocabularyKeys) {
    const cleaned = rawKey.trim()
    if (cleaned.length > 0) {
      allowedSet.add(cleaned)
    }
  }

  const sanitized: Record<string, string> = {}

  for (const [rawKey, rawVal] of Object.entries(params.searchParams)) {
    const key = rawKey.trim()
    if (!key) {
      continue
    }

    if (params.allowPage && key === 'page') {
      if (!('page' in sanitized)) {
        const validPage = parseValidPageParam(rawVal)
        if (validPage !== null && validPage > 1) {
          sanitized.page = String(validPage)
        }
      }
      continue
    }

    if (!allowedSet.has(key) || key in sanitized) {
      continue
    }

    const first = Array.isArray(rawVal) ? rawVal[0] : rawVal
    if (typeof first !== 'string') {
      continue
    }

    const trimmedVal = first.trim()
    if (!isValidSlug(trimmedVal)) {
      continue
    }

    sanitized[key] = trimmedVal
  }

  return sanitized
}

/**
 * Produces a deterministic, bounded cache key string from whitelisted query parameters.
 */
export function serializeFilterQuery(params: SanitizeFilterQueryInput): string {
  const sanitized = sanitizeFilterQueryParams(params)
  const entries = Object.entries(sanitized).sort(([a], [b]) => a.localeCompare(b))
  return JSON.stringify(entries)
}

export function deserializeFilterQuery(serialized: string): Record<string, string> {
  try {
    const parsed = JSON.parse(serialized) as unknown
    if (!Array.isArray(parsed)) {
      return {}
    }
    const out: Record<string, string> = {}
    for (const entry of parsed) {
      if (
        Array.isArray(entry) &&
        entry.length === 2 &&
        typeof entry[0] === 'string' &&
        typeof entry[1] === 'string'
      ) {
        out[entry[0]] = entry[1]
      }
    }
    return out
  } catch {
    return {}
  }
}
