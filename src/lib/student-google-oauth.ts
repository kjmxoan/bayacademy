import 'server-only'

import crypto from 'node:crypto'

import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey, SignJWT } from 'jose'
import type { Payload } from 'payload'

import type { SlidingWindowRateLimiter } from '@/domain/registration'
import {
  normalizeStudentEmail,
  sanitizeStudentRedirectPath,
  STUDENT_TOKEN_EXPIRATION_SECONDS,
  type StudentPublicProfile,
} from '@/domain/student/shared'
import { getPublicSiteUrl } from '@/lib/seo'
import { getStudentLoginRateLimiter } from '@/lib/student-auth'
import { parseCookieHeader, toStudentPublicProfile } from '@/lib/student-auth-cookie'
import { isGoogleLoginAvailable } from '@/lib/student-google-oauth-config'
import { toUtcIso } from '@/lib/time'

export const GOOGLE_OAUTH_COOKIE_NAME = 'bay-student-google-oauth'
export const GOOGLE_OAUTH_COOKIE_PATH = '/api/student-auth/google'
export const GOOGLE_OAUTH_COOKIE_TTL_SECONDS = 10 * 60

export const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token'
export const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs'

export const GOOGLE_ALLOWED_ISSUERS = [
  'accounts.google.com',
  'https://accounts.google.com',
] as const

const GOOGLE_TOKEN_EXCHANGE_TIMEOUT_MS = 10_000

const remoteJwksCache = new Map<string, JWTVerifyGetKey>()

function getRemoteJwks(jwksUrl: string): JWTVerifyGetKey {
  let cached = remoteJwksCache.get(jwksUrl)
  if (!cached) {
    cached = createRemoteJWKSet(new URL(jwksUrl))
    remoteJwksCache.set(jwksUrl, cached)
  }
  return cached
}

function isLocalLoopbackHttpUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim()
  if (!trimmed) {
    return null
  }
  try {
    const parsed = new URL(trimmed)
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function isGoogleOAuthMockOverrideAllowed(env: Record<string, string | undefined>): boolean {
  return env.NODE_ENV === 'test' || env.E2E_GOOGLE_OAUTH_MOCK === '1'
}

/**
 * Resolves the Google token endpoint. Permits a strictly loopback HTTP override ONLY when
 * `NODE_ENV === 'test'` or `E2E_GOOGLE_OAUTH_MOCK === '1'` (set by E2E scripts);
 * in all other environments, ALWAYS returns the official Google token endpoint regardless of `SITE_ENV`.
 */
export function resolveGoogleTokenEndpoint(
  env: Record<string, string | undefined> = process.env,
): string {
  if (isGoogleOAuthMockOverrideAllowed(env)) {
    const override = isLocalLoopbackHttpUrl(env.GOOGLE_OAUTH_TOKEN_URL_OVERRIDE)
    if (override) {
      return override
    }
  }
  return GOOGLE_TOKEN_URL
}

/**
 * Resolves the Google JWKS endpoint. Permits a strictly loopback HTTP override ONLY when
 * `NODE_ENV === 'test'` or `E2E_GOOGLE_OAUTH_MOCK === '1'` (set by E2E scripts);
 * in all other environments, ALWAYS returns the official Google JWKS endpoint regardless of `SITE_ENV`.
 */
export function resolveGoogleJwksUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  if (isGoogleOAuthMockOverrideAllowed(env)) {
    const override = isLocalLoopbackHttpUrl(env.GOOGLE_OAUTH_JWKS_URL_OVERRIDE)
    if (override) {
      return override
    }
  }
  return GOOGLE_JWKS_URL
}

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) {
    return false
  }
  return crypto.timingSafeEqual(bufA, bufB)
}

export function computePkceChallengeS256(codeVerifier: string): string {
  return crypto.createHash('sha256').update(codeVerifier).digest('base64url')
}

export interface GoogleOAuthStartParams {
  state: string
  nonce: string
  codeVerifier: string
  codeChallenge: string
}

export function createGoogleOAuthParams(): GoogleOAuthStartParams {
  const state = crypto.randomBytes(32).toString('base64url')
  const nonce = crypto.randomBytes(32).toString('base64url')
  const codeVerifier = crypto.randomBytes(32).toString('base64url')
  const codeChallenge = computePkceChallengeS256(codeVerifier)
  return { state, nonce, codeVerifier, codeChallenge }
}

