import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { getPayload } from 'payload'

import type { NavigationFeatures } from '@/domain/navigation/resolve'
import { extractOriginalBrandAsset } from '@/lib/branding'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { buildSiteLayoutProps, type SiteLayoutProps } from '@/lib/layout-props'
import { resolveNavigationGlobalWithBayWorld } from '@/lib/navigation'
import { DEFAULT_SITE_NAME } from '@/lib/seo'
import config from '@/payload.config'

const FALLBACK_LAYOUT_PROPS: SiteLayoutProps = buildSiteLayoutProps({
  navigation: { header: [], footer: [] },
  settings: {
    siteName: DEFAULT_SITE_NAME,
    contact: {},
    trustStats: [],
  },
})

const getCachedSiteLayoutProps = unstable_cache(
  async (): Promise<SiteLayoutProps> => {
    const payload = await getPayload({ config })
    const [settings, navDoc] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 1,
        overrideAccess: true,
      }),
      payload.findGlobal({
        slug: 'navigation',
        depth: 2,
        overrideAccess: true,
      }),
    ])

    const features: NavigationFeatures = {
      store: settings.features?.store === true,
      accounts: settings.features?.accounts === true,
      onlinePayment: settings.features?.onlinePayment === true,
    }
    const { navigation, bayWorld, zones } = resolveNavigationGlobalWithBayWorld(navDoc, features)

    const seoGroup = settings.seo as { logo?: unknown; logoOnDark?: unknown } | null | undefined

    return buildSiteLayoutProps({
      navigation,
      bayWorld,
      zones,
      settings: {
        siteName: settings.siteName,
        logo: extractOriginalBrandAsset(seoGroup?.logo),
        logoOnDark: extractOriginalBrandAsset(seoGroup?.logoOnDark),
        contact: settings.contact,
        company: settings.company,
        map: settings.map,
        trustStats: settings.trustStats,
        features: {
          accounts: settings.features?.accounts === true,
        },
      },
    })
  },
  ['site-layout-props-v7'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.layout,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.courses,
      CACHE_TAGS.projects,
      CACHE_TAGS.posts,
      CACHE_TAGS.services,
      CACHE_TAGS.pages,
    ],
  },
)

/**
 * Loads public layout data (`site-settings` + resolved `navigation`) from PostgreSQL via Payload.
 * Cached up to 5 minutes with on-demand tag invalidation (BR-PLC-04), deduplicated per request via
 * React `cache()`, and fails open with empty defaults if PostgreSQL is unreachable.
 */
export const loadSiteLayoutProps = cache(async (): Promise<SiteLayoutProps> => {
  if (!process.env.DATABASE_URI?.trim()) {
    return FALLBACK_LAYOUT_PROPS
  }

  try {
    return await getCachedSiteLayoutProps()
  } catch {
    return FALLBACK_LAYOUT_PROPS
  }
})
