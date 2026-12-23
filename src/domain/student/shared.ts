export const STUDENT_COOKIE_NAME = 'bay-student-token'

export const STUDENT_TOKEN_EXPIRATION_SECONDS = 7 * 24 * 60 * 60

export const STUDENT_MIN_PASSWORD_LENGTH = 8

export const STUDENT_MAX_PASSWORD_LENGTH = 128

export const STUDENT_LOCK_TIME_MS = 15 * 60 * 1000

export const STUDENT_MAX_LOGIN_ATTEMPTS = 5

export const STUDENT_AUTH_PROVIDERS = ['password', 'google'] as const

export type StudentAuthProvider = (typeof STUDENT_AUTH_PROVIDERS)[number]

export const STUDENT_AUTH_PROVIDER_OPTIONS: Array<{ label: string; value: StudentAuthProvider }> = [
  { label: 'Email & Mật khẩu', value: 'password' },
  { label: 'Tài khoản Google', value: 'google' },
]

export const GENERIC_LOGIN_ERROR_MESSAGE = 'Email hoặc mật khẩu không đúng.'

export const STUDENT_AUTH_CHANGE_EVENT = 'bay:student-auth-change'

export const GOOGLE_NOTICE_COOKIE_NAME = 'bay-student-google-notice'

export const GOOGLE_ACCOUNT_SECURITY_NOTICE =
  'Tài khoản đã được xác minh qua Google. Mật khẩu cũ đã bị vô hiệu hóa vì lý do bảo mật.'

export const GOOGLE_NO_PASSWORD_MESSAGE = 'Bạn đăng nhập bằng Google nên không cần mật khẩu.'

export const STUDENT_LOGIN_SUBTITLE_WITH_GOOGLE = 'Đăng nhập để truy cập trang Tài khoản của tôi.'

export const STUDENT_LOGIN_SUBTITLE_EMAIL_ONLY =
  'Đăng nhập bằng email và mật khẩu để truy cập trang Tài khoản của tôi.'

export function getStudentLoginPageSubtitle(googleLoginAvailable: boolean): string {
  return googleLoginAvailable
    ? STUDENT_LOGIN_SUBTITLE_WITH_GOOGLE
    : STUDENT_LOGIN_SUBTITLE_EMAIL_ONLY
}

export function getGoogleLoginStatusMessage(code: string | null | undefined): string | null {
  switch (code) {
    case 'cancelled':
      return 'Bạn đã hủy đăng nhập bằng Google.'
    case 'error':
      return 'Không thể đăng nhập bằng Google lúc này. Vui lòng thử lại hoặc dùng email.'
    case 'disabled':
      return 'Tài khoản của bạn hiện đã bị vô hiệu hóa. Vui lòng liên hệ BAY Academy để được hỗ trợ.'
    default:
      return null
  }
}

export interface StudentPublicProfile {
  id: number
  fullName: string
  email: string
  phone: string
  emailVerified: boolean
  authProvider: StudentAuthProvider
  googleLinked?: boolean
  consentAt: string | null
}

export interface StudentCourseRegistrationItem {
  id: number
  code: string
  courseTitle: string
  courseHref: string | null
  className: string | null
  startDateLabel: string | null
  locationLabel: string | null
  status: string
  statusLabel: string
  typeLabel: string
  createdAtLabel: string | null
}

export function normalizeStudentEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

/**
 * Prevents open redirects on `?next=`: accepts ONLY single-slash relative internal paths
 * resolving on the same origin, rejecting protocol-relative URLs (`//`), backslashes,
 * control characters, external schemes, `@` authority tricks, and login/register redirect loops.
 */
export function sanitizeStudentRedirectPath(
  raw: string | null | undefined,
  fallback = '/account/',
): string {
  if (typeof raw !== 'string') {
    return fallback
  }
  const trimmed = raw.trim()
  if (!trimmed || !trimmed.startsWith('/')) {
    return fallback
  }
  if (
    trimmed.startsWith('//') ||
    trimmed.startsWith('/\\') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return fallback
  }
  // Reject authority-like prefixes such as "/@evil.com"
  if (/^\/[^/?#]*@/.test(trimmed)) {
    return fallback
  }

  try {
    const base = 'https://bayacademy.com.vn'
    const parsed = new URL(trimmed, base)
    if (parsed.origin !== base) {
      return fallback
    }
    const normalizedPath = `${parsed.pathname}${parsed.search}${parsed.hash}`
    const lowerPath = parsed.pathname.toLowerCase()
    if (
      lowerPath === '/login' ||
      lowerPath === '/login/' ||
      lowerPath === '/register' ||
      lowerPath === '/register/'
    ) {
      return fallback
    }
    return normalizedPath
  } catch {
    return fallback
  }
}

/**
 * Formats a concise student display name for the site header (e.g. "Nguyễn Văn An" -> "Văn An").
 */
export function formatStudentShortName(fullName: string | null | undefined): string {
  if (typeof fullName !== 'string') {
    return 'Tài khoản'
  }
  const parts = fullName.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) {
    return 'Tài khoản'
  }
  if (parts.length <= 2) {
    return parts.join(' ')
  }
  return parts.slice(-2).join(' ')
}

/**
 * Extracts a single uppercase Vietnamese initial from the student's given name
 * (last word of full name, e.g. "Nguyễn Hoàng An" -> "A", "Lê Minh Đức" -> "Đ"),
 * falling back to the email local part when the name is blank.
 */
export function formatStudentInitial(
  fullName: string | null | undefined,
  email?: string | null,
): string {
  if (typeof fullName === 'string') {
    const parts = fullName.trim().split(/\s+/).filter(Boolean)
    const givenName = parts[parts.length - 1]
    if (givenName) {
      const firstChar = Array.from(givenName)[0]
      if (firstChar) {
        return firstChar.toLocaleUpperCase('vi-VN')
      }
    }
  }
  if (typeof email === 'string') {
    const local = email.trim().split('@')[0]?.trim()
    if (local) {
      const firstChar = Array.from(local)[0]
      if (firstChar) {
        return firstChar.toLocaleUpperCase('vi-VN')
      }
    }
  }
  return '?'
}

/**
 * Builds the accessible Vietnamese label for the logged-in header account trigger.
 */
export function buildStudentAccountAriaLabel(fullName: string | null | undefined): string {
  const cleaned = typeof fullName === 'string' ? fullName.trim().replace(/\s+/g, ' ') : ''
  return cleaned ? `Tài khoản của ${cleaned}` : 'Tài khoản của bạn'
}
