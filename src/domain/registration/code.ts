import { type DateInput, getVnDateParts } from '@/lib/time'

/**
 * BR-REG-03: 32 unambiguous uppercase alphanumeric characters (excludes O, 0, I, 1).
 */
export const REGISTRATION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export const REGISTRATION_CODE_REGEX = /^BAY-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/

export function isValidRegistrationCode(code: string): boolean {
  return REGISTRATION_CODE_REGEX.test(code.trim())
}

/**
 * BR-REG-03: Generates a registration code `BAY-YYMM-XXXX` using Vietnam time (`Asia/Ho_Chi_Minh`).
 */
export function generateRegistrationCode(
  now: DateInput = new Date(),
  randomFn: () => number = Math.random,
): string {
  const { year, month } = getVnDateParts(now)
  const yy = String(year % 100).padStart(2, '0')
  const mm = String(month).padStart(2, '0')

  let suffix = ''
  for (let i = 0; i < 4; i += 1) {
    const raw = randomFn()
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999) : 0
    const idx = Math.floor(clamped * REGISTRATION_CODE_ALPHABET.length)
    suffix += REGISTRATION_CODE_ALPHABET[idx] ?? 'A'
  }

  return `BAY-${yy}${mm}-${suffix}`
}
