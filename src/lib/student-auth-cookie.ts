import crypto from 'node:crypto'

import type { AuthStrategy, Payload } from 'payload'

import {
  GOOGLE_NOTICE_COOKIE_NAME,
  STUDENT_COOKIE_NAME,
  STUDENT_TOKEN_EXPIRATION_SECONDS,
  type StudentAuthProvider,
  type StudentPublicProfile,
} from '@/domain/student/shared'

const EXPECTED_JWT_AUTH_VERSION = 1

export interface AuthenticatedStudent {
  id: number
  collection: 'students'
  fullName: string
  email: string
  phone: string
  emailVerified: boolean
  active: boolean
  authProvider: StudentAuthProvider
  googleLinked: boolean
  consentAt: string | null
  _sid?: string
  _strategy?: string
}

interface VerifiedStudentJwtPayload {
  id: number | string
  collection: 'students'
  sid?: string
  exp: number
}

export function parseCookieHeader(rawCookie: string | null | undefined): Map<string, string> {
  const map = new Map<string, string>()
  if (!rawCookie) {
    return map
  }
  for (const part of rawCookie.split(';')) {
    const eqIndex = part.indexOf('=')
    if (eqIndex <= 0) {
      continue
    }
    const key = part.slice(0, eqIndex).trim()
    const rawVal = part.slice(eqIndex + 1).trim()
    if (!key) {
      continue
    }
    try {
      map.set(key, decodeURIComponent(rawVal))
    } catch {
      map.set(key, rawVal)
    }
  }
  return map
}

export function extractStudentTokenFromHeaders(headers: Headers): string | null {
  const cookies = parseCookieHeader(headers.get('cookie'))
  const token = cookies.get(STUDENT_COOKIE_NAME)?.trim()
  return token && token.length > 0 ? token : null
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8')
    const parsed: unknown = JSON.parse(json)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

/**
 * Constant-time HS256 JWT verification compatible with Payload 3's `jwtSign` (`authVersion = 1`).
 * Strictly requires `collection === 'students'` so admin tokens can never be accepted here.
 */
export function verifyStudentJwtSignature(
  token: string,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): VerifiedStudentJwtPayload | null {
  if (!token || !secret) {
    return null
  }
  const parts = token.split('.')
  if (parts.length !== 3) {
    return null
  }
  const [headerPart, payloadPart, sigPart] = parts
  if (!headerPart || !payloadPart || !sigPart) {
    return null
  }

  const header = decodeBase64UrlJson(headerPart)
  if (!header || header.alg !== 'HS256' || header.authVersion !== EXPECTED_JWT_AUTH_VERSION) {
    return null
  }

  const expectedSig = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(`${headerPart}.${payloadPart}`)
    .digest()
  let actualSig: Buffer
  try {
    actualSig = Buffer.from(sigPart, 'base64url')
  } catch {
    return null
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    return null
  }

  const body = decodeBase64UrlJson(payloadPart)
  if (!body) {
    return null
  }

  const { id, collection, sid, exp } = body
  if (collection !== 'students') {
    return null
  }
  if (typeof id !== 'number' && typeof id !== 'string') {
    return null
  }
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp <= nowSec) {
    return null
  }
  if (sid !== undefined && typeof sid !== 'string') {
    return null
  }

  return {
    id,
    collection: 'students',
    ...(sid ? { sid } : {}),
    exp,
  }
}

