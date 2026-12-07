export const VN_MOBILE_REGEX = /^0(3|5|7|8|9)\d{8}$/

export function tryNormalizePhone(raw: string): string | null {
  const stripped = raw.trim().replace(/[\s\-().]/g, '')
  if (!stripped) {
    return null
  }

  let candidate = stripped
  if (candidate.startsWith('+84')) {
    candidate = `0${candidate.slice(3)}`
  } else if (candidate.startsWith('0084') && candidate.length === 13) {
    candidate = `0${candidate.slice(4)}`
  } else if (candidate.startsWith('84') && candidate.length === 11) {
    candidate = `0${candidate.slice(2)}`
  }

  if (!VN_MOBILE_REGEX.test(candidate)) {
    return null
  }

  return candidate
}

export function normalizePhone(raw: string): string {
  const normalized = tryNormalizePhone(raw)
  if (!normalized) {
    throw new Error('Số điện thoại di động Việt Nam không hợp lệ.')
  }
  return normalized
}

export function isValidVnMobilePhone(raw: string): boolean {
  return tryNormalizePhone(raw) !== null
}

export function maskPhone(raw: string): string {
  const normalized = tryNormalizePhone(raw)
  if (!normalized) {
    return '***'
  }
  return `${normalized.slice(0, 2)}xxxxx${normalized.slice(-3)}`
}
