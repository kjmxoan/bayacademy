import { createHmac } from 'node:crypto'

import { ANONYMIZED_PHONE_PREFIX } from './types'

const MIN_SALT_LENGTH = 8

/**
 * Computes a deterministic, irreversible salted HMAC-SHA256 pseudonym for a normalized phone number
 * (`anon_<32 hex chars>`). Keeps deduplication and unique-phone analytics working without storing PII.
 */
export function hashPhoneWithSalt(normalizedPhone: string, salt: string): string {
  const cleanSalt = salt.trim()
  if (cleanSalt.length < MIN_SALT_LENGTH) {
    throw new Error(`PRIVACY_HASH_SALT phải có tối thiểu ${MIN_SALT_LENGTH} ký tự.`)
  }
  const cleanPhone = normalizedPhone.trim()
  if (!cleanPhone) {
    throw new Error('Số điện thoại cần băm không được để trống.')
  }

  const digest = createHmac('sha256', cleanSalt)
    .update(`bay:privacy:phone:v1:${cleanPhone}`)
    .digest('hex')
    .slice(0, 32)

  return `${ANONYMIZED_PHONE_PREFIX}${digest}`
}