export function buildStudentCookieHeader(
  token: string,
  maxAgeSeconds: number = STUDENT_TOKEN_EXPIRATION_SECONDS,
): string {
  const parts = [
    `${STUDENT_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ]
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildExpiredStudentCookieHeader(): string {
  const parts = [
    `${STUDENT_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]
  if (process.env.NODE_ENV === 'production') {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildGoogleNoticeCookieHeader(
  secure: boolean = process.env.NODE_ENV === 'production',
): string {
  const parts = [
    `${GOOGLE_NOTICE_COOKIE_NAME}=1`,
    'Path=/account/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=300',
  ]
  if (secure) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildExpiredGoogleNoticeCookieHeader(
  secure: boolean = process.env.NODE_ENV === 'production',
): string {
  const parts = [
    `${GOOGLE_NOTICE_COOKIE_NAME}=`,
    'Path=/account/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]
  if (secure) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function toStudentPublicProfile(doc: {
  id: number | string
  fullName?: string | null
  email?: string | null
  phone?: string | null
  emailVerified?: boolean | null
  authProvider?: string | null
  googleSub?: string | null
  googleLinked?: boolean | null
  consentAt?: string | null
}): StudentPublicProfile {
  const googleLinked =
    doc.googleLinked === true ||
    (typeof doc.googleSub === 'string' && doc.googleSub.trim().length > 0)

  return {
    id: Number(doc.id),
    fullName: typeof doc.fullName === 'string' ? doc.fullName : '',
    email: typeof doc.email === 'string' ? doc.email : '',
    phone: typeof doc.phone === 'string' ? doc.phone : '',
    emailVerified: doc.emailVerified === true,
    authProvider: doc.authProvider === 'google' ? 'google' : 'password',
    googleLinked,
    consentAt: typeof doc.consentAt === 'string' ? doc.consentAt : null,
  }
}

export async function verifyStudentToken(
  payload: Payload,
  token: string,
): Promise<AuthenticatedStudent | null> {
  const decoded = verifyStudentJwtSignature(token, payload.secret)
  if (!decoded) {
    return null
  }

  const studentDoc = await payload
    .findByID({
      collection: 'students',
      id: decoded.id,
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!studentDoc || typeof studentDoc !== 'object') {
    return null
  }

  const record = studentDoc as unknown as Record<string, unknown>
  if (record.active === false) {
    return null
  }

  const studentsCollection = payload.collections['students' as keyof typeof payload.collections]
  const useSessions = studentsCollection?.config?.auth?.useSessions !== false
  if (useSessions) {
    const sessions = Array.isArray(record.sessions)
      ? (record.sessions as Array<{ id?: unknown }>)
      : []
    if (!decoded.sid || !sessions.some((session) => session?.id === decoded.sid)) {
      return null
    }
  }

  return {
    id: Number(record.id),
    collection: 'students',
    fullName: typeof record.fullName === 'string' ? record.fullName : '',
    email: typeof record.email === 'string' ? record.email : '',
    phone: typeof record.phone === 'string' ? record.phone : '',
    emailVerified: record.emailVerified === true,
    active: record.active !== false,
    authProvider: record.authProvider === 'google' ? 'google' : 'password',
    googleLinked: typeof record.googleSub === 'string' && record.googleSub.trim().length > 0,
    consentAt: typeof record.consentAt === 'string' ? record.consentAt : null,
    ...(decoded.sid ? { _sid: decoded.sid } : {}),
    _strategy: 'student-cookie-jwt',
  }
}

export async function getAuthenticatedStudentFromHeaders(
  payload: Payload,
  headers: Headers,
): Promise<AuthenticatedStudent | null> {
  const token = extractStudentTokenFromHeaders(headers)
  if (!token) {
    return null
  }
  return verifyStudentToken(payload, token)
}

/**
 * Custom Payload AuthStrategy for `students` using the dedicated `bay-student-token` cookie.
 * Yields immediately when an admin/API `Authorization` header or Payload's `payload-token`
 * cookie is present so `/admin` and staff API sessions are NEVER shadowed by a student cookie.
 */
export const studentCookieJwtStrategy: AuthStrategy = {
  name: 'student-cookie-jwt',
  authenticate: async ({ headers, payload }) => {
    const authHeader = headers.get('authorization')
    if (authHeader && authHeader.trim().length > 0) {
      return { user: null }
    }

    const cookies = parseCookieHeader(headers.get('cookie'))
    const adminCookieName = `${payload.config.cookiePrefix}-token`
    if (cookies.has(adminCookieName)) {
      return { user: null }
    }

    const studentToken = cookies.get(STUDENT_COOKIE_NAME)?.trim()
    if (!studentToken) {
      return { user: null }
    }

    const student = await verifyStudentToken(payload, studentToken)
    if (!student) {
      return { user: null }
    }

    return {
      user: student as never,
    }
  },
}
