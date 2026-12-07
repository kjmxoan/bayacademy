import { describe, expect, it } from 'vitest'

import {
  isValidVnMobilePhone,
  maskPhone,
  normalizePhone,
  tryNormalizePhone,
  VN_MOBILE_REGEX,
} from '@/lib/phone'

describe('E0-06 — src/lib/phone.ts (Vietnam mobile phone normalization & validation)', () => {
  it('AC-REG-02: normalizes +84 912 345 678 and common VN mobile formats to 0xxxxxxxxx', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678')
    expect(normalizePhone('0912345678')).toBe('0912345678')
    expect(normalizePhone('0912 345 678')).toBe('0912345678')
    expect(normalizePhone('0912-345-678')).toBe('0912345678')
    expect(normalizePhone('0912.345.678')).toBe('0912345678')
    expect(normalizePhone('(+84) 912-345-678')).toBe('0912345678')
    expect(normalizePhone('84912345678')).toBe('0912345678')
    expect(normalizePhone('0084912345678')).toBe('0912345678')

    // All valid Vietnamese mobile prefixes: 03, 05, 07, 08, 09
    for (const sample of ['0321234567', '0561234567', '0701234567', '0811234567', '0981234567']) {
      expect(normalizePhone(sample)).toBe(sample)
      expect(VN_MOBILE_REGEX.test(sample)).toBe(true)
      expect(isValidVnMobilePhone(sample)).toBe(true)
    }
  })

  it('rejects invalid prefixes, landlines, wrong lengths, foreign numbers, and garbage input', () => {
    const invalidInputs = [
      '',
      '   ',
      '091234567', // 9 digits
      '09123456789', // 11 digits
      '+840912345678', // redundant 0 after +84
      '02438551234', // Hanoi landline
      '+84 28 3822 1234', // HCMC landline
      '0123456789', // deprecated 01x prefix
      '0412345678', // invalid prefix
      '0612345678', // invalid prefix
      '+1 415 555 0100', // non-VN country code
      '++84912345678', // duplicate +
      '0912abc678', // letters
    ]

    for (const input of invalidInputs) {
      expect(isValidVnMobilePhone(input), `Expected "${input}" to be invalid`).toBe(false)
      expect(tryNormalizePhone(input)).toBeNull()
      expect(() => normalizePhone(input)).toThrow()
    }
  })

  it('masks phone numbers safely for logs (09xxxxx123) per .agents/rules/security.md', () => {
    expect(maskPhone('0912345123')).toBe('09xxxxx123')
    expect(maskPhone('+84 912 345 123')).toBe('09xxxxx123')
    expect(maskPhone('invalid-phone')).toBe('***')
  })
})
