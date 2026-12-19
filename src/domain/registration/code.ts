import 'server-only'

import { randomInt } from 'node:crypto'

import { type DateInput, getVnDateParts } from '@/lib/time'

/**
 * BR-REG-03: 32 unambiguous uppercase alphanumeric characters (excludes O, 0, I, 1).
 */
export const REGISTRATION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export const REGISTRATION_CODE_REGEX = /^BAY-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/

export const REGISTRATION_CODE_MAX_RETRIES = 5

export function isValidRegistrationCode(code: string): boolean {
  return REGISTRATION_CODE_REGEX.test(code.trim())
}

/**
 * BR-REG-03: Generates a cryptographically strong registration code `BAY-YYMM-XXXX`
 * using `crypto.randomInt` and Vietnam time (`Asia/Ho_Chi_Minh`).
 */
export function generateRegistrationCode(
  now: DateInput = new Date(),
  randomIndexFn: (maxExclusive: number) => number = (maxExclusive) => randomInt(0, maxExclusive),
): string {
  const { year, month } = getVnDateParts(now)
  const yy = String(year % 100).padStart(2, '0')
  const mm = String(month).padStart(2, '0')

  let suffix = ''
  for (let i = 0; i < 4; i += 1) {
    const rawIdx = randomIndexFn(REGISTRATION_CODE_ALPHABET.length)
    const idx =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < REGISTRATION_CODE_ALPHABET.length
        ? rawIdx
        : 0
    suffix += REGISTRATION_CODE_ALPHABET[idx] ?? 'A'
  }

  return `BAY-${yy}${mm}-${suffix}`
}
