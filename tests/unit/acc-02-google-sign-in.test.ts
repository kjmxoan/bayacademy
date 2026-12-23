import crypto from 'node:crypto'

import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose'
import type { Field, FieldAccessArgs, Payload, PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { Students } from '@/collections/Students'
import { SlidingWindowRateLimiter } from '@/domain/registration'
import {
  getGoogleLoginStatusMessage,
  GOOGLE_ACCOUNT_SECURITY_NOTICE,
  sanitizeStudentRedirectPath,
} from '@/domain/student/shared'
import { changeStudentPasswordCore } from '@/lib/student-auth'
import { verifyStudentJwtSignature } from '@/lib/student-auth-cookie'
import {
  buildExpiredGoogleOAuthStateCookieHeader,
  buildGoogleAuthorizeUrl,
  buildGoogleOAuthStateCookieHeader,
  computePkceChallengeS256,
  createGoogleOAuthParams,
  deriveGoogleStudentFullName,
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_OAUTH_COOKIE_PATH,
  handleGoogleOAuthCallbackCore,
  resolveOrCreateGoogleStudent,
  signGoogleOAuthStateCookie,
  verifyGoogleIdToken,
  verifyGoogleOAuthStateCookie,
} from '@/lib/student-google-oauth'
import {
  GOOGLE_OAUTH_MISSING_ENV_WARNING,
  hasGoogleOAuthEnv,
  isGoogleLoginAvailable,
} from '@/lib/student-google-oauth-config'

const TEST_SECRET = 'unit-test-google-oauth-secret-key-at-least-32-chars!'
const TEST_CLIENT_ID = 'test-google-client-id.apps.googleusercontent.com'
const TEST_CLIENT_SECRET = 'test-google-client-secret-value'

const adminUser = { id: 1, collection: 'users', roles: ['admin'], active: true }
const consultantUser = { id: 2, collection: 'users', roles: ['consultant'], active: true }
const studentUser = { id: 101, collection: 'students', email: 'a@example.com', active: true }

describe('ACC-02 — Google Sign-In config, PKCE, signed cookie, JWKS id_token verification & account linking', () => {
  describe('Configuration & schema access control', () => {
    it('enables isGoogleLoginAvailable only when accounts=true, googleLogin=true, and both server env vars are set', () => {
      const fullEnv = {
        GOOGLE_OAUTH_CLIENT_ID: TEST_CLIENT_ID,
        GOOGLE_OAUTH_CLIENT_SECRET: TEST_CLIENT_SECRET,
      }
      expect(hasGoogleOAuthEnv(fullEnv)).toBe(true)
      expect(hasGoogleOAuthEnv({ GOOGLE_OAUTH_CLIENT_ID: TEST_CLIENT_ID })).toBe(false)
      expect(hasGoogleOAuthEnv({ GOOGLE_OAUTH_CLIENT_SECRET: TEST_CLIENT_SECRET })).toBe(false)
      expect(
        hasGoogleOAuthEnv({ GOOGLE_OAUTH_CLIENT_ID: '   ', GOOGLE_OAUTH_CLIENT_SECRET: 'x' }),
      ).toBe(false)

      expect(
        isGoogleLoginAvailable({ features: { accounts: true, googleLogin: true } }, fullEnv),
      ).toBe(true)
      expect(
        isGoogleLoginAvailable({ features: { accounts: false, googleLogin: true } }, fullEnv),
      ).toBe(false)
      expect(
        isGoogleLoginAvailable({ features: { accounts: true, googleLogin: false } }, fullEnv),
      ).toBe(false)
      expect(isGoogleLoginAvailable({ features: { accounts: true, googleLogin: true } }, {})).toBe(
        false,
      )
      expect(isGoogleLoginAvailable(null, fullEnv)).toBe(false)
      expect(GOOGLE_OAUTH_MISSING_ENV_WARNING).toBe(
        'Chưa cấu hình GOOGLE_OAUTH_CLIENT_ID/SECRET trên server',
      )
    })

    it('configures Students.googleSub as unique, indexed, admin read-only, admin-only readable, and adds authProvider column', () => {
      expect(Students.admin?.defaultColumns).toContain('authProvider')

      const googleSubField = Students.fields.find(
        (f: Field) => 'name' in f && f.name === 'googleSub',
      )
      expect(googleSubField).toBeDefined()
      expect(googleSubField?.type).toBe('text')
      if (googleSubField?.type === 'text') {
        expect(googleSubField.unique).toBe(true)
        expect(googleSubField.index).toBe(true)
        expect(googleSubField.admin?.readOnly).toBe(true)
      }

      const access =
        googleSubField && 'access' in googleSubField ? googleSubField.access : undefined
      expect(access?.read).toBeTypeOf('function')
      expect(access?.update).toBeTypeOf('function')
      expect(
        access?.read?.({
          req: { user: adminUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(true)
      expect(
        access?.read?.({
          req: { user: consultantUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(false)
      expect(
        access?.read?.({
          req: { user: studentUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(false)
      expect(
        access?.read?.({ req: { user: null } as unknown as PayloadRequest } as FieldAccessArgs),
      ).toBe(false)
    })
  })

  describe('PKCE, state, nonce, safeNext & signed temporary cookie', () => {
    it('creates random state, nonce, PKCE verifier and valid RFC 7636 S256 challenge + Google authorize URL', () => {
      const a = createGoogleOAuthParams()
      const b = createGoogleOAuthParams()

      expect(a.state.length).toBeGreaterThanOrEqual(32)
      expect(a.nonce.length).toBeGreaterThanOrEqual(32)
      expect(a.codeVerifier.length).toBeGreaterThanOrEqual(43)
      expect(a.state).not.toBe(b.state)
      expect(a.nonce).not.toBe(b.nonce)
      expect(a.codeVerifier).not.toBe(b.codeVerifier)

      const expectedChallenge = crypto
        .createHash('sha256')
        .update(a.codeVerifier)
        .digest('base64url')
      expect(a.codeChallenge).toBe(expectedChallenge)
      expect(computePkceChallengeS256(a.codeVerifier)).toBe(expectedChallenge)

      const authUrl = new URL(
        buildGoogleAuthorizeUrl({
          clientId: TEST_CLIENT_ID,
          redirectUri: 'https://bayacademy.com.vn/api/student-auth/google/callback',
          state: a.state,
          nonce: a.nonce,
          codeChallenge: a.codeChallenge,
        }),
      )
      expect(authUrl.origin).toBe('https://accounts.google.com')
      expect(authUrl.pathname).toBe('/o/oauth2/v2/auth')
      expect(authUrl.searchParams.get('client_id')).toBe(TEST_CLIENT_ID)
      expect(authUrl.searchParams.get('redirect_uri')).toBe(
        'https://bayacademy.com.vn/api/student-auth/google/callback',
      )
      expect(authUrl.searchParams.get('response_type')).toBe('code')
      expect(authUrl.searchParams.get('scope')).toBe('openid email profile')
      expect(authUrl.searchParams.get('code_challenge')).toBe(a.codeChallenge)
      expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256')
      expect(authUrl.searchParams.get('prompt')).toBe('select_account')
      expect(authUrl.searchParams.get('state')).toBe(a.state)
      expect(authUrl.searchParams.get('nonce')).toBe(a.nonce)
    })

    it('signs and verifies the temporary OAuth cookie with HMAC-SHA256, expiry, and strict cookie flags', () => {
      const nowSec = 1_800_000_000
      const payload = {
        state: 'state-token-123',
        nonce: 'nonce-token-456',
        codeVerifier: 'verifier-token-789-abcdefghijklmnopqrstuvwxyz',
        next: '/courses/uav-hang-a/',
        exp: nowSec + 600,
      }

      const signed = signGoogleOAuthStateCookie(payload, TEST_SECRET)
      expect(verifyGoogleOAuthStateCookie(signed, TEST_SECRET, nowSec + 10)).toEqual(payload)

      // Expired
      expect(verifyGoogleOAuthStateCookie(signed, TEST_SECRET, nowSec + 601)).toBeNull()
      // Wrong secret
      expect(verifyGoogleOAuthStateCookie(signed, 'wrong-secret', nowSec + 10)).toBeNull()
      // Tampered payload
      const [bodyPart, sigPart] = signed.split('.')
      const tamperedBody = Buffer.from(
        JSON.stringify({ ...payload, next: 'https://evil.com' }),
      ).toString('base64url')
      expect(
        verifyGoogleOAuthStateCookie(`${tamperedBody}.${sigPart}`, TEST_SECRET, nowSec + 10),
      ).toBeNull()
      // Tampered signature
      expect(
        verifyGoogleOAuthStateCookie(`${bodyPart}.invalidSig`, TEST_SECRET, nowSec + 10),
      ).toBeNull()
      expect(verifyGoogleOAuthStateCookie('not-a-signed-cookie', TEST_SECRET, nowSec)).toBeNull()

      const prodCookie = buildGoogleOAuthStateCookieHeader(signed, true)
      expect(prodCookie).toContain(`${GOOGLE_OAUTH_COOKIE_NAME}=`)
      expect(prodCookie).toContain('HttpOnly')
      expect(prodCookie).toContain('SameSite=Lax')
      expect(prodCookie).toContain(`Path=${GOOGLE_OAUTH_COOKIE_PATH}`)
      expect(prodCookie).toContain('Max-Age=600')
      expect(prodCookie).toContain('Secure')

      const devCookie = buildGoogleOAuthStateCookieHeader(signed, false)
      expect(devCookie).not.toContain('Secure')

      const expiredCookie = buildExpiredGoogleOAuthStateCookieHeader(true)
      expect(expiredCookie).toContain('Max-Age=0')
      expect(expiredCookie).toContain(`Path=${GOOGLE_OAUTH_COOKIE_PATH}`)
      expect(expiredCookie).toContain('Secure')
    })

    it('sanitizes next paths and maps Google query error codes safely', () => {
      expect(sanitizeStudentRedirectPath('/courses/fpv/')).toBe('/courses/fpv/')
      expect(sanitizeStudentRedirectPath('https://evil.example/steal')).toBe('/account/')
      expect(sanitizeStudentRedirectPath('//evil.example/steal')).toBe('/account/')
      expect(sanitizeStudentRedirectPath('/login/')).toBe('/account/')

      expect(getGoogleLoginStatusMessage('cancelled')).toBe('Bạn đã hủy đăng nhập bằng Google.')
      expect(getGoogleLoginStatusMessage('error')).toContain('Google')
      expect(getGoogleLoginStatusMessage('disabled')).toContain('vô hiệu hóa')
      expect(getGoogleLoginStatusMessage('<script>alert(1)</script>')).toBeNull()
      expect(getGoogleLoginStatusMessage(null)).toBeNull()
    })
  })

  describe('id_token verification via jose + mock JWKS', () => {
    async function createMockGoogleKeyAndJwks() {
      const { publicKey, privateKey } = await generateKeyPair('RS256')
      const jwk = await exportJWK(publicKey)
      jwk.kid = 'mock-google-key-1'
      jwk.alg = 'RS256'
      jwk.use = 'sig'
      const jwks = createLocalJWKSet({ keys: [jwk] })
      return { privateKey, jwks }
    }

    async function signMockIdToken(
      privateKey: CryptoKey,
      claims: Record<string, unknown>,
      options?: { expOffsetSec?: number; kid?: string },
    ): Promise<string> {
      const nowSec = Math.floor(Date.now() / 1000)
      const exp = nowSec + (options?.expOffsetSec ?? 300)
      return new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: options?.kid ?? 'mock-google-key-1', typ: 'JWT' })
        .setIssuedAt(nowSec - 5)
        .setExpirationTime(exp)
        .sign(privateKey)
    }

    it('accepts valid id_token with both Google issuers and rejects wrong aud, wrong iss, expired, wrong nonce, unverified email, and bad key', async () => {
      const { privateKey, jwks } = await createMockGoogleKeyAndJwks()
      const expectedNonce = 'nonce-xyz-999'

      // Valid https://accounts.google.com
      const validHttps = await signMockIdToken(privateKey, {
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-12345',
        email: '  An.Nguyen@Example.COM ',
        email_verified: true,
        name: 'Nguyễn Hoàng An',
        nonce: expectedNonce,
      })
      const verifiedHttps = await verifyGoogleIdToken({
        idToken: validHttps,
        clientId: TEST_CLIENT_ID,
        expectedNonce,
        jwks,
      })
      expect(verifiedHttps).toEqual({
        sub: 'google-sub-12345',
        email: 'an.nguyen@example.com',
        emailVerified: true,
        name: 'Nguyễn Hoàng An',
      })

      // Valid accounts.google.com (without https://)
      const validPlainIss = await signMockIdToken(privateKey, {
        iss: 'accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-67890',
        email: 'minh@example.com',
        email_verified: true,
        nonce: expectedNonce,
      })
      const verifiedPlain = await verifyGoogleIdToken({
        idToken: validPlainIss,
        clientId: TEST_CLIENT_ID,
        expectedNonce,
        jwks,
      })
      expect(verifiedPlain.sub).toBe('google-sub-67890')
      expect(verifiedPlain.name).toBeNull()

      // Reject wrong aud
      const wrongAud = await signMockIdToken(privateKey, {
        iss: 'https://accounts.google.com',
        aud: 'another-client-id.apps.googleusercontent.com',
        sub: 'google-sub-1',
        email: 'a@example.com',
        email_verified: true,
        nonce: expectedNonce,
      })
      await expect(
        verifyGoogleIdToken({
          idToken: wrongAud,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()

      // Reject wrong iss
      const wrongIss = await signMockIdToken(privateKey, {
        iss: 'https://evil.example.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-1',
        email: 'a@example.com',
        email_verified: true,
        nonce: expectedNonce,
      })
      await expect(
        verifyGoogleIdToken({
          idToken: wrongIss,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()

      // Reject expired
      const expiredToken = await signMockIdToken(
        privateKey,
        {
          iss: 'https://accounts.google.com',
          aud: TEST_CLIENT_ID,
          sub: 'google-sub-1',
          email: 'a@example.com',
          email_verified: true,
          nonce: expectedNonce,
        },
        { expOffsetSec: -60 },
      )
      await expect(
        verifyGoogleIdToken({
          idToken: expiredToken,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()

      // Reject wrong nonce
      const wrongNonce = await signMockIdToken(privateKey, {
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-1',
        email: 'a@example.com',
        email_verified: true,
        nonce: 'different-nonce',
      })
      await expect(
        verifyGoogleIdToken({
          idToken: wrongNonce,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()

      // Reject email_verified = false
      const unverifiedEmail = await signMockIdToken(privateKey, {
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-1',
        email: 'a@example.com',
        email_verified: false,
        nonce: expectedNonce,
      })
      await expect(
        verifyGoogleIdToken({
          idToken: unverifiedEmail,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()

      // Reject wrong signing key
      const otherKeys = await generateKeyPair('RS256')
      const wrongKeyToken = await signMockIdToken(otherKeys.privateKey, {
        iss: 'https://accounts.google.com',
        aud: TEST_CLIENT_ID,
        sub: 'google-sub-1',
        email: 'a@example.com',
        email_verified: true,
        nonce: expectedNonce,
      })
      await expect(
        verifyGoogleIdToken({
          idToken: wrongKeyToken,
          clientId: TEST_CLIENT_ID,
          expectedNonce,
          jwks,
        }),
      ).rejects.toThrow()
    })
  })

  describe('Account linking & takeover prevention (resolveOrCreateGoogleStudent)', () => {
    interface MockStudentRecord {
      id: number
      fullName: string
      email: string
      phone?: string | null
      password?: string
      emailVerified: boolean
      active: boolean
      authProvider: 'password' | 'google'
      googleSub?: string | null
      consentAt?: string | null
      sessions: Array<{ id: string; createdAt?: string; expiresAt: string }>
    }

    function createInMemoryPayload(initialStudents: MockStudentRecord[]) {
      const store = initialStudents.map((s) => ({
        ...s,
        sessions: [...s.sessions],
      }))
      const updateCalls: Array<{ id: number; data: Record<string, unknown> }> = []
      let failFirstUpdate = false

      const payload = {
        secret: TEST_SECRET,
        find: vi.fn(async ({ where }: { where: Record<string, { equals: unknown }> }) => {
          const docs = store.filter((doc) => {
            if (where.googleSub) {
              return doc.googleSub === where.googleSub.equals
            }
            if (where.email) {
              return doc.email === where.email.equals
            }
            return false
          })
          return { docs: docs.map((d) => ({ ...d, sessions: [...d.sessions] })) }
        }),
        create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
          const created: MockStudentRecord = {
            id: store.length + 1,
            fullName: String(data.fullName ?? ''),
            email: String(data.email ?? ''),
            phone: (data.phone as string | null) ?? null,
            password: String(data.password ?? ''),
            emailVerified: data.emailVerified === true,
            active: data.active !== false,
            authProvider: data.authProvider === 'google' ? 'google' : 'password',
            googleSub: (data.googleSub as string | null) ?? null,
            consentAt: (data.consentAt as string | null) ?? null,
            sessions: [],
          }
          store.push(created)
          return { ...created }
        }),
        update: vi.fn(async ({ id, data }: { id: number; data: Record<string, unknown> }) => {
          updateCalls.push({ id, data: { ...data } })
          if (failFirstUpdate) {
            failFirstUpdate = false
            throw new Error('DB update failed')
          }
          const target = store.find((s) => s.id === id)
          if (!target) {
            throw new Error('Not found')
          }
          Object.assign(target, data)
          if (Array.isArray(data.sessions)) {
            target.sessions = [...(data.sessions as MockStudentRecord['sessions'])]
          }
          return { ...target, sessions: [...target.sessions] }
        }),
        findByID: vi.fn(async ({ id }: { id: number }) => {
          const found = store.find((s) => s.id === id)
          return found ? { ...found, sessions: [...found.sessions] } : null
        }),
      } as unknown as Payload

      return {
        payload,
        store,
        updateCalls,
        setFailFirstUpdate: () => {
          failFirstUpdate = true
        },
      }
    }

    it('finds existing student by googleSub and issues a valid student JWT session cookie', async () => {
      const { payload, store } = createInMemoryPayload([
        {
          id: 10,
          fullName: 'Nguyễn Văn A',
          email: 'a@example.com',
          emailVerified: true,
          active: true,
          authProvider: 'google',
          googleSub: 'sub-existing-10',
          sessions: [],
        },
      ])

      const result = await resolveOrCreateGoogleStudent({
        payload,
        claims: {
          sub: 'sub-existing-10',
          email: 'a@example.com',
          emailVerified: true,
          name: 'Nguyễn Văn A',
        },
      })

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.securityNotice).toBe(false)
        expect(result.student.id).toBe(10)
        expect(result.student.googleLinked).toBe(true)
        const decoded = verifyStudentJwtSignature(result.token, TEST_SECRET)
        expect(decoded?.id).toBe(10)
        expect(decoded?.collection).toBe('students')
        expect(store[0]?.sessions.some((s) => s.id === decoded?.sid)).toBe(true)
      }
    })

    it('links googleSub to existing verified email account while preserving authProvider, password, and active sessions', async () => {
      const existingSession = {
        id: 'existing-sess-1',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }
      const { payload, store } = createInMemoryPayload([
        {
          id: 11,
          fullName: 'Trần B',
          email: 'verified@example.com',
          password: 'OriginalPassword123',
          emailVerified: true,
          active: true,
          authProvider: 'password',
          googleSub: null,
          sessions: [existingSession],
        },
      ])

      const result = await resolveOrCreateGoogleStudent({
        payload,
        claims: {
          sub: 'sub-verified-11',
          email: 'VERIFIED@example.com',
          emailVerified: true,
          name: 'Trần B Google',
        },
      })

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.securityNotice).toBe(false)
        expect(store[0]?.googleSub).toBe('sub-verified-11')
        expect(store[0]?.authProvider).toBe('password')
        expect(store[0]?.password).toBe('OriginalPassword123')
        expect(store[0]?.sessions.some((s) => s.id === 'existing-sess-1')).toBe(true)
        expect(store[0]?.sessions.length).toBe(2)
      }
    })

    it('handles unverified email takeover: single atomic update sets googleSub, emailVerified=true, authProvider=google, random 48-byte password, clears old sessions, and emits security notice', async () => {
      const attackerSession = {
        id: 'attacker-session-id',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }
      const { payload, store, updateCalls } = createInMemoryPayload([
        {
          id: 12,
          fullName: 'Attacker Name',
          email: 'victim@example.com',
          password: 'AttackerPassword123',
          emailVerified: false,
          active: true,
          authProvider: 'password',
          googleSub: null,
          sessions: [attackerSession],
        },
      ])

      const result = await resolveOrCreateGoogleStudent({
        payload,
        claims: {
          sub: 'sub-victim-12',
          email: 'victim@example.com',
          emailVerified: true,
          name: 'Real Owner',
        },
      })

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.securityNotice).toBe(true)
        expect(GOOGLE_ACCOUNT_SECURITY_NOTICE).toBe(
          'Tài khoản đã được xác minh qua Google. Mật khẩu cũ đã bị vô hiệu hóa vì lý do bảo mật.',
        )

        // First update must atomically set googleSub, emailVerified, authProvider, new random password, and sessions: []
        const takeoverUpdate = updateCalls[0]
        expect(takeoverUpdate).toBeDefined()
        expect(takeoverUpdate?.data.googleSub).toBe('sub-victim-12')
        expect(takeoverUpdate?.data.emailVerified).toBe(true)
        expect(takeoverUpdate?.data.authProvider).toBe('google')
        expect(takeoverUpdate?.data.sessions).toEqual([])
        expect(typeof takeoverUpdate?.data.password).toBe('string')
        expect(takeoverUpdate?.data.password).not.toBe('AttackerPassword123')
        expect(String(takeoverUpdate?.data.password).length).toBeGreaterThanOrEqual(64)

        // Attacker session is gone; ONLY the newly issued Google session exists
        expect(store[0]?.sessions.some((s) => s.id === 'attacker-session-id')).toBe(false)
        expect(store[0]?.sessions).toHaveLength(1)
        const decoded = verifyStudentJwtSignature(result.token, TEST_SECRET)
        expect(store[0]?.sessions[0]?.id).toBe(decoded?.sid)
      }
    })

    it('issues NO session if the atomic unverified-account takeover update fails', async () => {
      const { payload, store, setFailFirstUpdate } = createInMemoryPayload([
        {
          id: 13,
          fullName: 'Unverified User',
          email: 'fail@example.com',
          password: 'OldPassword123',
          emailVerified: false,
          active: true,
          authProvider: 'password',
          googleSub: null,
          sessions: [{ id: 'old-sess', expiresAt: new Date(Date.now() + 3_600_000).toISOString() }],
        },
      ])
      setFailFirstUpdate()

      await expect(
        resolveOrCreateGoogleStudent({
          payload,
          claims: {
            sub: 'sub-fail-13',
            email: 'fail@example.com',
            emailVerified: true,
            name: 'Real Owner',
          },
        }),
      ).rejects.toThrow('DB update failed')

      // Only the single failed update was attempted; no session-issuing update ran
      expect(store[0]?.sessions).toHaveLength(1)
      expect(store[0]?.sessions[0]?.id).toBe('old-sess')
    })

    it('creates a new Google student with name fallback to email local part, 48-byte random password, emailVerified=true, consentAt', async () => {
      const fixedNow = new Date('2026-12-23T09:00:00.000Z')
      const { payload, store } = createInMemoryPayload([])

      const result = await resolveOrCreateGoogleStudent({
        payload,
        now: fixedNow,
        claims: {
          sub: 'sub-new-user',
          email: 'pilot.anh@example.com',
          emailVerified: true,
          name: null,
        },
      })

      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.securityNotice).toBe(false)
        expect(store).toHaveLength(1)
        expect(store[0]?.fullName).toBe('pilot.anh')
        expect(store[0]?.email).toBe('pilot.anh@example.com')
        expect(store[0]?.authProvider).toBe('google')
        expect(store[0]?.emailVerified).toBe(true)
        expect(store[0]?.googleSub).toBe('sub-new-user')
        expect(store[0]?.consentAt).toBe('2026-12-23T09:00:00.000Z')
        expect(String(store[0]?.password).length).toBeGreaterThanOrEqual(64)
        expect(store[0]?.sessions).toHaveLength(1)
      }

      expect(deriveGoogleStudentFullName('  Lê Minh Đức  ', 'duc@example.com')).toBe('Lê Minh Đức')
      expect(deriveGoogleStudentFullName('', 'khoi.nguyen@example.com')).toBe('khoi.nguyen')
      expect(deriveGoogleStudentFullName('A', 'b@example.com')).toBe('Học viên b')
    })

    it('rejects disabled accounts (active=false) without updating or issuing a session', async () => {
      const { payload, updateCalls } = createInMemoryPayload([
        {
          id: 14,
          fullName: 'Disabled User',
          email: 'disabled@example.com',
          emailVerified: false,
          active: false,
          authProvider: 'password',
          googleSub: null,
          sessions: [],
        },
      ])

      const result = await resolveOrCreateGoogleStudent({
        payload,
        claims: {
          sub: 'sub-disabled-14',
          email: 'disabled@example.com',
          emailVerified: true,
          name: 'Disabled User',
        },
      })

      expect(result).toEqual({ ok: false, reason: 'disabled' })
      expect(updateCalls).toHaveLength(0)
    })

    it('blocks password change on the server for authProvider=google accounts and enforces callback state/cancelled/rate-limit rules', async () => {
      const mockPayload = {
        findGlobal: vi.fn().mockResolvedValue({
          features: { accounts: true, googleLogin: true },
        }),
      } as unknown as Payload

      const pwdRes = await changeStudentPasswordCore({
        payload: mockPayload,
        student: {
          id: 50,
          collection: 'students',
          fullName: 'Google Pilot',
          email: 'gp@example.com',
          phone: '',
          emailVerified: true,
          active: true,
          authProvider: 'google',
          googleLinked: true,
          consentAt: null,
        },
        input: {
          currentPassword: 'Password123',
          newPassword: 'NewPassword123',
          confirmNewPassword: 'NewPassword123',
        },
      })
      expect(pwdRes.ok).toBe(false)
      expect(pwdRes.statusCode).toBe(400)
      if (!pwdRes.ok) {
        expect(pwdRes.error).toBe('Bạn đăng nhập bằng Google nên không cần mật khẩu.')
      }

      const env = {
        GOOGLE_OAUTH_CLIENT_ID: TEST_CLIENT_ID,
        GOOGLE_OAUTH_CLIENT_SECRET: TEST_CLIENT_SECRET,
        PAYLOAD_SECRET: TEST_SECRET,
        NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn',
      }
      const nowSec = 1_800_000_000
      const signed = signGoogleOAuthStateCookie(
        {
          state: 'expected-state',
          nonce: 'expected-nonce',
          codeVerifier: 'verifier-0123456789abcdefghijklmnopqrstuvwxyz',
          next: '/account/',
          exp: nowSec + 600,
        },
        TEST_SECRET,
      )

      // Cancelled by user at Google consent screen
      const cancelledRes = await handleGoogleOAuthCallbackCore({
        payload: mockPayload,
        query: new URLSearchParams({ error: 'access_denied', state: 'expected-state' }),
        cookieHeader: `${GOOGLE_OAUTH_COOKIE_NAME}=${encodeURIComponent(signed)}`,
        clientIp: '203.0.113.50',
        env,
        now: new Date(nowSec * 1000),
        ipRateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
      })
      expect(cancelledRes.kind).toBe('redirect')
      if (cancelledRes.kind === 'redirect') {
        expect(cancelledRes.location).toBe('https://bayacademy.com.vn/login/?google=cancelled')
        expect(cancelledRes.clearTempCookie).toBe(true)
      }

      // Wrong state -> /login/?google=error
      const wrongStateRes = await handleGoogleOAuthCallbackCore({
        payload: mockPayload,
        query: new URLSearchParams({ code: 'abc', state: 'wrong-state' }),
        cookieHeader: `${GOOGLE_OAUTH_COOKIE_NAME}=${encodeURIComponent(signed)}`,
        clientIp: '203.0.113.51',
        env,
        now: new Date(nowSec * 1000),
        ipRateLimiter: new SlidingWindowRateLimiter({ maxRequests: 5, windowMs: 60_000 }),
      })
      expect(wrongStateRes.kind).toBe('redirect')
      if (wrongStateRes.kind === 'redirect') {
        expect(wrongStateRes.location).toBe('https://bayacademy.com.vn/login/?google=error')
        expect(wrongStateRes.clearTempCookie).toBe(true)
      }

      // Rate limit exceeded -> 429
      const tightLimiter = new SlidingWindowRateLimiter({ maxRequests: 1, windowMs: 60_000 })
      tightLimiter.consume('203.0.113.52', nowSec * 1000)
      const rateLimitedRes = await handleGoogleOAuthCallbackCore({
        payload: mockPayload,
        query: new URLSearchParams({ code: 'abc', state: 'expected-state' }),
        cookieHeader: `${GOOGLE_OAUTH_COOKIE_NAME}=${encodeURIComponent(signed)}`,
        clientIp: '203.0.113.52',
        env,
        now: new Date(nowSec * 1000),
        ipRateLimiter: tightLimiter,
      })
      expect(rateLimitedRes.kind).toBe('rate_limited')
    })
  })
})