export function buildGoogleCallbackUri(
  env: Record<string, string | undefined> = process.env,
): string {
  const siteUrl = getPublicSiteUrl(env.NEXT_PUBLIC_SITE_URL)
  return `${siteUrl}/api/student-auth/google/callback`
}

export function buildGoogleAuthorizeUrl(params: {
  clientId: string
  redirectUri: string
  state: string
  nonce: string
  codeChallenge: string
}): string {
  const url = new URL(GOOGLE_AUTHORIZE_URL)
  url.searchParams.set('client_id', params.clientId)
  url.searchParams.set('redirect_uri', params.redirectUri)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', 'openid email profile')
  url.searchParams.set('state', params.state)
  url.searchParams.set('nonce', params.nonce)
  url.searchParams.set('code_challenge', params.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('prompt', 'select_account')
  return url.toString()
}

export interface GoogleOAuthStateCookiePayload {
  state: string
  nonce: string
  codeVerifier: string
  next: string
  exp: number
}

export function signGoogleOAuthStateCookie(
  payload: GoogleOAuthStateCookiePayload,
  secret: string,
): string {
  if (!secret) {
    throw new Error('Missing HMAC secret for Google OAuth state cookie.')
  }
  const bodyPart = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  const sigPart = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(bodyPart)
    .digest('base64url')
  return `${bodyPart}.${sigPart}`
}

export function verifyGoogleOAuthStateCookie(
  cookieValue: string | null | undefined,
  secret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): GoogleOAuthStateCookiePayload | null {
  if (!cookieValue || !secret) {
    return null
  }
  const parts = cookieValue.split('.')
  if (parts.length !== 2) {
    return null
  }
  const [bodyPart, sigPart] = parts
  if (!bodyPart || !sigPart) {
    return null
  }

  const expectedSig = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(bodyPart)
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

  let parsed: unknown
  try {
    parsed = JSON.parse(Buffer.from(bodyPart, 'base64url').toString('utf8'))
  } catch {
    return null
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return null
  }

  const record = parsed as Record<string, unknown>
  if (
    typeof record.state !== 'string' ||
    record.state.length === 0 ||
    typeof record.nonce !== 'string' ||
    record.nonce.length === 0 ||
    typeof record.codeVerifier !== 'string' ||
    record.codeVerifier.length === 0 ||
    typeof record.next !== 'string' ||
    typeof record.exp !== 'number' ||
    !Number.isFinite(record.exp) ||
    record.exp <= nowSec
  ) {
    return null
  }

  return {
    state: record.state,
    nonce: record.nonce,
    codeVerifier: record.codeVerifier,
    next: sanitizeStudentRedirectPath(record.next, '/account/'),
    exp: record.exp,
  }
}

export function buildGoogleOAuthStateCookieHeader(
  signedValue: string,
  secure: boolean = process.env.NODE_ENV === 'production',
): string {
  const parts = [
    `${GOOGLE_OAUTH_COOKIE_NAME}=${encodeURIComponent(signedValue)}`,
    `Path=${GOOGLE_OAUTH_COOKIE_PATH}`,
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${GOOGLE_OAUTH_COOKIE_TTL_SECONDS}`,
  ]
  if (secure) {
    parts.push('Secure')
  }
  return parts.join('; ')
}

export function buildExpiredGoogleOAuthStateCookieHeader(
  secure: boolean = process.env.NODE_ENV === 'production',
): string {
  const parts = [
    `${GOOGLE_OAUTH_COOKIE_NAME}=`,
    `Path=${GOOGLE_OAUTH_COOKIE_PATH}`,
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

export interface VerifiedGoogleClaims {
  sub: string
  email: string
  emailVerified: true
  name: string | null
}

/**
 * Verifies a Google OIDC `id_token` using `jose` + Google's JWKS.
 * Enforces: valid RS256 signature, issuer in `['accounts.google.com', 'https://accounts.google.com']`,
 * audience === clientId, non-expired token, exact nonce match, and strict `email_verified === true`.
 */
export async function verifyGoogleIdToken(params: {
  idToken: string
  clientId: string
  expectedNonce: string
  jwks?: JWTVerifyGetKey
  jwksUrl?: string
  currentDate?: Date
}): Promise<VerifiedGoogleClaims> {
  if (!params.idToken || !params.clientId || !params.expectedNonce) {
    throw new Error('Missing id_token verification parameters.')
  }

  const keyResolver = params.jwks ?? getRemoteJwks(params.jwksUrl ?? GOOGLE_JWKS_URL)

  const { payload } = await jwtVerify(params.idToken, keyResolver, {
    issuer: [...GOOGLE_ALLOWED_ISSUERS],
    audience: params.clientId,
    algorithms: ['RS256'],
    ...(params.currentDate ? { currentDate: params.currentDate } : {}),
  })

  if (
    typeof payload.nonce !== 'string' ||
    !timingSafeStringEqual(payload.nonce, params.expectedNonce)
  ) {
    throw new Error('Nonce mismatch.')
  }

  if (payload.email_verified !== true) {
    throw new Error('Email is not verified by Google.')
  }

  const sub = typeof payload.sub === 'string' ? payload.sub.trim() : ''
  const rawEmail = typeof payload.email === 'string' ? normalizeStudentEmail(payload.email) : ''
  if (!sub || !rawEmail || !rawEmail.includes('@')) {
    throw new Error('Missing required subject or email claim.')
  }

  const rawName = typeof payload.name === 'string' ? payload.name.replace(/\s+/g, ' ').trim() : ''
  return {
    sub,
    email: rawEmail,
    emailVerified: true,
    name: rawName.length > 0 ? rawName : null,
  }
}

/**
 * Exchanges the authorization code + PKCE verifier at Google's token endpoint and returns ONLY `id_token`.
 * Never stores, returns, or logs `access_token` or `refresh_token`.
 */
export async function exchangeGoogleAuthCode(params: {
  code: string
  codeVerifier: string
  redirectUri: string
  clientId: string
  clientSecret: string
  tokenUrl?: string
  fetchImpl?: typeof fetch
}): Promise<{ idToken: string }> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: params.codeVerifier,
  })

  const fetchFn = params.fetchImpl ?? fetch
  const res = await fetchFn(params.tokenUrl ?? GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
    cache: 'no-store',
    signal: AbortSignal.timeout(GOOGLE_TOKEN_EXCHANGE_TIMEOUT_MS),
  })

  if (!res.ok) {
    throw new Error(`Google token exchange failed with HTTP ${res.status}`)
  }

  const data = (await res.json().catch(() => null)) as { id_token?: unknown } | null
  if (!data || typeof data.id_token !== 'string' || data.id_token.trim().length === 0) {
    throw new Error('Google token response missing id_token')
  }

  return { idToken: data.id_token.trim() }
}

/**
 * Derives a valid 2..80 char student `fullName` from Google's `name` claim,
 * falling back to the email local part before `@`.
 */
export function deriveGoogleStudentFullName(
  googleName: string | null | undefined,
  email: string,
): string {
  const cleanedName = typeof googleName === 'string' ? googleName.replace(/\s+/g, ' ').trim() : ''
  if (cleanedName.length >= 2) {
    return cleanedName.slice(0, 80)
  }
  const localPart = normalizeStudentEmail(email).split('@')[0]?.trim() ?? ''
  if (localPart.length >= 2) {
    return localPart.slice(0, 80)
  }
  return `Học viên ${localPart || 'BAY'}`.slice(0, 80)
}

interface StoredSessionEntry {
  id: string
  createdAt?: string | null
  expiresAt: string
}

function filterActiveSessions(rawSessions: unknown, now: Date): StoredSessionEntry[] {
  if (!Array.isArray(rawSessions)) {
    return []
  }
  const nowMs = now.getTime()
  const active: StoredSessionEntry[] = []
  for (const entry of rawSessions) {
    if (!entry || typeof entry !== 'object') {
      continue
    }
    const rec = entry as { id?: unknown; createdAt?: unknown; expiresAt?: unknown }
    if (typeof rec.id !== 'string' || !rec.id) {
      continue
    }
    const expiresAtStr =
      rec.expiresAt instanceof Date
        ? rec.expiresAt.toISOString()
        : typeof rec.expiresAt === 'string'
          ? rec.expiresAt
          : ''
    const expiryMs = Date.parse(expiresAtStr)
    if (Number.isFinite(expiryMs) && expiryMs > nowMs) {
      active.push({
        id: rec.id,
        ...(rec.createdAt
          ? {
              createdAt:
                rec.createdAt instanceof Date ? rec.createdAt.toISOString() : String(rec.createdAt),
            }
          : {}),
        expiresAt: expiresAtStr,
      })
    }
  }
  return active
}

export async function signStudentSessionToken(params: {
  student: { id: number | string; email: string; active?: boolean | null }
  sid: string
  secret: string
  tokenExpiration?: number
  nowSec?: number
}): Promise<{ token: string; exp: number }> {
  const issuedAt = params.nowSec ?? Math.floor(Date.now() / 1000)
  const expiration = params.tokenExpiration ?? STUDENT_TOKEN_EXPIRATION_SECONDS
  const exp = issuedAt + expiration
  const secretKey = new TextEncoder().encode(params.secret)
  const token = await new SignJWT({
    id: Number(params.student.id),
    collection: 'students',
    email: params.student.email,
    active: params.student.active !== false,
    sid: params.sid,
  })
    .setProtectedHeader({
      alg: 'HS256',
      authVersion: 1,
      typ: 'JWT',
    })
    .setIssuedAt(issuedAt)
    .setExpirationTime(exp)
    .sign(secretKey)
  return { token, exp }
}

async function issueStudentSessionForDoc(params: {
  payload: Payload
  studentDoc: Record<string, unknown> & { id: number | string; email: string }
  existingSessions: unknown
  now: Date
}): Promise<{ token: string; student: StudentPublicProfile }> {
  const { payload, studentDoc, now } = params
  const sid = crypto.randomUUID()
  const createdAtIso = toUtcIso(now)
  const expiresAtIso = toUtcIso(new Date(now.getTime() + STUDENT_TOKEN_EXPIRATION_SECONDS * 1000))

  const nextSessions: StoredSessionEntry[] = [
    ...filterActiveSessions(params.existingSessions, now),
    {
      id: sid,
      createdAt: createdAtIso,
      expiresAt: expiresAtIso,
    },
  ]

  await payload.update({
    collection: 'students',
    id: studentDoc.id,
    data: {
      sessions: nextSessions,
    } as never,
    depth: 0,
    overrideAccess: true,
  })

  const { token } = await signStudentSessionToken({
    student: {
      id: studentDoc.id,
      email: studentDoc.email,
      active: studentDoc.active !== false,
    },
    sid,
    secret: payload.secret,
    tokenExpiration: STUDENT_TOKEN_EXPIRATION_SECONDS,
    nowSec: Math.floor(now.getTime() / 1000),
  })

  return {
    token,
    student: toStudentPublicProfile(studentDoc),
  }
}

export type ResolveGoogleStudentResult =
  | {
      ok: true
      student: StudentPublicProfile
      token: string
      securityNotice: boolean
    }
  | {
      ok: false
      reason: 'disabled'
    }

/**
 * Resolves, links, or creates a student account from verified Google OIDC claims,
 * then issues a standard Payload student JWT session cookie.
 *
 * Takeover protection: when matching an existing account with `emailVerified === false`,
 * atomically attaches `googleSub`, sets `emailVerified: true`, switches `authProvider: 'google'`,
 * replaces the password with a random 48-byte string, and wipes `sessions: []` in a single update
 * BEFORE issuing a fresh session (so any pre-existing sessions and old password are invalidated).
 */
export async function resolveOrCreateGoogleStudent(params: {
  payload: Payload
  claims: VerifiedGoogleClaims
  now?: Date
}): Promise<ResolveGoogleStudentResult> {
  const { payload, claims } = params
  const now = params.now ?? new Date()
  const normalizedEmail = normalizeStudentEmail(claims.email)

  // 1. Lookup by immutable googleSub first
  const bySub = await payload.find({
    collection: 'students',
    where: { googleSub: { equals: claims.sub } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const subDoc = bySub.docs[0] as unknown as
    (Record<string, unknown> & { id: number | string; email: string }) | undefined

  if (subDoc) {
    if (subDoc.active === false) {
      return { ok: false, reason: 'disabled' }
    }
    const issued = await issueStudentSessionForDoc({
      payload,
      studentDoc: subDoc,
      existingSessions: subDoc.sessions,
      now,
    })
    return {
      ok: true,
      student: issued.student,
      token: issued.token,
      securityNotice: false,
    }
  }

  // 2. Fallback lookup by normalized email
  const byEmail = await payload.find({
    collection: 'students',
    where: { email: { equals: normalizedEmail } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const emailDoc = byEmail.docs[0] as unknown as
    (Record<string, unknown> & { id: number | string; email: string }) | undefined

  if (emailDoc) {
    if (emailDoc.active === false) {
      return { ok: false, reason: 'disabled' }
    }

    if (emailDoc.emailVerified === true) {
      // Verified account: attach googleSub only; keep existing authProvider, password, and sessions
      const updated = (await payload.update({
        collection: 'students',
        id: emailDoc.id,
        data: {
          googleSub: claims.sub,
        } as never,
        depth: 0,
        overrideAccess: true,
      })) as unknown as Record<string, unknown> & { id: number | string; email: string }

      const issued = await issueStudentSessionForDoc({
        payload,
        studentDoc: updated,
        existingSessions: updated.sessions ?? emailDoc.sessions,
        now,
      })
      return {
        ok: true,
        student: issued.student,
        token: issued.token,
        securityNotice: false,
      }
    }

    // Unverified email account -> anti-takeover atomic single update!
    // Replace password with 48 random bytes (base64url = 64 chars <= 128 max) & wipe all sessions.
    const randomPassword = crypto.randomBytes(48).toString('base64url')
    const updated = (await payload.update({
      collection: 'students',
      id: emailDoc.id,
      data: {
        googleSub: claims.sub,
        emailVerified: true,
        authProvider: 'google',
        password: randomPassword,
        sessions: [],
      } as never,
      depth: 0,
      overrideAccess: true,
    })) as unknown as Record<string, unknown> & { id: number | string; email: string }

    // Issue fresh session ONLY after the atomic wipe update succeeded
    const issued = await issueStudentSessionForDoc({
      payload,
      studentDoc: updated,
      existingSessions: [],
      now,
    })
    return {
      ok: true,
      student: issued.student,
      token: issued.token,
      securityNotice: true,
    }
  }

  // 3. New student account via Google
  const randomPassword = crypto.randomBytes(48).toString('base64url')
  const created = (await payload.create({
    collection: 'students',
    data: {
      fullName: deriveGoogleStudentFullName(claims.name, normalizedEmail),
      email: normalizedEmail,
      googleSub: claims.sub,
      authProvider: 'google',
      emailVerified: true,
      password: randomPassword,
      active: true,
      consentAt: toUtcIso(now),
    } as never,
    depth: 0,
    overrideAccess: true,
  })) as unknown as Record<string, unknown> & { id: number | string; email: string }

  const issued = await issueStudentSessionForDoc({
    payload,
    studentDoc: created,
    existingSessions: [],
    now,
  })
  return {
    ok: true,
    student: issued.student,
    token: issued.token,
    securityNotice: false,
  }
}

function resolveOAuthCookieSecret(
  payload: Payload,
  env: Record<string, string | undefined> = process.env,
): string {
  const fromEnv = env.PAYLOAD_SECRET?.trim()
  if (fromEnv && fromEnv.length > 0) {
    return fromEnv
  }
  return payload.secret
}

export type GoogleOAuthStartResult =
  | { kind: 'not_found' }
  | {
      kind: 'redirect'
      location: string
      stateCookieHeader: string
    }

export async function handleGoogleOAuthStartCore(params: {
  payload: Payload
  rawNext?: string | null
  env?: Record<string, string | undefined>
  now?: Date
}): Promise<GoogleOAuthStartResult> {
  const env = params.env ?? process.env
  const now = params.now ?? new Date()
  const settings = await params.payload
    .findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!isGoogleLoginAvailable(settings, env)) {
    return { kind: 'not_found' }
  }

  const clientId = env.GOOGLE_OAUTH_CLIENT_ID!.trim()
  const safeNext = sanitizeStudentRedirectPath(params.rawNext, '/account/')
  const oauth = createGoogleOAuthParams()
  const redirectUri = buildGoogleCallbackUri(env)
  const exp = Math.floor(now.getTime() / 1000) + GOOGLE_OAUTH_COOKIE_TTL_SECONDS
  const secret = resolveOAuthCookieSecret(params.payload, env)
  const signed = signGoogleOAuthStateCookie(
    {
      state: oauth.state,
      nonce: oauth.nonce,
      codeVerifier: oauth.codeVerifier,
      next: safeNext,
      exp,
    },
    secret,
  )

  return {
    kind: 'redirect',
    location: buildGoogleAuthorizeUrl({
      clientId,
      redirectUri,
      state: oauth.state,
      nonce: oauth.nonce,
      codeChallenge: oauth.codeChallenge,
    }),
    stateCookieHeader: buildGoogleOAuthStateCookieHeader(signed, env.NODE_ENV === 'production'),
  }
}

export type GoogleOAuthCallbackResult =
  | { kind: 'not_found'; clearTempCookie: boolean }
  | { kind: 'rate_limited'; clearTempCookie: boolean }
  | {
      kind: 'redirect'
      location: string
      clearTempCookie: boolean
      studentToken?: string
      setSecurityNoticeCookie?: boolean
    }

export async function handleGoogleOAuthCallbackCore(params: {
  payload: Payload
  query: URLSearchParams
  cookieHeader: string | null
  clientIp: string
  env?: Record<string, string | undefined>
  now?: Date
  ipRateLimiter?: SlidingWindowRateLimiter
  jwks?: JWTVerifyGetKey
  fetchImpl?: typeof fetch
}): Promise<GoogleOAuthCallbackResult> {
  const env = params.env ?? process.env
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const nowSec = Math.floor(nowMs / 1000)
  const siteUrl = getPublicSiteUrl(env.NEXT_PUBLIC_SITE_URL)
  const limiter = params.ipRateLimiter ?? getStudentLoginRateLimiter()

  const settings = await params.payload
    .findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    .catch(() => null)

  if (!isGoogleLoginAvailable(settings, env)) {
    return { kind: 'not_found', clearTempCookie: true }
  }

  if (!limiter.consume(params.clientIp, nowMs).allowed) {
    return { kind: 'rate_limited', clearTempCookie: true }
  }

  const cookies = parseCookieHeader(params.cookieHeader)
  const rawStateCookie = cookies.get(GOOGLE_OAUTH_COOKIE_NAME)
  const secret = resolveOAuthCookieSecret(params.payload, env)
  const verifiedCookie = verifyGoogleOAuthStateCookie(rawStateCookie, secret, nowSec)

  const queryState = params.query.get('state') ?? ''
  if (!verifiedCookie || !queryState || !timingSafeStringEqual(queryState, verifiedCookie.state)) {
    return {
      kind: 'redirect',
      location: `${siteUrl}/login/?google=error`,
      clearTempCookie: true,
    }
  }

  const oauthError = params.query.get('error')
  if (oauthError === 'access_denied') {
    return {
      kind: 'redirect',
      location: `${siteUrl}/login/?google=cancelled`,
      clearTempCookie: true,
    }
  }
  if (oauthError) {
    return {
      kind: 'redirect',
      location: `${siteUrl}/login/?google=error`,
      clearTempCookie: true,
    }
  }

  const code = params.query.get('code')?.trim() ?? ''
  if (!code) {
    return {
      kind: 'redirect',
      location: `${siteUrl}/login/?google=error`,
      clearTempCookie: true,
    }
  }

  const clientId = env.GOOGLE_OAUTH_CLIENT_ID!.trim()
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET!.trim()
  const redirectUri = buildGoogleCallbackUri(env)

  try {
    const { idToken } = await exchangeGoogleAuthCode({
      code,
      codeVerifier: verifiedCookie.codeVerifier,
      redirectUri,
      clientId,
      clientSecret,
      tokenUrl: resolveGoogleTokenEndpoint(env),
      fetchImpl: params.fetchImpl,
    })

    const claims = await verifyGoogleIdToken({
      idToken,
      clientId,
      expectedNonce: verifiedCookie.nonce,
      jwks: params.jwks,
      jwksUrl: resolveGoogleJwksUrl(env),
      currentDate: now,
    })

    const resolved = await resolveOrCreateGoogleStudent({
      payload: params.payload,
      claims,
      now,
    })

    if (!resolved.ok) {
      return {
        kind: 'redirect',
        location: `${siteUrl}/login/?google=disabled`,
        clearTempCookie: true,
      }
    }

    const safeNext = sanitizeStudentRedirectPath(verifiedCookie.next, '/account/')
    return {
      kind: 'redirect',
      location: `${siteUrl}${safeNext}`,
      clearTempCookie: true,
      studentToken: resolved.token,
      setSecurityNoticeCookie: resolved.securityNotice,
    }
  } catch {
    // Never log or leak email, name, token, or internal error details
    return {
      kind: 'redirect',
      location: `${siteUrl}/login/?google=error`,
      clearTempCookie: true,
    }
  }
}
