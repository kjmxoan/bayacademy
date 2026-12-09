import type { MetadataRoute } from 'next'

import { getPublicSiteUrl } from '@/lib/seo'

export const ROBOTS_DISALLOWED_PATHS = ['/admin', '/api', '/preview'] as const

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
 * allows search engine crawlers. Any non-production or unset value blocks crawling (`Disallow: /`)
 * so staging, preview, and local deployments are never indexed by Google.
 */
export function isProductionSiteEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return resolveSiteEnv(env) === 'production'
}

export function buildRobotsConfig(options?: {
  env?: Record<string, string | undefined>
  siteUrl?: string | null
}): MetadataRoute.Robots {
  const env = options?.env ?? process.env

  if (!isProductionSiteEnv(env)) {
    return {
      rules: [
        {
          userAgent: '*',
          disallow: '/',
        },
      ],
    }
  }

  const siteUrl = getPublicSiteUrl(options?.siteUrl ?? env.NEXT_PUBLIC_SITE_URL)

  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [...ROBOTS_DISALLOWED_PATHS],
      },
    ],
    sitemap: `${siteUrl}/sitemap.xml`,
  }
}
