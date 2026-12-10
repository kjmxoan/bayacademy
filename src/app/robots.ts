import type { MetadataRoute } from 'next'

import { buildRobotsConfig } from '@/lib/robots'

// Evaluated at runtime so the same container image respects `SITE_ENV` across production, staging, preview, and local.
export const dynamic = 'force-dynamic'

export default function robots(): MetadataRoute.Robots {
  return buildRobotsConfig()
}
