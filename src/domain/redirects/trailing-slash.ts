const FILE_EXTENSION_SEGMENT_PATTERN = /\.[^/]+$/

export const TRAILING_SLASH_EXCLUDED_PREFIXES = [
  '/admin',
  '/api',
  '/_next',
  '/preview',
  '/.well-known',
] as const

/**
 * Returns true for paths that MUST NOT receive a public trailing-slash redirect:
 * - Root `/`
 * - Internal/admin/API/preview/framework prefixes (`/admin`, `/api`, `/_next`, `/preview`, `/.well-known`)
 * - Paths whose final segment has a file extension (e.g. `/sitemap.xml`, `/robots.txt`, `/favicon.ico`, `/logo.png`)
 */
export function isTrailingSlashExcludedPath(pathname: string): boolean {
  if (!pathname || pathname === '/') {
    return true
  }

  for (const prefix of TRAILING_SLASH_EXCLUDED_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return true
    }
  }

  const lastSegment = pathname.slice(pathname.lastIndexOf('/') + 1)
  if (FILE_EXTENSION_SEGMENT_PATTERN.test(lastSegment)) {
    return true
  }

  return false
}

/**
 * Returns the canonical trailing-slash pathname for a public page request, or `null`
 * if the pathname is already canonical, excluded (admin/api/_next/preview/static file),
 * or malformed/unsafe (`//...`, backslashes).
 */
export function getTrailingSlashRedirectPath(pathname: string): string | null {
  if (
    !pathname ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    pathname.includes('\\')
  ) {
    return null
  }

  if (pathname === '/' || pathname.endsWith('/')) {
    return null
  }

  if (isTrailingSlashExcludedPath(pathname)) {
    return null
  }

  return `${pathname}/`
}

/**
 * Normalizes an internal public href (e.g. custom CMS menu URL or rich-text link)
 * to end with `/` while preserving `?query` and `#hash`.
 * External URLs (`https://...`), anchors (`#...`), protocol-relative URLs, and excluded
 * paths (`/admin`, `/api/...`, `/sitemap.xml`, etc.) are returned unchanged.
 */
export function normalizePublicInternalHref(rawHref: string): string {
  const trimmed = rawHref.trim()
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return trimmed
  }

  const hashIdx = trimmed.indexOf('#')
  const beforeHash = hashIdx >= 0 ? trimmed.slice(0, hashIdx) : trimmed
  const hash = hashIdx >= 0 ? trimmed.slice(hashIdx) : ''

  const queryIdx = beforeHash.indexOf('?')
  const pathname = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash
  const search = queryIdx >= 0 ? beforeHash.slice(queryIdx) : ''

  const canonicalPathname = getTrailingSlashRedirectPath(pathname)
  if (!canonicalPathname) {
    return trimmed
  }

  return `${canonicalPathname}${search}${hash}`
}
