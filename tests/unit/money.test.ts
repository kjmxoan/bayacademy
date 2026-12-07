import { describe, expect, it } from 'vitest'

import { assertValidVnd, formatFromVnd, formatVnd, isValidVnd, parseVndInput } from '@/lib/money'

describe('E0-06 — src/lib/money.ts (integer VND validation & formatting)', () => {
  it('formats non-negative integer VND with dot thousand separators and ₫ symbol', () => {
    expect(formatVnd(0)).toBe('0 ₫')
    expect(formatVnd(-0)).toBe('0 ₫')
    expect(formatVnd(500)).toBe('500 ₫')
    expect(formatVnd(1500000)).toBe('1.500.000 ₫')
    expect(formatVnd(7500000)).toBe('7.500.000 ₫')
    expect(formatVnd(1250000000)).toBe('1.250.000.000 ₫')
    expect(formatFromVnd(7500000)).toBe('Từ 7.500.000 ₫')
  })

  it('rejects decimal numbers, negative numbers, NaN, Infinity, and unsafe integers', () => {
    const invalidAmounts = [
      -1,
      -1500000,
      -0.5,
      0.1,
      1500.5,
      1.0001,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      Number.MAX_SAFE_INTEGER + 1,
    ]

    for (const amount of invalidAmounts) {
      expect(isValidVnd(amount), `Expected isValidVnd(${String(amount)}) to be false`).toBe(false)
      expect(() => assertValidVnd(amount)).toThrow(RangeError)
      expect(() => formatVnd(amount)).toThrow(RangeError)
    }

    expect(isValidVnd(0)).toBe(true)
    expect(isValidVnd(1500000)).toBe(true)
    expect(isValidVnd('1500000')).toBe(false)
    expect(isValidVnd(null)).toBe(false)
  })

  it('parses formatted VND strings into integer VND and rejects decimals or negatives', () => {
    expect(parseVndInput('0')).toBe(0)
    expect(parseVndInput('1500000')).toBe(1500000)
    expect(parseVndInput('1.500.000')).toBe(1500000)
    expect(parseVndInput('1.500.000 ₫')).toBe(1500000)
    expect(parseVndInput('  7.500.000₫  ')).toBe(7500000)

    expect(() => parseVndInput('')).toThrow(RangeError)
    expect(() => parseVndInput('-1500000')).toThrow(RangeError)
    expect(() => parseVndInput('1.5')).toThrow(RangeError)
    expect(() => parseVndInput('1500,5')).toThrow(RangeError)
    expect(() => parseVndInput('1.50.000')).toThrow(RangeError)
    expect(() => parseVndInput('abc')).toThrow(RangeError)
  })
})
