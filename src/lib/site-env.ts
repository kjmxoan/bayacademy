export const STAGING_ROBOTS_TAG_HEADER = 'noindex, nofollow'

/**
 * Resolves the explicit site environment name (`SITE_ENV`, falling back to `NEXT_PUBLIC_SITE_ENV`).
 * Returns a normalized lowercase string or empty string when unset.
 */
export function resolveSiteEnv(env: Record<string, string | undefined> = process.env): string {
  const explicit = env.SITE_ENV?.trim()
  if (explicit) {
    return explicit.toLowerCase()
  }
  const fallback = env.NEXT_PUBLIC_SITE_ENV?.trim()
  if (fallback) {
    return fallback.toLowerCase()
  }
  return ''
}

/**
 * Fail-closed indexing guard: ONLY explicit `SITE_ENV=production` (or `NEXT_PUBLIC_SITE_ENV=production`)
 * allows search engine crawlers. Any non-production or unset value blocks crawling & indexing
 * (`Disallow: /`, `X-Robots-Tag: noindex, nofollow`, `<meta name="robots" content="noindex, nofollow">`,
 * and empty `/sitemap.xml`) so staging, preview, and local deployments are never indexed by Google.
 */
export function isProductionSiteEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveSiteEnv(env) === 'production'
}

/**
 * Returns the HTTP `X-Robots-Tag` response header value for public routes.
 * Returns `'noindex, nofollow'` whenever `SITE_ENV !== 'production'`, and `null` in production.
 */
export function getRobotsTagHeaderValue(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return isProductionSiteEnv(env) ? null : STAGING_ROBOTS_TAG_HEADER
}

/**
 * Resolves the Next.js `Metadata['robots']` field for public pages:
 * - Non-production (`SITE_ENV !== 'production'`): always `{ index: false, follow: false }`
 *   so every public page emits `<meta name="robots" content="noindex, nofollow">`.
 * - Production (`SITE_ENV === 'production'`): emits `{ index: false, follow }` only when
 *   explicitly requested (filtered listings, drafts, 404s); otherwise `undefined` (indexable).
 */
export function resolvePublicRobotsMetadata(options?: {
  noindex?: boolean
  nofollow?: boolean
  env?: Record<string, string | undefined>
}): { index: false; follow: boolean } | undefined {
  if (!isProductionSiteEnv(options?.env)) {
    return {
      index: false,
      follow: false,
    }
  }

  if (options?.noindex) {
    return {
      index: false,
      follow: options.nofollow ? false : true,
    }
  }

  return undefined
}
