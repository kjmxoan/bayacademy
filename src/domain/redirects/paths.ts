export const COLLECTION_URL_PREFIXES = {
  courses: '/courses',
  projects: '/projects',
  posts: '/blog',
  services: '/service',
  pages: '/p',
  people: '/team',
  'student-stories': '/student-stories',
} as const

export type UrlCollectionSlug = keyof typeof COLLECTION_URL_PREFIXES

export const URL_COLLECTION_SLUGS = Object.keys(COLLECTION_URL_PREFIXES) as UrlCollectionSlug[]

export const REDIRECT_ERROR_CODES = {
  INVALID_REDIRECT_PATH: 'INVALID_REDIRECT_PATH',
  REDIRECT_LOOP: 'REDIRECT_LOOP',
  SLUG_CONFLICTS_WITH_REDIRECT: 'SLUG_CONFLICTS_WITH_REDIRECT',
  SLUG_LOCKED: 'SLUG_LOCKED',
} as const

export type RedirectErrorCode = (typeof REDIRECT_ERROR_CODES)[keyof typeof REDIRECT_ERROR_CODES]

export function isUrlCollectionSlug(value: string): value is UrlCollectionSlug {
  return value in COLLECTION_URL_PREFIXES
}

/**
 * BR-URL-01: Builds canonical public URL path with trailing slash.
 */
export function buildContentPath(collectionSlug: UrlCollectionSlug, slug: string): string {
  const prefix = COLLECTION_URL_PREFIXES[collectionSlug]
  const cleanSlug = slug.trim().replace(/^\/+|\/+$/g, '')
  return `${prefix}/${cleanSlug}/`
}

export type PathNormalizationResult =
  | { valid: true; path: string }
  | { valid: false; code: typeof REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH; message: string }

/**
 * Validates and normalizes an internal redirect `from` path:
 * - Must begin with `/` (no external origins, no `javascript:`, no query/hash)
 * - Collapses duplicate slashes
 * - Ensures trailing `/` (root `/` stays `/`)
 */
export function normalizeRedirectFromPath(input: string): PathNormalizationResult {
  const trimmed = input.trim()
  if (!trimmed) {
    return {
      valid: false,
      code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
      message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn nguồn không được để trống.`,
    }
  }

  if (!trimmed.startsWith('/')) {
    return {
      valid: false,
      code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
      message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn nguồn phải bắt đầu bằng "/" (ví dụ: /courses/fpv-co-ban/).`,
    }
  }

  if (/[?#\s]/.test(trimmed)) {
    return {
      valid: false,
      code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
      message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn nguồn không được chứa khoảng trắng, query (?) hoặc hash (#).`,
    }
  }

  const collapsed = trimmed.replace(/\/{2,}/g, '/')
  const normalized = collapsed === '/' ? '/' : `${collapsed.replace(/\/+$/, '')}/`
  return { valid: true, path: normalized }
}

export type UrlValidationResult =
  | { valid: true; url: string }
  | { valid: false; code: typeof REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH; message: string }

/**
 * Validates a custom redirect destination URL:
 * - Allows internal paths starting with `/` (normalized with trailing slash)
 * - Allows absolute `http://` or `https://` URLs
 * - Rejects `javascript:`, `data:`, `ftp:`, and malformed URLs
 */
export function validateRedirectToUrl(input: string): UrlValidationResult {
  const trimmed = input.trim()
  if (!trimmed) {
    return {
      valid: false,
      code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
      message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn đích không được để trống.`,
    }
  }

  if (trimmed.startsWith('/')) {
    if (/\s/.test(trimmed)) {
      return {
        valid: false,
        code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
        message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn đích không được chứa khoảng trắng.`,
      }
    }
    // Preserve optional query/hash if present while normalizing the pathname segment
    const match = /^([^?#]*)([?#].*)?$/.exec(trimmed)
    const rawPathname = match?.[1] ?? trimmed
    const suffix = match?.[2] ?? ''
    const collapsed = rawPathname.replace(/\/{2,}/g, '/')
    const normalizedPath = collapsed === '/' ? '/' : `${collapsed.replace(/\/+$/, '')}/`
    return { valid: true, url: `${normalizedPath}${suffix}` }
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
        message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn đích chỉ chấp nhận đường dẫn nội bộ (/) hoặc http(s)://.`,
      }
    }
    return { valid: true, url: trimmed }
  } catch {
    return {
      valid: false,
      code: REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH,
      message: `${REDIRECT_ERROR_CODES.INVALID_REDIRECT_PATH}: Đường dẫn đích không hợp lệ.`,
    }
  }
}
