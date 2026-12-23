import { NextResponse } from 'next/server'
import type { Payload } from 'payload'

import {
  IP_RATE_LIMIT_MAX,
  IP_RATE_LIMIT_WINDOW_MS,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import {
  GENERIC_LOGIN_ERROR_MESSAGE,
  GOOGLE_NO_PASSWORD_MESSAGE,
  type StudentCourseRegistrationItem,
  type StudentPublicProfile,
} from '@/domain/student/shared'
import {
  type StudentLoginInput,
  studentLoginSchema,
  type StudentPasswordChangeInput,
  studentPasswordChangeSchema,
  type StudentProfileUpdateInput,
  studentProfileUpdateSchema,
  type StudentRegisterInput,
  studentRegisterSchema,
} from '@/domain/student/validation'
import {
  type AuthenticatedStudent,
  buildExpiredStudentCookieHeader,
  buildStudentCookieHeader,
  getAuthenticatedStudentFromHeaders,
  toStudentPublicProfile,
} from '@/lib/student-auth-cookie'
import { isGoogleLoginAvailable } from '@/lib/student-google-oauth-config'
import { formatVnDate, toUtcIso } from '@/lib/time'

export const DEFAULT_STUDENT_CONSENT_TEXT =
  'Tôi đồng ý cho BAY Academy thu thập và xử lý thông tin cá nhân để tư vấn khóa học theo Chính sách bảo mật.'

const RATE_LIMIT_MESSAGE = 'Bạn thao tác quá nhanh. Vui lòng thử lại sau vài phút.'

const defaultRegisterRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: IP_RATE_LIMIT_MAX,
  windowMs: IP_RATE_LIMIT_WINDOW_MS,
})

const defaultLoginRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: IP_RATE_LIMIT_MAX,
  windowMs: IP_RATE_LIMIT_WINDOW_MS,
})

export function getStudentLoginRateLimiter(): SlidingWindowRateLimiter {
  return defaultLoginRateLimiter
}

export function resetStudentAuthRateLimiters(): void {
  defaultRegisterRateLimiter.reset()
  defaultLoginRateLimiter.reset()
}

export const STUDENT_AUTH_NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Robots-Tag': 'noindex, nofollow',
} as const

export interface StudentAccountFeatureSettings {
  accountsEnabled: boolean
  googleLoginAvailable: boolean
  consentText: string
}

export async function loadStudentAccountSettings(
  payload: Payload,
): Promise<StudentAccountFeatureSettings> {
  const settings = await payload
    .findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  const accountsEnabled = settings?.features?.accounts === true
  const googleLoginAvailable = isGoogleLoginAvailable(settings)
  const rawConsent = settings?.legal?.consentText
  const consentText =
    typeof rawConsent === 'string' && rawConsent.trim().length > 0
      ? rawConsent.trim()
      : DEFAULT_STUDENT_CONSENT_TEXT

  return {
    accountsEnabled,
    googleLoginAvailable,
    consentText,
  }
}

function collectFieldErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of issues) {
    const key = issue.path[0]
    if (typeof key === 'string' && !out[key]) {
      out[key] = issue.message
    }
  }
  return out
}

export type StudentAuthCoreResult =
  | {
      ok: true
      statusCode: number
      student: StudentPublicProfile
      token: string
      message?: string
    }
  | {
      ok: false
      statusCode: number
      error: string
      fieldErrors?: Record<string, string>
    }

