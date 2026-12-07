import { cache } from 'react'
import { getPayload } from 'payload'

import { buildSiteLayoutProps, type SiteLayoutProps } from '@/lib/layout-props'
import { loadResolvedNavigation } from '@/lib/navigation'
import config from '@/payload.config'

const FALLBACK_LAYOUT_PROPS: SiteLayoutProps = buildSiteLayoutProps({
  navigation: { header: [], footer: [] },
  settings: {
    siteName: 'BAY Academy',
    contact: {},
    trustStats: [],
  },
})

/**
 * Loads public layout data (`site-settings` + resolved `navigation`) from PostgreSQL via Payload.
 * Wrapped in React `cache()` to deduplicate reads across layout and page within the same request.
 * Fails open with empty defaults if PostgreSQL is unreachable (e.g., during build-time checks).
 */
export const loadSiteLayoutProps = cache(async (): Promise<SiteLayoutProps> => {
  if (!process.env.DATABASE_URI?.trim()) {
    return FALLBACK_LAYOUT_PROPS
  }

  try {
    const payload = await getPayload({ config })
    const [settings, navigation] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      loadResolvedNavigation(payload),
    ])

    return buildSiteLayoutProps({
      navigation,
      settings: {
        siteName: settings.siteName,
        contact: settings.contact,
        trustStats: settings.trustStats,
      },
    })
  } catch {
    return FALLBACK_LAYOUT_PROPS
  }
})
