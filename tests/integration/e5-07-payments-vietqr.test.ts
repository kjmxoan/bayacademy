import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  cancelRegistrationPayment,
  getRegistrationPaymentPanelState,
  recordRegistrationPayment,
  RegistrationPaymentError,
} from '@/lib/registration-payments'
import { RegistrationTransitionError, transitionRegistration } from '@/lib/registration-transition'
import { parseVietQrTlv, verifyVietQrCrc } from '@/lib/vietqr'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-09', '10:00:00')

describe('E5-07 — Ghi khoản thu, VietQR nội bộ & điều kiện HELD -> PAID (BR-REG-08, AC-REG-08, AC-REG-13)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedFixture() {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e5-07@bayacademy.vn',
        name: 'Quản Trị E5-07',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e5-07@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e5-07@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e5-07@bayacademy.vn',
        name: 'Biên Tập E5-07',
        roles: ['editor'],
        active: true,
      }),
    ])

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'hoa-lac-e5-07',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Thanh Toán E5-07',
        slug: 'fpv-thanh-toan-e5-07',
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
        name: 'FPV K07 E5-07',
        course: course.id,
        location: location.id,
        startDate: '2027-02-20T01:00:00.000Z',
        capacity: 6,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const heldRegA = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Nguyễn Minh Thanh Toán',
        phone: '0912345678',
        course: course.id,
        class: cls.id,
        assignedTo: consultantA.id,
        heldAt: FIXED_NOW.toISOString(),
        amountDueVnd: 7_500_000,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    return { admin, consultantA, consultantB, editor, location, course, cls, heldRegA }
  }

  it('AC-REG-08: rejects HELD -> PAID when paid < amountDue with "Còn thiếu X ₫", does NOT auto-transition when full, and confirms HELD -> PAID manually with activity', async () => {
    const { consultantA, heldRegA } = await seedFixture()

    // 1. Record partial payment 5,000,000 / 7,500,000
    const pay1 = await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 5_000_000,
      method: 'bank_transfer',
      paidAt: FIXED_NOW,
      bankRef: 'FT261209001',
      note: 'Đặt cọc đợt 1',
      user: consultantA,
      now: FIXED_NOW,
    })

    expect(pay1.payment.amountVnd).toBe(5_000_000)
    expect(pay1.payment.status).toBe('recorded')
    expect(pay1.activity.kind).toBe('payment')
    expect(pay1.summary).toEqual({
      amountDueVnd: 7_500_000,
      totalPaidVnd: 5_000_000,
      remainingVnd: 2_500_000,
      isSufficientForPaid: false,
      isPaidUnderfunded: false,
    })

    // Attempt HELD -> PAID while 2,500,000 short -> rejected with clear "Còn thiếu 2.500.000 ₫"
    await expect(
      transitionRegistration(payload, {
        registrationId: heldRegA.id,
        to: 'PAID',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationTransitionError &&
        err.code === 'INSUFFICIENT_PAYMENT' &&
        err.statusCode === 400 &&
        err.message.includes('Còn thiếu 2.500.000 ₫'),
    )

    // 2. Record remaining 2,500,000 -> total = 7,500,000, MUST NOT auto-transition to PAID!
    const t2 = new Date(FIXED_NOW.getTime() + 60_000)
    const pay2 = await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 2_500_000,
      method: 'cash',
      paidAt: t2,
      note: 'Thu nốt phần còn lại',
      user: consultantA,
      now: t2,
    })
    expect(pay2.summary).toEqual({
      amountDueVnd: 7_500_000,
      totalPaidVnd: 7_500_000,
      remainingVnd: 0,
      isSufficientForPaid: true,
      isPaidUnderfunded: false,
    })

    const stillHeld = await payload.findByID({
      collection: 'registrations',
      id: heldRegA.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(stillHeld.status).toBe('HELD')

    // 3. Consultant manually confirms HELD -> PAID -> succeeds with paidAt & 1 status_change activity
    const t3 = new Date(FIXED_NOW.getTime() + 120_000)
    const confirmed = await transitionRegistration(payload, {
      registrationId: heldRegA.id,
      to: 'PAID',
      reason: 'Đã đối soát sao kê đủ 7,5 triệu',
      user: consultantA,
      now: t3,
    })
    expect(confirmed.registration.status).toBe('PAID')
    expect(confirmed.registration.paidAt).toBe(t3.toISOString())
    expect(confirmed.activity.kind).toBe('status_change')
    expect(confirmed.activity.fromStatus).toBe('HELD')
    expect(confirmed.activity.toStatus).toBe('PAID')
    expect(confirmed.activity.note).toContain('7.500.000 ₫')

    // 4. Fail-closed check when requireTxDb session is unavailable
    const brokenDbProxy = new Proxy(payload.db, {
      get(target, prop, receiver) {
        if (prop === 'sessions') {
          return {}
        }
        const val = Reflect.get(target, prop, receiver)
        return typeof val === 'function' ? val.bind(target) : val
      },
    })
    const brokenPayload = new Proxy(payload, {
      get(target, prop, receiver) {
        if (prop === 'db') {
          return brokenDbProxy
        }
        const val = Reflect.get(target, prop, receiver)
        return typeof val === 'function' ? val.bind(target) : val
      },
    })

    await expect(
      recordRegistrationPayment(brokenPayload, {
        registrationId: heldRegA.id,
        amountVnd: 100_000,
        method: 'cash',
        user: consultantA,
        now: t3,
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationPaymentError &&
        err.code === 'LOCK_UNAVAILABLE' &&
        err.statusCode === 503,
    )
  })

  it('AC-REG-13 & SiteSettings bank config: hides VietQR with Admin warning when unconfigured; generates local NAPAS VietQR with remaining VND & registration code (zero PII) once configured', async () => {
    const { admin, consultantA, heldRegA } = await seedFixture()

    // 1. Before bank config -> VietQR hidden, Admin sees warning
    const adminUnconfigured = await getRegistrationPaymentPanelState(payload, {
      registrationId: heldRegA.id,
      user: admin,
    })
    expect(adminUnconfigured?.bankConfigured).toBe(false)
    expect(adminUnconfigured?.vietQr).toBeNull()
    expect(adminUnconfigured?.showAdminBankWarning).toBe(true)
    expect(adminUnconfigured?.bankWarningMessage).toContain('Cài đặt hệ thống')

    const consultantUnconfigured = await getRegistrationPaymentPanelState(payload, {
      registrationId: heldRegA.id,
      user: consultantA,
    })
    expect(consultantUnconfigured?.bankConfigured).toBe(false)
    expect(consultantUnconfigured?.vietQr).toBeNull()
    expect(consultantUnconfigured?.showAdminBankWarning).toBe(false)

    // Consultant cannot edit SiteSettings.bank
    await expect(
      payload.updateGlobal({
        slug: 'site-settings',
        data: {
          bank: {
            bankBin: '970436',
            accountNumber: '0123456789',
            accountName: 'CONG TY BAY ACADEMY',
          },
        },
        user: consultantA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // 2. Admin configures bank account in SiteSettings
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        bank: {
          bankBin: '970436',
          accountNumber: '0123456789',
          accountName: 'CONG TY BAY ACADEMY',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    // Record partial payment 5,000,000 -> remaining = 2,500,000
    await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 5_000_000,
      method: 'bank_transfer',
      user: consultantA,
      now: FIXED_NOW,
    })

    // AC-REG-13: HELD ticket shows VietQR with remaining amount (2,500,000) and content = code (zero PII)
    const panelState = await getRegistrationPaymentPanelState(payload, {
      registrationId: heldRegA.id,
      user: consultantA,
    })
    expect(panelState?.bankConfigured).toBe(true)
    expect(panelState?.vietQr).not.toBeNull()
    expect(panelState?.vietQr?.amountVnd).toBe(2_500_000)
    expect(panelState?.vietQr?.amountLabel).toBe('2.500.000 ₫')
    expect(panelState?.vietQr?.transferContent).toBe(heldRegA.code)
    expect(panelState?.vietQr?.dataUrl.startsWith('data:image/png;base64,')).toBe(true)

    const qrPayload = panelState?.vietQr?.payload ?? ''
    expect(verifyVietQrCrc(qrPayload)).toBe(true)
    const parsed = parseVietQrTlv(qrPayload)
    expect(parsed['54']).toBe('2500000')
    expect(parseVietQrTlv(parsed['62'] ?? '')['08']).toBe(heldRegA.code)

    // Privacy invariant: QR payload and Zalo message NEVER include customer name or phone
    expect(qrPayload).not.toContain('0912345678')
    expect(qrPayload).not.toContain('Nguyễn Minh Thanh Toán')
    expect(panelState?.vietQr?.zaloMessage).not.toContain('0912345678')
    expect(panelState?.vietQr?.zaloMessage).not.toContain('Nguyễn Minh Thanh Toán')
    expect(panelState?.vietQr?.zaloMessage).toContain(heldRegA.code)
    expect(panelState?.vietQr?.zaloMessage).toContain('2.500.000 ₫')
  })

  it('excludes cancelled payments from totalPaidVnd, enforces Admin-only cancellation with mandatory reason, and shows warning when cancelling a payment on PAID registration makes it underfunded (without changing status)', async () => {
    const { admin, consultantA, heldRegA } = await seedFixture()

    await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 5_000_000,
      method: 'bank_transfer',
      user: consultantA,
      now: FIXED_NOW,
    })
    const pay2 = await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 2_500_000,
      method: 'bank_transfer',
      user: consultantA,
      now: FIXED_NOW,
    })

    // Consultant cannot cancel payment (403)
    await expect(
      cancelRegistrationPayment(payload, {
        paymentId: pay2.payment.id,
        cancelReason: 'Tư vấn viên tự hủy',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    // Admin cannot cancel with blank reason (400)
    await expect(
      cancelRegistrationPayment(payload, {
        paymentId: pay2.payment.id,
        cancelReason: '   ',
        user: admin,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'REASON_REQUIRED', statusCode: 400 })

    // Admin cancels pay2 on HELD -> total drops to 5,000,000 -> HELD -> PAID blocked!
    const cancelledOnHeld = await cancelRegistrationPayment(payload, {
      paymentId: pay2.payment.id,
      cancelReason: 'Nhập trùng giao dịch ngân hàng',
      user: admin,
      now: FIXED_NOW,
    })
    expect(cancelledOnHeld.payment.status).toBe('cancelled')
    expect(cancelledOnHeld.summary.totalPaidVnd).toBe(5_000_000)
    expect(cancelledOnHeld.summary.remainingVnd).toBe(2_500_000)

    await expect(
      transitionRegistration(payload, {
        registrationId: heldRegA.id,
        to: 'PAID',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_PAYMENT', statusCode: 400 })

    // Record valid 2,500,000 and confirm PAID
    const pay3 = await recordRegistrationPayment(payload, {
      registrationId: heldRegA.id,
      amountVnd: 2_500_000,
      method: 'bank_transfer',
      user: consultantA,
      now: FIXED_NOW,
    })
    await transitionRegistration(payload, {
      registrationId: heldRegA.id,
      to: 'PAID',
      user: consultantA,
      now: FIXED_NOW,
    })

    // Now Admin cancels pay3 on an already-PAID registration -> status STAYS PAID + warning shown!
    const cancelledOnPaid = await cancelRegistrationPayment(payload, {
      paymentId: pay3.payment.id,
      cancelReason: 'Ngân hàng hoàn soát giao dịch lỗi',
      user: admin,
      now: FIXED_NOW,
    })
    expect(cancelledOnPaid.summary.totalPaidVnd).toBe(5_000_000)
    expect(cancelledOnPaid.summary.remainingVnd).toBe(2_500_000)
    expect(cancelledOnPaid.summary.isPaidUnderfunded).toBe(true)
    expect(cancelledOnPaid.underfundedWarning).toContain('2.500.000 ₫')

    const regStillPaid = await payload.findByID({
      collection: 'registrations',
      id: heldRegA.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(regStillPaid.status).toBe('PAID')

    const panelAfterCancel = await getRegistrationPaymentPanelState(payload, {
      registrationId: heldRegA.id,
      user: admin,
    })
    expect(panelAfterCancel?.summary.isPaidUnderfunded).toBe(true)
    expect(panelAfterCancel?.underfundedWarningMessage).toContain('2.500.000 ₫')
  })

  it('forbids consultants from recording payments on another consultant ticket, unassigned ticket, or non-HELD/PAID ticket, and blocks editor/guest', async () => {
    const { admin, consultantA, consultantB, editor, course, cls, heldRegA } = await seedFixture()

    const [unassignedHeld, ownNew] = await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Phiếu Giữ Chỗ Chưa Ai Nhận',
          phone: '0977000001',
          course: course.id,
          class: cls.id,
          heldAt: FIXED_NOW.toISOString(),
          amountDueVnd: 7_500_000,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        data: {
          type: 'class',
          fullName: 'Phiếu Mới Chưa Giữ Chỗ',
          phone: '0977000002',
          course: course.id,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        user: admin,
        overrideAccess: false,
      }),
    ])

    // Consultant B cannot record payment on Consultant A's HELD ticket -> 403 FORBIDDEN
    await expect(
      recordRegistrationPayment(payload, {
        registrationId: heldRegA.id,
        amountVnd: 1_000_000,
        method: 'cash',
        user: consultantB,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    // Consultant A cannot record payment on unassigned HELD ticket -> 403 NOT_ASSIGNED
    await expect(
      recordRegistrationPayment(payload, {
        registrationId: unassignedHeld.id,
        amountVnd: 1_000_000,
        method: 'cash',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'NOT_ASSIGNED', statusCode: 403 })

    // Consultant A cannot record payment on NEW ticket -> 400 STATUS_NOT_ALLOWED
    await expect(
      recordRegistrationPayment(payload, {
        registrationId: ownNew.id,
        amountVnd: 1_000_000,
        method: 'cash',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'STATUS_NOT_ALLOWED', statusCode: 400 })

    // Editor & Guest blocked
    await expect(
      recordRegistrationPayment(payload, {
        registrationId: heldRegA.id,
        amountVnd: 1_000_000,
        method: 'cash',
        user: editor,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN', statusCode: 403 })

    await expect(
      recordRegistrationPayment(payload, {
        registrationId: heldRegA.id,
        amountVnd: 1_000_000,
        method: 'cash',
        user: null,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED', statusCode: 401 })

    expect(
      await getRegistrationPaymentPanelState(payload, {
        registrationId: heldRegA.id,
        user: editor,
      }),
    ).toBeNull()
    expect(
      await getRegistrationPaymentPanelState(payload, {
        registrationId: heldRegA.id,
        user: consultantB,
      }),
    ).toBeNull()
  })
})
