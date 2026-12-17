import { randomInt } from 'node:crypto'

import { REGISTRATION_CODE_ALPHABET } from '@/domain/registration/code'
import { type DateInput, getVnDateParts } from '@/lib/time'

import { CONTACT_REQUEST_CODE_PREFIX } from './constants'

export const CONTACT_REQUEST_CODE_SUFFIX_LENGTH = 4

export const CONTACT_REQUEST_CODE_REGEX = new RegExp(
  `^${CONTACT_REQUEST_CODE_PREFIX}-\\d{4}-[${REGISTRATION_CODE_ALPHABET}]{${CONTACT_REQUEST_CODE_SUFFIX_LENGTH}}$`,
)

/**
 * Generates an immutable human-readable contact/complaint code `LH-YYMM-XXXX`
 * anchored to Asia/Ho_Chi_Minh timezone and using crypto.randomInt over the
 * unambiguous alphabet (no O, 0, I, 1).
 */
export function generateContactRequestCode(
  now: DateInput = new Date(),
  randomIndexFn: (maxExclusive: number) => number = (maxExclusive) => randomInt(0, maxExclusive),
): string {
  const { year, month } = getVnDateParts(now)
  const yy = String(year % 100).padStart(2, '0')
  const mm = String(month).padStart(2, '0')

  let suffix = ''
  for (let i = 0; i < CONTACT_REQUEST_CODE_SUFFIX_LENGTH; i += 1) {
    const rawIdx = randomIndexFn(REGISTRATION_CODE_ALPHABET.length)
    const idx =
      Number.isInteger(rawIdx) && rawIdx >= 0 && rawIdx < REGISTRATION_CODE_ALPHABET.length
        ? rawIdx
        : 0
    suffix += REGISTRATION_CODE_ALPHABET[idx] ?? 'A'
  }

  return `${CONTACT_REQUEST_CODE_PREFIX}-${yy}${mm}-${suffix}`
}

export function isValidContactRequestCode(code: string): boolean {
  return CONTACT_REQUEST_CODE_REGEX.test(code.trim())
}
