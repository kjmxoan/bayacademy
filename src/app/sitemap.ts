import type { MetadataRoute } from 'next'

import { isProductionSiteEnv } from '@/lib/site-env'
import { loadSitemapEntries } from '@/lib/sitemap'

// Evaluated dynamically per request while backed by `unstable_cache` (tags + 300s revalidate)
// so Docker/CI `next build` never requires live PostgreSQL and CMS edits revalidate immediately.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isProductionSiteEnv()) {
    return []
  }

  return loadSitemapEntries()
}
