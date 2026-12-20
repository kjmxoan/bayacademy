export const VIEW_TRANSITION_MIN_VIEWPORT_PX = 768
/** Short fly-through page transition duration in ms (must stay <= 350ms). */
export const VIEW_TRANSITION_DURATION_MS = 260
/** Upper bound to resolve a pending route snapshot so slow responses never freeze interaction. */
export const VIEW_TRANSITION_SETTLE_TIMEOUT_MS = 700

const EXCLUDED_ROUTE_PREFIXES = ['/admin', '/api', '/preview'] as const

export interface ViewTransitionEnvironment {
  viewportWidth: number
  prefersReducedMotion: boolean
  supportsStartViewTransition: boolean
}

export interface InternalNavigationCandidate {
  href: string | null | undefined
  currentOrigin: string
  currentPathname: string
  currentSearch: string
  target?: string | null
  hasDownload?: boolean
  isModifiedClick?: boolean
  button?: number
}

/**
 * Determines whether the View Transitions API fly-through animation should run.
 * Strictly disabled on mobile (< 768px), `prefers-reduced-motion: reduce`, and unsupported browsers.
 */
export function shouldRunViewTransition(env: ViewTransitionEnvironment): boolean {
  if (!env.supportsStartViewTransition) {
    return false
  }
  if (env.prefersReducedMotion) {
    return false
  }
  if (!Number.isFinite(env.viewportWidth) || env.viewportWidth < VIEW_TRANSITION_MIN_VIEWPORT_PX) {
    return false
  }
  return true
}

function normalizePathForComparison(pathname: string): string {
  if (!pathname || pathname === '/') {
    return '/'
  }
  return pathname.endsWith('/') ? pathname : `${pathname}/`
}

/**
 * Validates whether an anchor click represents an eligible cross-route internal navigation
 * for a full-page fly-through View Transition. Returns the destination path+search+hash or `null`.
 */
export function isEligibleInternalNavigation(
  candidate: InternalNavigationCandidate,
): string | null {
  if (candidate.button !== undefined && candidate.button !== 0) {
    return null
  }
  if (candidate.isModifiedClick) {
    return null
  }
  if (candidate.hasDownload) {
    return null
  }
  const normalizedTarget = (candidate.target ?? '').trim().toLowerCase()
  if (normalizedTarget && normalizedTarget !== '_self') {
    return null
  }

  const rawHref = (candidate.href ?? '').trim()
  if (!rawHref || rawHref.startsWith('#')) {
    return null
  }
  if (/^(mailto:|tel:|javascript:|blob:|data:)/i.test(rawHref)) {
    return null
  }

  let parsed: URL
  try {
    parsed = new URL(rawHref, candidate.currentOrigin)
  } catch {
    return null
  }

  if (parsed.origin !== candidate.currentOrigin) {
    return null
  }

  for (const prefix of EXCLUDED_ROUTE_PREFIXES) {
    if (parsed.pathname === prefix || parsed.pathname.startsWith(`${prefix}/`)) {
      return null
    }
  }

  // Skip same-route hash jumps or query-only filter changes (only animate cross-route hops)
  if (
    normalizePathForComparison(parsed.pathname) ===
    normalizePathForComparison(candidate.currentPathname)
  ) {
    return null
  }

  return `${parsed.pathname}${parsed.search}${parsed.hash}`
}
