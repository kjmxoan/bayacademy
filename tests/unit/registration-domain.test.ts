import { describe, expect, it } from 'vitest'

import {
  ACTIVITY_KINDS,
  buildResubmitActivityNote,
  computeDedupeLockKeys,
  generateRegistrationCode,
  isValidPreferredMonth,
  isValidRegistrationCode,
  OPEN_REGISTRATION_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PREFERRED_SLOTS,
  REGISTRATION_CODE_ALPHABET,
  REGISTRATION_SOURCES,
  REGISTRATION_STATUSES,
  REGISTRATION_TYPES,
  validatePaymentAmountVnd,
  validatePaymentCancellation,
  validateRegistrationFullName,
  validateRegistrationNote,
} from '@/domain/registration'

describe('E5-01 — Registration, Activity & Payment domain constants, code generator, and validators', () => {
  it('defines exact enum values aligned with docs/02 and docs/03', () => {
    expect(REGISTRATION_STATUSES).toEqual([
      'NEW',
      'CONTACTED',
      'WAITING',
      'HELD',
      'PAID',
      'COMPLETED',
      'CANCELLED',
    ])
    expect(REGISTRATION_TYPES).toEqual(['class', 'waitlist', 'early_bird'])
    expect(REGISTRATION_SOURCES).toEqual([
      'web',
      'phone',
      'zalo',
      'facebook',
      'manual',
      'walk_in',
      'other',
    ])
    expect(PREFERRED_SLOTS).toEqual(['weekend', 'weekday', 'flexible'])
    expect(ACTIVITY_KINDS).toEqual([
      'status_change',
      'call',
      'note',
      'resubmit',
      'assign',
      'payment',
    ])
    expect(PAYMENT_METHODS).toEqual(['bank_transfer', 'cash'])
    expect(PAYMENT_STATUSES).toEqual(['recorded', 'cancelled'])
  })

  it('BR-REG-03: generates BAY-YYMM-XXXX codes in VN timezone excluding ambiguous O, 0, I, 1', () => {
    expect(REGISTRATION_CODE_ALPHABET).not.toMatch(/[O0I1]/)

    // 2026-12-31T18:00:00Z is 2027-01-01 01:00 in Asia/Ho_Chi_Minh -> YYMM must be 2701
    const code = generateRegistrationCode('2026-12-31T18:00:00.000Z', () => 0)
    expect(code).toBe('BAY-2701-AAAA')
    expect(isValidRegistrationCode(code)).toBe(true)

    expect(isValidRegistrationCode('BAY-2612-M2A3')).toBe(true)
    expect(isValidRegistrationCode('BAY-2612-0O1I')).toBe(false)
    expect(isValidRegistrationCode('INVALID-CODE')).toBe(false)

    // Default crypto.randomInt generator produces valid, non-ambiguous codes
    const generated = new Set<string>()
    for (let i = 0; i < 30; i += 1) {
      const sample = generateRegistrationCode('2026-12-08T10:00:00.000Z')
      expect(sample).toMatch(/^BAY-2612-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/)
      generated.add(sample)
    }
    expect(generated.size).toBeGreaterThan(20)
  })

  it('BR-REG-02: defines open dedupe statuses, builds PII-free resubmit note, and hashes deterministic advisory lock keys', () => {
    expect(OPEN_REGISTRATION_STATUSES).toEqual(['NEW', 'CONTACTED', 'WAITING', 'HELD'])

    const note = buildResubmitActivityNote({
      type: 'waitlist',
      className: 'FPV Cinematic · K09',
      preferredLocationName: 'Cơ sở TP.HCM',
      preferredMonth: '2027-02',
      preferredSlot: 'weekend',
      note: 'Muốn học cuối tuần sớm nhất',
    })
    expect(note).toContain('Khách gửi lại')
    expect(note).toContain('FPV Cinematic · K09')
    expect(note).toContain('Cơ sở TP.HCM')
    expect(note).toContain('2027-02')
    expect(note).toContain('Cuối tuần')
    expect(note).toContain('Muốn học cuối tuần sớm nhất')

    const lockA1 = computeDedupeLockKeys('0912345678', 10)
    const lockA2 = computeDedupeLockKeys('0912345678', 10)
    const lockB = computeDedupeLockKeys('0912345678', 11)
    expect(lockA1).toEqual(lockA2)
    expect(lockA1).not.toEqual(lockB)
    expect(Number.isInteger(lockA1[0])).toBe(true)
    expect(Number.isInteger(lockA1[1])).toBe(true)
  })

  it('validates fullName, note, preferredMonth, payment amountVnd, and payment cancellation reason', () => {
    expect(validateRegistrationFullName('A')).toBeTypeOf('string')
    expect(validateRegistrationFullName('Nguyễn Minh An')).toBe(true)
    expect(validateRegistrationFullName('A'.repeat(81))).toBeTypeOf('string')

    expect(validateRegistrationNote(undefined)).toBe(true)
    expect(validateRegistrationNote('Ghi chú ngắn gọn')).toBe(true)
    expect(validateRegistrationNote('X'.repeat(1001))).toBeTypeOf('string')

    expect(isValidPreferredMonth('2027-01')).toBe(true)
    expect(isValidPreferredMonth('2027-12')).toBe(true)
    expect(isValidPreferredMonth('2027-13')).toBe(false)
    expect(isValidPreferredMonth('27-01')).toBe(false)

    expect(validatePaymentAmountVnd(1_500_000)).toBe(true)
    expect(validatePaymentAmountVnd(0)).toBeTypeOf('string')
    expect(validatePaymentAmountVnd(-500_000)).toBeTypeOf('string')
    expect(validatePaymentAmountVnd(1_500_000.5)).toBeTypeOf('string')

    expect(validatePaymentCancellation({ status: 'recorded', cancelReason: '' })).toBe(true)
    expect(validatePaymentCancellation({ status: 'cancelled', cancelReason: '' })).toBeTypeOf(
      'string',
    )
    expect(
      validatePaymentCancellation({
        status: 'cancelled',
        cancelReason: 'Nhập nhầm số tiền giao dịch',
      }),
    ).toBe(true)
  })
})
