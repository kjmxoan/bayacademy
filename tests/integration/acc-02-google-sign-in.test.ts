import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  changeStudentPasswordCore,
  loginStudentCore,
  registerStudentCore,
  resetStudentAuthRateLimiters,
} from '@/lib/student-auth'
import { verifyStudentToken } from '@/lib/student-auth-cookie'
import { resolveOrCreateGoogleStudent } from '@/lib/student-google-oauth'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-23', '10:00:00')

async function enableAccountsAndGoogle(): Promise<void> {
  await payload.updateGlobal({
    slug: 'site-settings',
    data: {
      features: {
        store: false,
        onlinePayment: false,
        accounts: true,
        googleLogin: true,
      },
    },
    overrideAccess: true,
  })
}

describe('ACC-02 — Google Sign-In PostgreSQL integration (linking, takeover invalidation & googleSub field access)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetStudentAuthRateLimiters()
    await enableAccountsAndGoogle()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('invalidates old password and old sessions in PostgreSQL when linking Google to an unverified email account', async () => {
    // 1. Attacker registers an unverified account with victim email + password
    const reg = await registerStudentCore({
      payload,
      input: {
        fullName: 'Người Chiếm Trước',
        email: 'victim.acc02@example.com',
        phone: '0912345678',
        password: 'OldPassword123',
        confirmPassword: 'OldPassword123',
        consentConfirmed: true,
      },
      clientIp: '203.0.113.1',
      now: FIXED_NOW,
    })
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    const oldToken = reg.token
    const verifiedBefore = await verifyStudentToken(payload, oldToken)
    expect(verifiedBefore).not.toBeNull()
    expect(verifiedBefore?.emailVerified).toBe(false)

    // 2. Real owner signs in via Google with verified email
    const linked = await resolveOrCreateGoogleStudent({
      payload,
      now: new Date(FIXED_NOW.getTime() + 60_000),
      claims: {
        sub: 'google-sub-victim-001',
        email: 'victim.acc02@example.com',
        emailVerified: true,
        name: 'Chủ Sở Hữu Thật',
      },
    })
    expect(linked.ok).toBe(true)
    if (!linked.ok) return

    expect(linked.securityNotice).toBe(true)
    expect(linked.student.authProvider).toBe('google')
    expect(linked.student.emailVerified).toBe(true)
    expect(linked.student.googleLinked).toBe(true)

    // 3. Old session token MUST be rejected by verifyStudentToken (old sessions wiped)
    const oldTokenAfter = await verifyStudentToken(payload, oldToken)
    expect(oldTokenAfter).toBeNull()

    // 4. New Google session token MUST be accepted
    const newTokenAfter = await verifyStudentToken(payload, linked.token)
    expect(newTokenAfter).not.toBeNull()
    expect(newTokenAfter?.authProvider).toBe('google')
    expect(newTokenAfter?.googleLinked).toBe(true)

    // 5. Old password MUST fail login
    const oldLoginAttempt = await loginStudentCore({
      payload,
      input: {
        email: 'victim.acc02@example.com',
        password: 'OldPassword123',
      },
      clientIp: '203.0.113.2',
      now: new Date(FIXED_NOW.getTime() + 120_000),
    })
    expect(oldLoginAttempt.ok).toBe(false)
    expect(oldLoginAttempt.statusCode).toBe(401)

    // 6. Password change is blocked on server for authProvider='google'
    const pwdChange = await changeStudentPasswordCore({
      payload,
      student: newTokenAfter!,
      input: {
        currentPassword: 'OldPassword123',
        newPassword: 'AnotherPassword123',
        confirmNewPassword: 'AnotherPassword123',
      },
    })
    expect(pwdChange.ok).toBe(false)
    expect(pwdChange.statusCode).toBe(400)

    // 7. Field-level access: googleSub visible ONLY to admin, hidden from student and consultant
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin ACC-02' })
    const consultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Consultant ACC-02',
    })

    const asAdmin = await payload.findByID({
      collection: 'students',
      id: linked.student.id,
      user: admin,
      overrideAccess: false,
    })
    expect((asAdmin as unknown as { googleSub?: string }).googleSub).toBe('google-sub-victim-001')

    const asConsultant = await payload.findByID({
      collection: 'students',
      id: linked.student.id,
      user: consultant,
      overrideAccess: false,
    })
    expect((asConsultant as unknown as { googleSub?: string }).googleSub).toBeUndefined()

    const asSelf = await payload.findByID({
      collection: 'students',
      id: linked.student.id,
      user: newTokenAfter as never,
      overrideAccess: false,
    })
    expect((asSelf as unknown as { googleSub?: string }).googleSub).toBeUndefined()
  })

  it('preserves password and existing sessions when linking Google to an already emailVerified=true account', async () => {
    const reg = await registerStudentCore({
      payload,
      input: {
        fullName: 'Học Viên Đã Xác Thực',
        email: 'verified.acc02@example.com',
        phone: '0987654321',
        password: 'KeepPassword123',
        confirmPassword: 'KeepPassword123',
        consentConfirmed: true,
      },
      clientIp: '203.0.113.3',
      now: FIXED_NOW,
    })
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    await payload.update({
      collection: 'students',
      id: reg.student.id,
      data: { emailVerified: true },
      overrideAccess: true,
    })

    const linked = await resolveOrCreateGoogleStudent({
      payload,
      now: new Date(FIXED_NOW.getTime() + 60_000),
      claims: {
        sub: 'google-sub-verified-002',
        email: 'verified.acc02@example.com',
        emailVerified: true,
        name: 'Học Viên Google',
      },
    })
    expect(linked.ok).toBe(true)
    if (!linked.ok) return

    expect(linked.securityNotice).toBe(false)
    expect(linked.student.authProvider).toBe('password')
    expect(linked.student.googleLinked).toBe(true)

    // Both old session AND old password still work
    expect(await verifyStudentToken(payload, reg.token)).not.toBeNull()
    const passwordLogin = await loginStudentCore({
      payload,
      input: { email: 'verified.acc02@example.com', password: 'KeepPassword123' },
      clientIp: '203.0.113.4',
      now: new Date(FIXED_NOW.getTime() + 120_000),
    })
    expect(passwordLogin.ok).toBe(true)
  })
})
