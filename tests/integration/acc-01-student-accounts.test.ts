import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { MIN_FORM_FILL_MS } from '@/domain/registration'
import { GENERIC_LOGIN_ERROR_MESSAGE, STUDENT_COOKIE_NAME } from '@/domain/student/shared'
import {
  resetRegistrationIpRateLimiter,
  submitPublicRegistrationCore,
} from '@/lib/registration-submission'
import {
  changeStudentPasswordCore,
  loadStudentRegistrations,
  loginStudentCore,
  registerStudentCore,
  resetStudentAuthRateLimiters,
  revokeStudentSessionFromHeaders,
  updateStudentProfileCore,
} from '@/lib/student-auth'
import { verifyStudentToken } from '@/lib/student-auth-cookie'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-22', '10:00:00')

async function setAccountsFeature(enabled: boolean): Promise<void> {
  await payload.updateGlobal({
    slug: 'site-settings',
    data: {
      features: {
        store: false,
        onlinePayment: false,
        accounts: enabled,
      },
    },
    overrideAccess: true,
  })
}

async function seedCourseAndClass() {
  const admin = await createUser(payload, { roles: ['admin'], name: 'Admin ACC-01' })
  const consultant = await createUser(payload, {
    roles: ['consultant'],
    name: 'Consultant ACC-01',
  })
  const editor = await createUser(payload, { roles: ['editor'], name: 'Editor ACC-01' })

  const location = await payload.create({
    collection: 'locations',
    data: { name: 'Sân bay Hòa Lạc', slug: 'hoa-lac', city: 'Hà Nội', active: true },
    user: admin,
    overrideAccess: false,
  })

  const course = await payload.create({
    collection: 'courses',
    data: {
      title: 'Khóa FPV ACC-01',
      slug: 'fpv-acc-01',
      acceptsWaitlist: true,
      availableLocations: [location.id],
      _status: 'published',
    },
    user: admin,
    overrideAccess: false,
  })

  const cls = await payload.create({
    collection: 'classes',
    data: {
      name: 'FPV ACC-01 · K01',
      course: course.id,
      location: location.id,
      startDate: '2027-02-15T01:00:00.000Z',
      capacity: 12,
      priceVnd: 7_500_000,
      _status: 'published',
    },
    user: admin,
    overrideAccess: false,
  })

  return { admin, consultant, editor, location, course, cls }
}

