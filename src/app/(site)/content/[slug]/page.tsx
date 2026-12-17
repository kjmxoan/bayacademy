import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'

import { findLegacyContentRedirectTarget } from '@/lib/content-redirect'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

/**
 * UI-04 legacy `/content/[slug]` redirect handler:
 * Searches published `posts`, `projects`, and `student-stories` in order.
 * - Found -> HTTP 308 permanent redirect directly to canonical detail URL.
 * - Missing, invalid, or draft -> HTTP 404.
 * Excluded from `/sitemap.xml`.
 */
export default async function LegacyContentRedirectPage(props: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await props.params
  const target = await findLegacyContentRedirectTarget(slug)

  if (!target) {
    notFound()
  }

  permanentRedirect(target)
}
