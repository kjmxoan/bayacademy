import type { MetadataRoute } from 'next'

import { getPublicSiteUrl } from '@/lib/seo'
import {
  getRobotsTagHeaderValue,
  isProductionSiteEnv,
  resolvePublicRobotsMetadata,
  resolveSiteEnv,
  STAGING_ROBOTS_TAG_HEADER,
} from '@/lib/site-env'

export const ROBOTS_DISALLOWED_PATHS = ['/admin', '/api', '/preview'] as const

export {
  getRobotsTagHeaderValue,
  isProductionSiteEnv,
  resolvePublicRobotsMetadata,
  resolveSiteEnv,
  STAGING_ROBOTS_TAG_HEADER,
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