export async function registerStudentCore(params: {
  payload: Payload
  input: StudentRegisterInput
  clientIp: string
  now?: Date
  ipRateLimiter?: SlidingWindowRateLimiter
}): Promise<StudentAuthCoreResult> {
  const { payload, input, clientIp } = params
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const limiter = params.ipRateLimiter ?? defaultRegisterRateLimiter

  const { accountsEnabled } = await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    return { ok: false, statusCode: 404, error: 'Không tìm thấy trang.' }
  }

  if (!limiter.check(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: RATE_LIMIT_MESSAGE }
  }

  const parsedResult = studentRegisterSchema.safeParse(input)
  if (!parsedResult.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin đã nhập.',
      fieldErrors: collectFieldErrors(parsedResult.error.issues),
    }
  }

  if (!limiter.consume(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: RATE_LIMIT_MESSAGE }
  }

  const parsed = parsedResult.data

  const existing = await payload.find({
    collection: 'students',
    where: { email: { equals: parsed.email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (existing.docs.length > 0) {
    const duplicateMessage = 'Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.'
    return {
      ok: false,
      statusCode: 409,
      error: duplicateMessage,
      fieldErrors: { email: duplicateMessage },
    }
  }

  const consentAt = toUtcIso(now)

  await payload.create({
    collection: 'students',
    data: {
      fullName: parsed.fullName,
      email: parsed.email,
      phone: parsed.phone,
      password: parsed.password,
      emailVerified: false,
      active: true,
      authProvider: 'password',
      consentAt,
    },
    overrideAccess: true,
  })

  const loginRes = await payload.login({
    collection: 'students',
    data: {
      email: parsed.email,
      password: parsed.password,
    },
  })

  if (!loginRes.token || !loginRes.user) {
    return {
      ok: false,
      statusCode: 500,
      error: 'Không thể khởi tạo phiên đăng nhập. Vui lòng thử đăng nhập lại.',
    }
  }

  return {
    ok: true,
    statusCode: 201,
    student: toStudentPublicProfile(
      loginRes.user as unknown as Record<string, unknown> & { id: number },
    ),
    token: loginRes.token,
  }
}

export async function loginStudentCore(params: {
  payload: Payload
  input: StudentLoginInput
  clientIp: string
  now?: Date
  ipRateLimiter?: SlidingWindowRateLimiter
}): Promise<StudentAuthCoreResult> {
  const { payload, input, clientIp } = params
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const limiter = params.ipRateLimiter ?? defaultLoginRateLimiter

  const { accountsEnabled } = await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    return { ok: false, statusCode: 404, error: 'Không tìm thấy trang.' }
  }

  if (!limiter.check(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: RATE_LIMIT_MESSAGE }
  }

  const parsedResult = studentLoginSchema.safeParse(input)
  if (!parsedResult.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsedResult.error.issues[0]?.message ?? 'Vui lòng nhập đầy đủ email và mật khẩu.',
      fieldErrors: collectFieldErrors(parsedResult.error.issues),
    }
  }

  if (!limiter.consume(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: RATE_LIMIT_MESSAGE }
  }

  const parsed = parsedResult.data

  try {
    const loginRes = await payload.login({
      collection: 'students',
      data: {
        email: parsed.email,
        password: parsed.password,
      },
    })

    const userRecord = loginRes.user as unknown as Record<string, unknown> | undefined
    if (!loginRes.token || !userRecord || userRecord.active === false) {
      return { ok: false, statusCode: 401, error: GENERIC_LOGIN_ERROR_MESSAGE }
    }

    return {
      ok: true,
      statusCode: 200,
      student: toStudentPublicProfile(userRecord as Record<string, unknown> & { id: number }),
      token: loginRes.token,
    }
  } catch {
    // Always return the same generic error without revealing whether the email exists or is locked/inactive
    return { ok: false, statusCode: 401, error: GENERIC_LOGIN_ERROR_MESSAGE }
  }
}

export async function revokeStudentSessionFromHeaders(
  payload: Payload,
  headers: Headers,
): Promise<void> {
  const student = await getAuthenticatedStudentFromHeaders(payload, headers).catch(() => null)
  if (!student || !student._sid) {
    return
  }
  const doc = await payload
    .findByID({
      collection: 'students',
      id: student.id,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)
  if (!doc || typeof doc !== 'object') {
    return
  }
  const existingSessions = Array.isArray(doc.sessions) ? doc.sessions : []
  const nextSessions = existingSessions.filter((s) => s?.id !== student._sid)
  if (nextSessions.length !== existingSessions.length) {
    await payload
      .update({
        collection: 'students',
        id: student.id,
        data: { sessions: nextSessions },
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => {})
  }
}

export async function updateStudentProfileCore(params: {
  payload: Payload
  student: AuthenticatedStudent
  input: StudentProfileUpdateInput
}): Promise<
  | { ok: true; statusCode: 200; student: StudentPublicProfile; message: string }
  | { ok: false; statusCode: number; error: string; fieldErrors?: Record<string, string> }
> {
  const { payload, student, input } = params
  const { accountsEnabled } = await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    return { ok: false, statusCode: 404, error: 'Không tìm thấy trang.' }
  }

  const parsedResult = studentProfileUpdateSchema.safeParse(input)
  if (!parsedResult.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin hồ sơ.',
      fieldErrors: collectFieldErrors(parsedResult.error.issues),
    }
  }

  const updated = await payload.update({
    collection: 'students',
    id: student.id,
    data: {
      fullName: parsedResult.data.fullName,
      phone: parsedResult.data.phone,
    },
    depth: 0,
    user: student as never,
    overrideAccess: false,
  })

  return {
    ok: true,
    statusCode: 200,
    student: toStudentPublicProfile({
      ...(updated as unknown as Record<string, unknown> & { id: number }),
      googleLinked: student.googleLinked,
    }),
    message: 'Đã cập nhật thông tin hồ sơ.',
  }
}

export async function changeStudentPasswordCore(params: {
  payload: Payload
  student: AuthenticatedStudent
  input: StudentPasswordChangeInput
}): Promise<
  | { ok: true; statusCode: 200; token: string | null; message: string }
  | { ok: false; statusCode: number; error: string; fieldErrors?: Record<string, string> }
> {
  const { payload, student, input } = params
  const { accountsEnabled } = await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    return { ok: false, statusCode: 404, error: 'Không tìm thấy trang.' }
  }

  if (student.authProvider === 'google') {
    return {
      ok: false,
      statusCode: 400,
      error: GOOGLE_NO_PASSWORD_MESSAGE,
    }
  }

  const parsedResult = studentPasswordChangeSchema.safeParse(input)
  if (!parsedResult.success) {
    return {
      ok: false,
      statusCode: 400,
      error: parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại mật khẩu đã nhập.',
      fieldErrors: collectFieldErrors(parsedResult.error.issues),
    }
  }

  const parsed = parsedResult.data

  // Verify old password before allowing change
  try {
    const verifyRes = await payload.login({
      collection: 'students',
      data: {
        email: student.email,
        password: parsed.currentPassword,
      },
    })
    if (!verifyRes.token) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Mật khẩu hiện tại không đúng.',
        fieldErrors: { currentPassword: 'Mật khẩu hiện tại không đúng.' },
      }
    }
  } catch {
    return {
      ok: false,
      statusCode: 400,
      error: 'Mật khẩu hiện tại không đúng.',
      fieldErrors: { currentPassword: 'Mật khẩu hiện tại không đúng.' },
    }
  }

  await payload.update({
    collection: 'students',
    id: student.id,
    data: {
      password: parsed.newPassword,
    },
    depth: 0,
    user: student as never,
    overrideAccess: false,
  })

  const refreshed = await payload
    .login({
      collection: 'students',
      data: {
        email: student.email,
        password: parsed.newPassword,
      },
    })
    .catch(() => null)

  return {
    ok: true,
    statusCode: 200,
    token: refreshed?.token ?? null,
    message: 'Đổi mật khẩu thành công.',
  }
}

