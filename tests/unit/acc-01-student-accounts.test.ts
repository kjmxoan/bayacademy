import crypto from 'node:crypto'

import { NextRequest } from 'next/server'
import type { AccessArgs, Field, FieldAccessArgs, Payload, PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import {
  canAccessAdmin,
  canAccessContactRequest,
  canAccessRegistration,
  canEditRegistration,
  contactRequestAccess,
  isAdminUser,
  isStaffUser,
  isStudentUser,
  registrationAccess,
  studentAccess,
} from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { Registrations } from '@/collections/Registrations'
import { Students } from '@/collections/Students'
import { SlidingWindowRateLimiter } from '@/domain/registration'
import {
  formatStudentShortName,
  GENERIC_LOGIN_ERROR_MESSAGE,
  normalizeStudentEmail,
  sanitizeStudentRedirectPath,
  STUDENT_COOKIE_NAME,
  STUDENT_MIN_PASSWORD_LENGTH,
} from '@/domain/student/shared'
import {
  studentLoginSchema,
  studentPasswordChangeSchema,
  studentProfileUpdateSchema,
  studentRegisterSchema,
  validateStudentPasswordStrength,
} from '@/domain/student/validation'
import { resolveProxyPublicCacheControl } from '@/lib/public-cache-headers'
import { loginStudentCore, registerStudentCore } from '@/lib/student-auth'
import {
  studentCookieJwtStrategy,
  toStudentPublicProfile,
  verifyStudentJwtSignature,
} from '@/lib/student-auth-cookie'
import { proxy } from '@/proxy'

function makeArgs(user: Record<string, unknown> | null): AccessArgs {
  return { req: { user } as unknown as PayloadRequest }
}

const adminUser = { id: 1, collection: 'users', roles: ['admin'], active: true }
const consultantUser = { id: 2, collection: 'users', roles: ['consultant'], active: true }
const editorUser = { id: 3, collection: 'users', roles: ['editor'], active: true }
const studentA = {
  id: 101,
  collection: 'students',
  email: 'a@example.com',
  fullName: 'Nguyễn Văn An',
  active: true,
}
const inactiveStudent = {
  id: 102,
  collection: 'students',
  email: 'inactive@example.com',
  fullName: 'Trần B',
  active: false,
}

describe('ACC-01 — Student accounts domain validation, open-redirect guard, schema & access control', () => {
  describe('Open-redirect guard on ?next= (sanitizeStudentRedirectPath)', () => {
    it('allows safe internal paths starting with a single slash and preserves query/hash', () => {
      expect(sanitizeStudentRedirectPath('/account/')).toBe('/account/')
      expect(sanitizeStudentRedirectPath('/courses/fpv-ready-to-fly/')).toBe(
        '/courses/fpv-ready-to-fly/',
      )
      expect(sanitizeStudentRedirectPath('/courses/?linh-vuc=fpv#schedule')).toBe(
        '/courses/?linh-vuc=fpv#schedule',
      )
      expect(sanitizeStudentRedirectPath('  /account/  ')).toBe('/account/')
    })

    it('blocks external URLs, protocol-relative URLs, backslash tricks, control characters, and auth redirect loops', () => {
      const dangerous = [
        null,
        undefined,
        '',
        '   ',
        'https://evil.com/phish',
        'http://evil.com',
        '//evil.com/account',
        '///evil.com',
        '/\\evil.com',
        '\\evil.com',
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        '/@evil.com',
        '/account\r\nSet-Cookie: x=1',
        '/account\nhttps://evil.com',
        'account/',
        '/login/',
        '/login/?next=/account/',
        '/register/',
      ]

      for (const bad of dangerous) {
        expect(
          sanitizeStudentRedirectPath(bad),
          `Expected "${String(bad)}" to fall back to /account/`,
        ).toBe('/account/')
      }
    })
  })

  describe('Student form Zod validation & password policy (min 8 chars, VN phone, lowercase email)', () => {
    it('validates registration form with normalized phone & lowercase email', () => {
      const valid = studentRegisterSchema.safeParse({
        fullName: '  Nguyễn Văn An  ',
        email: '  An.Nguyen@Example.COM ',
        phone: '+84 912 345 678',
        password: 'Password123',
        confirmPassword: 'Password123',
        consentConfirmed: true,
      })
      expect(valid.success).toBe(true)
      if (valid.success) {
        expect(valid.data.fullName).toBe('Nguyễn Văn An')
        expect(valid.data.email).toBe('an.nguyen@example.com')
        expect(valid.data.phone).toBe('0912345678')
      }

      // Rejects password < 8 chars, mismatched confirmPassword, invalid phone, missing consent
      expect(STUDENT_MIN_PASSWORD_LENGTH).toBe(8)
      expect(validateStudentPasswordStrength('1234567').valid).toBe(false)
      expect(validateStudentPasswordStrength('12345678').valid).toBe(true)

      const invalid = studentRegisterSchema.safeParse({
        fullName: 'A',
        email: 'not-an-email',
        phone: '12345',
        password: 'short',
        confirmPassword: '',
        consentConfirmed: false,
      })
      expect(invalid.success).toBe(false)
      if (!invalid.success) {
        const paths = new Set(invalid.error.issues.map((i) => String(i.path[0])))
        expect(paths.has('fullName')).toBe(true)
        expect(paths.has('email')).toBe(true)
        expect(paths.has('phone')).toBe(true)
        expect(paths.has('password')).toBe(true)
        expect(paths.has('confirmPassword')).toBe(true)
        expect(paths.has('consentConfirmed')).toBe(true)
      }

      const mismatch = studentRegisterSchema.safeParse({
        fullName: 'Nguyễn Văn An',
        email: 'an@example.com',
        phone: '0912345678',
        password: 'Password123',
        confirmPassword: 'Password999',
        consentConfirmed: true,
      })
      expect(mismatch.success).toBe(false)
      if (!mismatch.success) {
        expect(mismatch.error.issues[0]?.path).toEqual(['confirmPassword'])
      }
    })

    it('validates login, profile update, and password change schemas', () => {
      const loginOk = studentLoginSchema.safeParse({
        email: '  USER@BAY.VN ',
        password: 'any-password',
      })
      expect(loginOk.success).toBe(true)
      if (loginOk.success) {
        expect(loginOk.data.email).toBe('user@bay.vn')
      }
      expect(GENERIC_LOGIN_ERROR_MESSAGE).toBe('Email hoặc mật khẩu không đúng.')

      const profileOk = studentProfileUpdateSchema.safeParse({
        fullName: 'Lê Minh Khôi',
        phone: '0987-654-321',
      })
      expect(profileOk.success).toBe(true)
      if (profileOk.success) {
        expect(profileOk.data.phone).toBe('0987654321')
      }

      const pwdMismatch = studentPasswordChangeSchema.safeParse({
        currentPassword: 'oldPassword1',
        newPassword: 'newPassword1',
        confirmNewPassword: 'newPassword2',
      })
      expect(pwdMismatch.success).toBe(false)

      const pwdShort = studentPasswordChangeSchema.safeParse({
        currentPassword: 'oldPassword1',
        newPassword: '1234567',
        confirmNewPassword: '1234567',
      })
      expect(pwdShort.success).toBe(false)

      expect(normalizeStudentEmail('  Test@Bay.COM ')).toBe('test@bay.com')
      expect(formatStudentShortName('Nguyễn Văn An')).toBe('Văn An')
      expect(formatStudentShortName('An')).toBe('An')
      expect(formatStudentShortName('   ')).toBe('Tài khoản')
    })
  })

  describe('Students collection config, cookie separation & cache bypass', () => {
    it('configures Students auth with lockouts, admin group "Học viên & Đăng ký", and required columns', () => {
      expect(Students.slug).toBe('students')
      expect(Students.admin?.group).toBe(ADMIN_GROUPS.STUDENTS)
      expect(Students.admin?.group).toBe('Học viên & Đăng ký')
      expect(Students.admin?.defaultColumns).toEqual([
        'fullName',
        'email',
        'phone',
        'authProvider',
        'emailVerified',
        'createdAt',
      ])

      expect(typeof Students.auth).toBe('object')
      if (typeof Students.auth === 'object' && Students.auth !== null) {
        expect(Students.auth.maxLoginAttempts).toBe(5)
        expect(Students.auth.lockTime).toBe(15 * 60 * 1000)
      }

      // Dedicated student cookie distinct from Payload admin cookie (`payload-token`)
      expect(STUDENT_COOKIE_NAME).toBe('bay-student-token')
      expect(STUDENT_COOKIE_NAME).not.toBe('payload-token')

      // Student auth cookie bypasses public CDN cache on index pages
      const reqWithStudentCookie = new NextRequest('https://bayacademy.com.vn/', {
        headers: { cookie: `${STUDENT_COOKIE_NAME}=signed-jwt` },
      })
      expect(resolveProxyPublicCacheControl(reqWithStudentCookie)).toBeNull()
    })

    it('restricts sensitive fields on Students (emailVerified, active, authProvider, consentAt) to admin update only', () => {
      const findField = (fields: Field[], name: string) =>
        fields.find((f) => 'name' in f && f.name === name)

      for (const restricted of ['emailVerified', 'active', 'authProvider', 'consentAt']) {
        const field = findField(Students.fields, restricted)
        expect(field, `Students.${restricted} must exist`).toBeDefined()
        const updateAccess = field && 'access' in field ? field.access?.update : undefined
        expect(updateAccess, `Students.${restricted} must enforce field update access`).toBeTypeOf(
          'function',
        )
        expect(
          updateAccess?.({
            req: { user: adminUser } as unknown as PayloadRequest,
          } as FieldAccessArgs),
        ).toBe(true)
        expect(
          updateAccess?.({
            req: { user: studentA } as unknown as PayloadRequest,
          } as FieldAccessArgs),
        ).toBe(false)
        expect(
          updateAccess?.({
            req: { user: consultantUser } as unknown as PayloadRequest,
          } as FieldAccessArgs),
        ).toBe(false)
      }
    })
  })

  describe('Access control for students, registrations, contact-requests & admin panel', () => {
    it('completely blocks students from /admin and staff predicates', () => {
      expect(isStudentUser(studentA)).toBe(true)
      expect(isStudentUser(inactiveStudent)).toBe(false)
      expect(isStudentUser(adminUser)).toBe(false)
      expect(isStudentUser(null)).toBe(false)

      expect(isStaffUser(studentA)).toBe(false)
      expect(isAdminUser(studentA)).toBe(false)
      expect(canAccessAdmin({ req: { user: studentA } as unknown as PayloadRequest })).toBe(false)
      expect(studentAccess.admin({ req: { user: studentA } as unknown as PayloadRequest })).toBe(
        false,
      )
      expect(studentAccess.admin({ req: { user: adminUser } as unknown as PayloadRequest })).toBe(
        false,
      )
    })

    it('enforces studentAccess: self read/update only, staff/admin read all, admin-only delete', () => {
      expect(studentAccess.read(makeArgs(adminUser))).toBe(true)
      expect(studentAccess.read(makeArgs(consultantUser))).toBe(true)
      expect(studentAccess.read(makeArgs(editorUser))).toBe(true)
      expect(studentAccess.read(makeArgs(studentA))).toEqual({ id: { equals: 101 } })
      expect(studentAccess.read(makeArgs(inactiveStudent))).toBe(false)
      expect(studentAccess.read(makeArgs(null))).toBe(false)

      expect(studentAccess.update(makeArgs(adminUser))).toBe(true)
      expect(studentAccess.update(makeArgs(studentA))).toEqual({ id: { equals: 101 } })
      expect(studentAccess.update(makeArgs(consultantUser))).toBe(false)
      expect(studentAccess.update(makeArgs(editorUser))).toBe(false)
      expect(studentAccess.update(makeArgs(null))).toBe(false)

      expect(studentAccess.create(makeArgs(adminUser))).toBe(true)
      expect(studentAccess.create(makeArgs(studentA))).toBe(false)
      expect(studentAccess.create(makeArgs(null))).toBe(false)

      expect(studentAccess.delete(makeArgs(adminUser))).toBe(true)
      expect(studentAccess.delete(makeArgs(consultantUser))).toBe(false)
      expect(studentAccess.delete(makeArgs(editorUser))).toBe(false)
      expect(studentAccess.delete(makeArgs(studentA))).toBe(false)
      expect(studentAccess.delete(makeArgs(null))).toBe(false)
    })

    it('scopes registrations read for students strictly to student === self.id while denying writes and contact-requests', () => {
      expect(canAccessRegistration(makeArgs(studentA))).toEqual({ student: { equals: 101 } })
      expect(registrationAccess.read(makeArgs(studentA))).toEqual({ student: { equals: 101 } })
      expect(registrationAccess.read(makeArgs(inactiveStudent))).toBe(false)
      expect(registrationAccess.create(makeArgs(studentA))).toBe(false)
      expect(canEditRegistration(makeArgs(studentA))).toBe(false)
      expect(registrationAccess.delete(makeArgs(studentA))).toBe(false)

      // Students must NEVER read contact-requests
      expect(canAccessContactRequest(makeArgs(studentA))).toBe(false)
      expect(contactRequestAccess.read(makeArgs(studentA))).toBe(false)
      expect(contactRequestAccess.read(makeArgs(adminUser))).toBe(true)
      expect(contactRequestAccess.read(makeArgs(consultantUser))).toEqual({
        or: [{ assignedTo: { equals: 2 } }, { assignedTo: { exists: false } }],
      })

      // Registrations has `student` relationship editable only by admin/consultant, and internal fields hidden from students
      const studentRelField = Registrations.fields.find((f) => 'name' in f && f.name === 'student')
      expect(studentRelField).toBeDefined()
      const internalNoteField = Registrations.fields.find(
        (f) => 'name' in f && f.name === 'internalNote',
      )
      expect(internalNoteField).toBeDefined()
      const internalRead =
        internalNoteField && 'access' in internalNoteField
          ? internalNoteField.access?.read
          : undefined
      expect(internalRead).toBeTypeOf('function')
      expect(
        internalRead?.({ req: { user: studentA } as unknown as PayloadRequest } as FieldAccessArgs),
      ).toBe(false)
      expect(
        internalRead?.({
          req: { user: consultantUser } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(true)
    })
  })

  describe('JWT cookie verifier, strategy isolation, proxy noindex/no-store & rate limits', () => {
    function signMockJwt(
      header: Record<string, unknown>,
      body: Record<string, unknown>,
      secret: string,
    ): string {
      const h = Buffer.from(JSON.stringify(header)).toString('base64url')
      const p = Buffer.from(JSON.stringify(body)).toString('base64url')
      const sig = crypto
        .createHmac('sha256', Buffer.from(secret, 'utf8'))
        .update(`${h}.${p}`)
        .digest('base64url')
      return `${h}.${p}.${sig}`
    }

    it('verifies only valid HS256 students tokens and rejects admin/expired/tampered tokens', () => {
      const secret = 'unit-test-secret-key-32-characters!'
      const nowSec = 1_800_000_000

      const validToken = signMockJwt(
        { alg: 'HS256', authVersion: 1, typ: 'JWT' },
        { id: 42, collection: 'students', sid: 'sess-1', exp: nowSec + 3600 },
        secret,
      )
      expect(verifyStudentJwtSignature(validToken, secret, nowSec)).toEqual({
        id: 42,
        collection: 'students',
        sid: 'sess-1',
        exp: nowSec + 3600,
      })

      // Admin token (`collection: 'users'`) must NEVER pass student verifier
      const adminToken = signMockJwt(
        { alg: 'HS256', authVersion: 1, typ: 'JWT' },
        { id: 1, collection: 'users', sid: 'admin-1', exp: nowSec + 3600 },
        secret,
      )
      expect(verifyStudentJwtSignature(adminToken, secret, nowSec)).toBeNull()

      // Expired token rejected
      const expiredToken = signMockJwt(
        { alg: 'HS256', authVersion: 1, typ: 'JWT' },
        { id: 42, collection: 'students', sid: 'sess-1', exp: nowSec - 10 },
        secret,
      )
      expect(verifyStudentJwtSignature(expiredToken, secret, nowSec)).toBeNull()

      // Wrong secret rejected
      expect(verifyStudentJwtSignature(validToken, 'wrong-secret', nowSec)).toBeNull()
    })

    it('strips hash/salt/sessions from public student profile and yields strategy when admin cookie/Authorization exists', async () => {
      const raw = {
        id: 7,
        fullName: 'Trần Minh',
        email: 'minh@example.com',
        phone: '0912345678',
        emailVerified: false,
        authProvider: 'password',
        consentAt: '2026-12-22T00:00:00.000Z',
        hash: 'super-secret-hash',
        salt: 'super-secret-salt',
        sessions: [{ id: 's1' }],
        loginAttempts: 2,
      }
      const pub = toStudentPublicProfile(raw)
      expect(pub).toEqual({
        id: 7,
        fullName: 'Trần Minh',
        email: 'minh@example.com',
        phone: '0912345678',
        emailVerified: false,
        authProvider: 'password',
        googleLinked: false,
        consentAt: '2026-12-22T00:00:00.000Z',
      })
      expect('hash' in pub).toBe(false)
      expect('salt' in pub).toBe(false)
      expect('sessions' in pub).toBe(false)
      expect('googleSub' in pub).toBe(false)

      const mockPayload = {
        config: { cookiePrefix: 'payload' },
      } as unknown as Payload

      const withAdminCookie = await studentCookieJwtStrategy.authenticate({
        headers: new Headers({
          cookie: `payload-token=admin-jwt; ${STUDENT_COOKIE_NAME}=student-jwt`,
        }),
        payload: mockPayload,
      } as never)
      expect(withAdminCookie).toEqual({ user: null })

      const withAuthHeader = await studentCookieJwtStrategy.authenticate({
        headers: new Headers({
          authorization: 'JWT some-token',
          cookie: `${STUDENT_COOKIE_NAME}=student-jwt`,
        }),
        payload: mockPayload,
      } as never)
      expect(withAuthHeader).toEqual({ user: null })
    })

    it('enforces noindex + no-store headers on /login/, /register/, and /account/ in proxy', async () => {
      const prevSiteEnv = process.env.SITE_ENV
      process.env.SITE_ENV = 'production'
      try {
        for (const pathname of ['/login/', '/register/', '/account/']) {
          const res = await proxy(new NextRequest(`https://bayacademy.com.vn${pathname}`))
          expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
          expect(res.headers.get('Cache-Control')).toBe('no-store, private')
        }
      } finally {
        if (prevSiteEnv === undefined) {
          delete process.env.SITE_ENV
        } else {
          process.env.SITE_ENV = prevSiteEnv
        }
      }
    })

    it('returns 404 when features.accounts is disabled and 429 when rate limit is exceeded', async () => {
      const disabledPayload = {
        findGlobal: vi.fn().mockResolvedValue({ features: { accounts: false } }),
      } as unknown as Payload

      const regOff = await registerStudentCore({
        payload: disabledPayload,
        input: {
          fullName: 'Nguyễn An',
          email: 'an@example.com',
          phone: '0912345678',
          password: 'Password123',
          confirmPassword: 'Password123',
          consentConfirmed: true,
        },
        clientIp: '203.0.113.10',
      })
      expect(regOff.ok).toBe(false)
      expect(regOff.statusCode).toBe(404)

      const loginOff = await loginStudentCore({
        payload: disabledPayload,
        input: { email: 'an@example.com', password: 'Password123' },
        clientIp: '203.0.113.10',
      })
      expect(loginOff.ok).toBe(false)
      expect(loginOff.statusCode).toBe(404)

      // Enabled + rate limited
      const enabledPayload = {
        findGlobal: vi.fn().mockResolvedValue({ features: { accounts: true } }),
        login: vi.fn().mockRejectedValue(new Error('invalid')),
      } as unknown as Payload
      const limiter = new SlidingWindowRateLimiter({ maxRequests: 2, windowMs: 60_000 })

      const first = await loginStudentCore({
        payload: enabledPayload,
        input: { email: 'missing@example.com', password: 'WrongPassword1' },
        clientIp: '203.0.113.11',
        ipRateLimiter: limiter,
      })
      expect(first.ok).toBe(false)
      expect(first.statusCode).toBe(401)
      if (!first.ok) {
        expect(first.error).toBe(GENERIC_LOGIN_ERROR_MESSAGE)
      }

      const second = await loginStudentCore({
        payload: enabledPayload,
        input: { email: 'missing@example.com', password: 'WrongPassword2' },
        clientIp: '203.0.113.11',
        ipRateLimiter: limiter,
      })
      expect(second.statusCode).toBe(401)

      const third = await loginStudentCore({
        payload: enabledPayload,
        input: { email: 'missing@example.com', password: 'WrongPassword3' },
        clientIp: '203.0.113.11',
        ipRateLimiter: limiter,
      })
      expect(third.ok).toBe(false)
      expect(third.statusCode).toBe(429)
    })
  })
})
