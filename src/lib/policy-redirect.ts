import { notFound, permanentRedirect } from 'next/navigation'
import { getPayload } from 'payload'

import { type PolicyRouteKey, resolvePolicyRedirectTarget } from '@/lib/policy-routes'
import config from '@/payload.config'

async function hasPublishedStaticPage(slug: string): Promise<boolean> {
  if (!process.env.DATABASE_URI?.trim()) {
    return false
  }
  try {
    const payload = await getPayload({ config })
    const res = await payload.find({
      collection: 'pages',
      where: {
        and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
      },
      limit: 1,
      depth: 0,
      select: { slug: true },
      overrideAccess: true,
    })
    return res.docs.length > 0
  } catch {
    return false
  }
}

/**
 * Resolves a configured policy alias route (`/website-info`, `/terms-of-use`,
 * `/privacy-policy`, `/payment-policy`) to a permanent 308 redirect to `/p/<slug>/`
 * when published, or returns HTTP 404 when missing or still draft.
 */
export async function redirectToPolicyPage(routeKey: PolicyRouteKey): Promise<never> {
  const target = await resolvePolicyRedirectTarget(routeKey, hasPublishedStaticPage)
  if (!target) {
    notFound()
  }
  permanentRedirect(target)
}