const REGISTRATION_TYPE_LABELS: Record<string, string> = {
  class: 'Đăng ký lớp cụ thể',
  waitlist: 'Chờ đợt sau',
  early_bird: 'Đăng ký sớm',
}

/**
 * Loads ONLY registrations explicitly linked to `student === authenticatedStudent.id`
 * using `overrideAccess: false` scoped to the student so server-side access control is always enforced.
 */
export async function loadStudentRegistrations(
  payload: Payload,
  student: AuthenticatedStudent,
): Promise<StudentCourseRegistrationItem[]> {
  const res = await payload.find({
    collection: 'registrations',
    where: {
      student: {
        equals: student.id,
      },
    },
    sort: '-createdAt',
    limit: 100,
    depth: 2,
    user: student as never,
    overrideAccess: false,
  })

  const items: StudentCourseRegistrationItem[] = []
  for (const doc of res.docs) {
    const courseObj =
      doc.course && typeof doc.course === 'object'
        ? (doc.course as unknown as Record<string, unknown>)
        : null
    const classObj =
      doc.class && typeof doc.class === 'object'
        ? (doc.class as unknown as Record<string, unknown>)
        : null
    const classLocationObj =
      classObj?.location && typeof classObj.location === 'object'
        ? (classObj.location as Record<string, unknown>)
        : null
    const prefLocationObj =
      doc.preferredLocation && typeof doc.preferredLocation === 'object'
        ? (doc.preferredLocation as unknown as Record<string, unknown>)
        : null

    const courseTitle =
      typeof courseObj?.title === 'string' && courseObj.title.trim().length > 0
        ? courseObj.title.trim()
        : 'Khóa học tại BAY Academy'
    const courseSlug =
      typeof courseObj?.slug === 'string' && courseObj.slug.trim().length > 0
        ? courseObj.slug.trim()
        : null

    const className =
      typeof classObj?.name === 'string' && classObj.name.trim().length > 0
        ? classObj.name.trim()
        : null

    let startDateLabel: string | null = null
    if (typeof classObj?.startDate === 'string' && classObj.startDate) {
      try {
        startDateLabel = formatVnDate(classObj.startDate)
      } catch {
        startDateLabel = null
      }
    }

    const locationSource = classLocationObj ?? prefLocationObj
    const locationName =
      typeof locationSource?.name === 'string' && locationSource.name.trim().length > 0
        ? locationSource.name.trim()
        : null
    const locationCity =
      typeof locationSource?.city === 'string' && locationSource.city.trim().length > 0
        ? locationSource.city.trim()
        : null
    const locationLabel =
      locationName && locationCity && !locationName.includes(locationCity)
        ? `${locationName} (${locationCity})`
        : (locationName ?? locationCity)

    const statusKey = doc.status as RegistrationStatus
    const statusLabel = REGISTRATION_STATUS_LABELS[statusKey] ?? String(doc.status)
    const typeLabel = REGISTRATION_TYPE_LABELS[doc.type] ?? String(doc.type)

    let createdAtLabel: string | null = null
    if (typeof doc.createdAt === 'string' && doc.createdAt) {
      try {
        createdAtLabel = formatVnDate(doc.createdAt)
      } catch {
        createdAtLabel = null
      }
    }

    items.push({
      id: doc.id,
      code: doc.code,
      courseTitle,
      courseHref: courseSlug ? `/courses/${courseSlug}/` : null,
      className,
      startDateLabel,
      locationLabel,
      status: doc.status,
      statusLabel,
      typeLabel,
      createdAtLabel,
    })
  }

  return items
}

export function createStudentAuthJsonResponse(
  body: Record<string, unknown>,
  status: number,
  options?: { setToken?: string | null; clearCookie?: boolean },
): NextResponse {
  const headers = new Headers(STUDENT_AUTH_NO_STORE_HEADERS)
  if (options?.setToken) {
    headers.append('Set-Cookie', buildStudentCookieHeader(options.setToken))
  } else if (options?.clearCookie) {
    headers.append('Set-Cookie', buildExpiredStudentCookieHeader())
  }
  return NextResponse.json(body, { status, headers })
}
