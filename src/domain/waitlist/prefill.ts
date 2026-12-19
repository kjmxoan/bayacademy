import { createHmac, timingSafeEqual } from 'node:crypto'

import { isValidPreferredMonth } from '@/domain/registration/validation'
import { parseVnDateTime } from '@/lib/time'

import { formatWaitlistMonthLabel, normalizeWaitlistMonth } from './grouping'

const POSITIVE_INT_ID_REGEX = /^[1-9][0-9]{0,9}$/

export const WAITLIST_ORIGIN_TOKEN_TTL_MS = 2 * 60 * 60 * 1000

export interface CreateClassWaitlistParams {
  courseId: number
  locationId: number | null
  preferredMonth: string | null
}

export interface ClassWaitlistPrefill {
  courseId: number
  locationId: number | null
  originMonth: string | null
  originMonthLabel: string
  /**
   * Day 1 of `originMonth` at 12:00:00 `Asia/Ho_Chi_Minh` (`YYYY-MM-01T05:00:00.000Z`),
   * or `null` when originating from a `"Bất kỳ tháng"` group.
   */
  suggestedStartDateIso: string | null
  defaultDraftStatus: 'draft'
}

export interface WaitlistOriginTokenPayload {
  userId: number
  courseId: number
  locationId: number | null
  month: string | null
  exp: number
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
 * Parses and sanitizes query params for `/admin/collections/classes/create?fromWaitlist=1&...`.
 * Invalid optional params (`location`, `month`) are silently ignored; missing `fromWaitlist`
 * or invalid `course` returns `null` without throwing.
 */
export function parseCreateClassFromWaitlistParams(
  searchParams?: Record<string, string | string[] | undefined>,
): CreateClassWaitlistParams | null {
  if (!searchParams) {
    return null
  }

  const flag = firstParam(searchParams.fromWaitlist)
  if (flag !== '1' && flag !== 'true') {
    return null
  }

  const courseId = parsePositiveIntId(searchParams.course)
  if (courseId === null) {
    return null
  }

  const rawLocation = firstParam(searchParams.location)
  const locationId = rawLocation && rawLocation !== 'none' ? parsePositiveIntId(rawLocation) : null

  const rawMonth = firstParam(searchParams.month)
  const preferredMonth =
    rawMonth && rawMonth !== 'any' && isValidPreferredMonth(rawMonth) ? rawMonth : null

  return {
    courseId,
    locationId,
    preferredMonth,
  }
}

/**
 * BR-WL-03 / AC-WL-04: Derives pure class creation prefill values from a waitlist group.
 * - Specific month (`YYYY-MM`): suggests day 1 of that month at 12:00 VN (`05:00 UTC`),
 *   so day-only date pickers render `01/MM/YYYY` consistently in both UTC and Asia/Ho_Chi_Minh.
 * - Flexible month (`null`/empty): leaves startDate blank (`null`).
 * - Always defaults to `'draft'` so Admin reviews capacity, price, and schedule before publishing.
 */
export function buildClassPrefillFromWaitlistGroup(input: {
  courseId: number
  locationId: number | null
  preferredMonth?: string | null
}): ClassWaitlistPrefill {
  const originMonth = normalizeWaitlistMonth(input.preferredMonth)
  const suggestedStartDateIso = originMonth
    ? parseVnDateTime(`${originMonth}-01`, '12:00:00').toISOString()
    : null

  return {
    courseId: input.courseId,
    locationId:
      typeof input.locationId === 'number' &&
      Number.isInteger(input.locationId) &&
      input.locationId > 0
        ? input.locationId
        : null,
    originMonth,
    originMonthLabel: formatWaitlistMonthLabel(originMonth),
    suggestedStartDateIso,
    defaultDraftStatus: 'draft',
  }
}

function computeHmacSignature(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret)
    .update(`bay:class:waitlist-origin:v1:${encodedPayload}`)
    .digest('base64url')
}

/**
 * Signs a short-lived server-issued token proving that an Admin opened the class create form
 * from a verified waitlist group. Prevents clients from forging `waitlistOrigin` via API.
 */
export function signWaitlistOriginToken(
  payload: WaitlistOriginTokenPayload,
  secret: string,
): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sig = computeHmacSignature(encodedPayload, secret)
  return `${encodedPayload}.${sig}`
}

/**
 * Verifies a server-issued `waitlistOriginToken` using constant-time HMAC comparison
 * and checks expiry, user binding, course binding, and location binding.
 */
export function verifyWaitlistOriginToken(
  token: string,
  options: {
    secret: string
    expectedUserId: number
    expectedCourseId: number
    expectedLocationId: number | null
    nowMs?: number
  },
): WaitlistOriginTokenPayload | null {
  if (typeof token !== 'string' || !options.secret) {
    return null
  }
  const parts = token.trim().split('.')
  if (parts.length !== 2) {
    return null
  }
  const [encodedPayload, providedSig] = parts
  if (!encodedPayload || !providedSig) {
    return null
  }

  const expectedSig = computeHmacSignature(encodedPayload, options.secret)
  const providedBuf = Buffer.from(providedSig, 'utf8')
  const expectedBuf = Buffer.from(expectedSig, 'utf8')
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))
  } catch {
    return null
  }

  if (!parsed || typeof parsed !== 'object') {
    return null
  }
  const obj = parsed as Record<string, unknown>

  const userId = obj.userId
  const courseId = obj.courseId
  const locationId = obj.locationId
  const month = obj.month
  const exp = obj.exp

  if (
    typeof userId !== 'number' ||
    !Number.isInteger(userId) ||
    userId <= 0 ||
    typeof courseId !== 'number' ||
    !Number.isInteger(courseId) ||
    courseId <= 0 ||
    typeof exp !== 'number' ||
    !Number.isFinite(exp)
  ) {
    return null
  }

  const normalizedLoc =
    locationId === null
      ? null
      : typeof locationId === 'number' && Number.isInteger(locationId) && locationId > 0
        ? locationId
        : undefined
  if (normalizedLoc === undefined) {
    return null
  }

  const normalizedMonth =
    month === null
      ? null
      : typeof month === 'string' && isValidPreferredMonth(month)
        ? month
        : undefined
  if (normalizedMonth === undefined) {
    return null
  }

  const nowMs = options.nowMs ?? Date.now()
  if (exp < nowMs) {
    return null
  }
  if (userId !== options.expectedUserId) {
    return null
  }
  if (courseId !== options.expectedCourseId) {
    return null
  }
  if (normalizedLoc !== null && options.expectedLocationId !== normalizedLoc) {
    return null
  }

  return {
    userId,
    courseId,
    locationId: normalizedLoc,
    month: normalizedMonth,
    exp,
  }
}