describe('ACC-01 — Student accounts, isolation, anti-snooping auto-link & access control (PostgreSQL)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
    resetStudentAuthRateLimiters()
    resetRegistrationIpRateLimiter()
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('registers, logs in, verifies dedicated JWT, blocks inactive accounts & enforces feature flag', async () => {
    // Flag OFF -> 404
    await setAccountsFeature(false)
    const blockedReg = await registerStudentCore({
      payload,
      input: {
        fullName: 'Nguyễn Văn An',
        email: 'an@example.com',
        phone: '0912345678',
        password: 'Password123',
        confirmPassword: 'Password123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.1',
      now: FIXED_NOW,
    })
    expect(blockedReg.ok).toBe(false)
    expect(blockedReg.statusCode).toBe(404)

    // Flag ON -> register normalizes email + phone, defaults emailVerified=false, active=true, authProvider=password
    await setAccountsFeature(true)
    const reg = await registerStudentCore({
      payload,
      input: {
        fullName: '  Nguyễn Văn An  ',
        email: '  An.Nguyen@Example.COM ',
        phone: '+84 912 345 678',
        password: 'Password123',
        confirmPassword: 'Password123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.2',
      now: FIXED_NOW,
    })
    expect(reg.ok).toBe(true)
    if (!reg.ok) return

    expect(reg.statusCode).toBe(201)
    expect(reg.student.fullName).toBe('Nguyễn Văn An')
    expect(reg.student.email).toBe('an.nguyen@example.com')
    expect(reg.student.phone).toBe('0912345678')
    expect(reg.student.emailVerified).toBe(false)
    expect(reg.student.authProvider).toBe('password')
    expect(reg.student.consentAt).toBeTruthy()

    const verified = await verifyStudentToken(payload, reg.token)
    expect(verified).not.toBeNull()
    expect(verified?.id).toBe(reg.student.id)
    expect(verified?.collection).toBe('students')

    // Duplicate email -> 409
    const dup = await registerStudentCore({
      payload,
      input: {
        fullName: 'Người Khác',
        email: 'an.nguyen@example.com',
        phone: '0987654321',
        password: 'Password456',
        confirmPassword: 'Password456',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.3',
      now: FIXED_NOW,
    })
    expect(dup.ok).toBe(false)
    expect(dup.statusCode).toBe(409)

    // Wrong password & unknown email BOTH return identical generic Vietnamese error
    const wrongPwd = await loginStudentCore({
      payload,
      input: { email: 'an.nguyen@example.com', password: 'WrongPassword99' },
      clientIp: '198.51.100.4',
      now: FIXED_NOW,
    })
    const unknownEmail = await loginStudentCore({
      payload,
      input: { email: 'nobody@example.com', password: 'WrongPassword99' },
      clientIp: '198.51.100.5',
      now: FIXED_NOW,
    })
    expect(wrongPwd.ok).toBe(false)
    expect(unknownEmail.ok).toBe(false)
    if (!wrongPwd.ok && !unknownEmail.ok) {
      expect(wrongPwd.error).toBe(GENERIC_LOGIN_ERROR_MESSAGE)
      expect(unknownEmail.error).toBe(GENERIC_LOGIN_ERROR_MESSAGE)
    }

    // Logout revokes session so old JWT is immediately invalid
    await revokeStudentSessionFromHeaders(
      payload,
      new Headers({ cookie: `${STUDENT_COOKIE_NAME}=${encodeURIComponent(reg.token)}` }),
    )
    expect(await verifyStudentToken(payload, reg.token)).toBeNull()

    // Admin deactivates account -> login denied with generic error
    await payload.update({
      collection: 'students',
      id: reg.student.id,
      data: { active: false },
      overrideAccess: true,
    })
    const inactiveLogin = await loginStudentCore({
      payload,
      input: { email: 'an.nguyen@example.com', password: 'Password123' },
      clientIp: '198.51.100.6',
      now: FIXED_NOW,
    })
    expect(inactiveLogin.ok).toBe(false)
    expect(inactiveLogin.statusCode).toBe(401)
  })

  it('enforces student self-only access, blocks sensitive field escalation, and isolates Student A vs Student B', async () => {
    const { admin, consultant, editor } = await seedCourseAndClass()
    await setAccountsFeature(true)

    const regA = await registerStudentCore({
      payload,
      input: {
        fullName: 'Học Viên A',
        email: 'student.a@example.com',
        phone: '0911111111',
        password: 'PasswordA123',
        confirmPassword: 'PasswordA123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.10',
      now: FIXED_NOW,
    })
    const regB = await registerStudentCore({
      payload,
      input: {
        fullName: 'Học Viên B',
        email: 'student.b@example.com',
        phone: '0922222222',
        password: 'PasswordB123',
        confirmPassword: 'PasswordB123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.11',
      now: FIXED_NOW,
    })
    expect(regA.ok && regB.ok).toBe(true)
    if (!regA.ok || !regB.ok) return

    const authA = await verifyStudentToken(payload, regA.token)
    const authB = await verifyStudentToken(payload, regB.token)
    expect(authA && authB).toBeTruthy()
    if (!authA || !authB) return

    // Student A can read ONLY self
    const listAsA = await payload.find({
      collection: 'students',
      user: authA as never,
      overrideAccess: false,
    })
    expect(listAsA.totalDocs).toBe(1)
    expect(listAsA.docs[0]?.id).toBe(authA.id)

    // Student A cannot read or update Student B
    await expect(
      payload.findByID({
        collection: 'students',
        id: authB.id,
        user: authA as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'students',
        id: authB.id,
        data: { fullName: 'Hacked B' },
        user: authA as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Student A can update own fullName & phone, but CANNOT escalate emailVerified/active/authProvider
    const updatedSelf = await payload.update({
      collection: 'students',
      id: authA.id,
      data: {
        fullName: 'Học Viên A Đã Sửa',
        phone: '0911111199',
        emailVerified: true,
        active: false,
        authProvider: 'google',
      },
      user: authA as never,
      overrideAccess: false,
    })
    expect(updatedSelf.fullName).toBe('Học Viên A Đã Sửa')
    expect(updatedSelf.phone).toBe('0911111199')
    expect(updatedSelf.emailVerified).toBe(false)
    expect(updatedSelf.active).toBe(true)
    expect(updatedSelf.authProvider).toBe('password')

    // Student A cannot self-mutate email
    await expect(
      payload.update({
        collection: 'students',
        id: authA.id,
        data: { email: 'spoofed@example.com' },
        user: authA as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Profile update & password change helpers
    const profRes = await updateStudentProfileCore({
      payload,
      student: authA,
      input: { fullName: 'Nguyễn Hoàng Anh', phone: '0911 222 333' },
    })
    expect(profRes.ok).toBe(true)
    if (profRes.ok) {
      expect(profRes.student.phone).toBe('0911222333')
    }

    const wrongChange = await changeStudentPasswordCore({
      payload,
      student: authA,
      input: {
        currentPassword: 'WrongCurrent1',
        newPassword: 'NewPassword123',
        confirmNewPassword: 'NewPassword123',
      },
    })
    expect(wrongChange.ok).toBe(false)

    const okChange = await changeStudentPasswordCore({
      payload,
      student: authA,
      input: {
        currentPassword: 'PasswordA123',
        newPassword: 'NewPassword123',
        confirmNewPassword: 'NewPassword123',
      },
    })
    expect(okChange.ok).toBe(true)

    const loginNew = await loginStudentCore({
      payload,
      input: { email: 'student.a@example.com', password: 'NewPassword123' },
      clientIp: '198.51.100.12',
      now: FIXED_NOW,
    })
    expect(loginNew.ok).toBe(true)

    // Staff read all; consultant/editor cannot delete; only admin deletes
    for (const staff of [consultant, editor]) {
      const staffRead = await payload.find({
        collection: 'students',
        user: staff,
        overrideAccess: false,
      })
      expect(staffRead.totalDocs).toBe(2)

      await expect(
        payload.delete({
          collection: 'students',
          id: authB.id,
          user: staff,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    await payload.delete({
      collection: 'students',
      id: authB.id,
      user: admin,
      overrideAccess: false,
    })
    const afterAdminDelete = await payload.find({
      collection: 'students',
      user: admin,
      overrideAccess: false,
    })
    expect(afterAdminDelete.totalDocs).toBe(1)
  })

  it('auto-links new registration for signed-in student, NEVER backfills old registrations by phone/email, and isolates registrations + internal CRM fields', async () => {
    const { admin, course, cls } = await seedCourseAndClass()
    await setAccountsFeature(true)

    const regA = await registerStudentCore({
      payload,
      input: {
        fullName: 'Học Viên A',
        email: 'a.courses@example.com',
        phone: '0933333333',
        password: 'PasswordA123',
        confirmPassword: 'PasswordA123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.20',
      now: FIXED_NOW,
    })
    const regB = await registerStudentCore({
      payload,
      input: {
        fullName: 'Học Viên B',
        email: 'b.courses@example.com',
        phone: '0944444444',
        password: 'PasswordB123',
        confirmPassword: 'PasswordB123',
        consentConfirmed: true,
      },
      clientIp: '198.51.100.21',
      now: FIXED_NOW,
    })
    expect(regA.ok && regB.ok).toBe(true)
    if (!regA.ok || !regB.ok) return

    const authA = await verifyStudentToken(payload, regA.token)
    const authB = await verifyStudentToken(payload, regB.token)
    if (!authA || !authB) return

    // 1. Pre-existing unlinked registration with Student A's phone & email (created BEFORE/WITHOUT login)
    const oldUnlinked = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Cũ Trùng SĐT',
        phone: '0933333333',
        email: 'a.courses@example.com',
        course: course.id,
        class: cls.id,
        source: 'web',
        consentConfirmed: true,
        consentAt: FIXED_NOW.toISOString(),
        internalNote: 'Ghi chú nội bộ nhạy cảm tuyệt mật',
      } as never,
      overrideAccess: true,
    })
    expect(oldUnlinked.student).toBeFalsy()

    // Student A submits again with same phone & course -> dedupe path MUST NOT auto-link old registration!
    const dedupeSubmit = await submitPublicRegistrationCore({
      payload,
      input: {
        type: 'class',
        courseId: course.id,
        classId: cls.id,
        fullName: 'Học Viên A',
        phone: '0933333333',
        email: 'a.courses@example.com',
        consentConfirmed: true,
        honeypot: '',
        startedAt: FIXED_NOW.getTime() - MIN_FORM_FILL_MS - 1000,
      },
      clientIp: '198.51.100.22',
      authenticatedStudentId: authA.id,
      now: FIXED_NOW,
    })
    expect(dedupeSubmit.ok).toBe(true)

    const reloadedOld = await payload.findByID({
      collection: 'registrations',
      id: oldUnlinked.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(reloadedOld.student).toBeFalsy()

    // Student A still sees 0 registrations because old ticket was NOT auto-backfilled!
    expect(await loadStudentRegistrations(payload, authA)).toHaveLength(0)

    // 2. Signed-in Student B submits a brand-new registration -> auto-links student = authB.id
    const newSubmitB = await submitPublicRegistrationCore({
      payload,
      input: {
        type: 'class',
        courseId: course.id,
        classId: cls.id,
        fullName: 'Học Viên B',
        phone: '0944444444',
        email: 'b.courses@example.com',
        consentConfirmed: true,
        honeypot: '',
        startedAt: FIXED_NOW.getTime() - MIN_FORM_FILL_MS - 1000,
      },
      clientIp: '198.51.100.23',
      authenticatedStudentId: authB.id,
      now: FIXED_NOW,
    })
    expect(newSubmitB.ok).toBe(true)
    if (!newSubmitB.ok) return

    const createdRegBRes = await payload.find({
      collection: 'registrations',
      where: { code: { equals: newSubmitB.code } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
    })
    const createdRegBId = createdRegBRes.docs[0]?.id
    expect(createdRegBId).toBeTruthy()
    if (!createdRegBId) return

    // Admin adds internalNote to Student B's registration
    await payload.update({
      collection: 'registrations',
      id: createdRegBId,
      data: { internalNote: 'Nhạy cảm CRM nội bộ' },
      user: admin,
      overrideAccess: false,
    })

    // Student B sees own registration, and internal CRM fields are stripped
    const regsForB = await loadStudentRegistrations(payload, authB)
    expect(regsForB).toHaveLength(1)
    expect(regsForB[0]?.code).toBe(newSubmitB.code)
    expect(regsForB[0]?.courseTitle).toBe('Khóa FPV ACC-01')

    const rawFindForB = await payload.find({
      collection: 'registrations',
      user: authB as never,
      overrideAccess: false,
    })
    expect(rawFindForB.totalDocs).toBe(1)
    expect(rawFindForB.docs[0]?.internalNote).toBeUndefined()
    expect(rawFindForB.docs[0]?.assignedTo).toBeUndefined()

    // Student A sees ZERO of Student B's registrations!
    const rawFindForA = await payload.find({
      collection: 'registrations',
      user: authA as never,
      overrideAccess: false,
    })
    expect(rawFindForA.totalDocs).toBe(0)

    // Student A cannot read contact-requests
    await expect(
      payload.find({
        collection: 'contact-requests',
        user: authA as never,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})
