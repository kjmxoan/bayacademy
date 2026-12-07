import type { Payload } from 'payload'

import {
  buildContentPath,
  isUrlCollectionSlug,
  normalizeRedirectFromPath,
  type RedirectEdge,
  type ResolvedRedirect,
  resolveFinalRedirectTarget,
} from '@/domain/redirects'

interface PopulatedRedirectDoc {
  id: number | string
  from: string
  type?: string | null
  to?: {
    type?: 'reference' | 'custom' | null
    url?: string | null
    reference?: {
      relationTo?: string
      value?: { id?: number | string; slug?: string } | number | string | null
    } | null
  } | null
}

/**
 * Resolves an active redirect using Payload Local API (follows chained redirects safely).
 */
export async function resolveActiveRedirect(
  payload: Payload,
  pathname: string,
): Promise<ResolvedRedirect | null> {
  const normalized = normalizeRedirectFromPath(pathname)
  if (!normalized.valid) {
    return null
  }

  const found = await payload.find({
    collection: 'redirects',
    limit: 1000,
    depth: 1,
    overrideAccess: true,
  })

  const edges: RedirectEdge[] = []
  for (const rawDoc of found.docs) {
    const doc = rawDoc as unknown as PopulatedRedirectDoc
    if (!doc.from || !doc.to) {
      continue
    }

    let destination: string | null = null
    if (doc.to.type === 'custom' && typeof doc.to.url === 'string' && doc.to.url.trim()) {
      destination = doc.to.url.trim()
    } else if (doc.to.type === 'reference' && doc.to.reference) {
      const relationTo = doc.to.reference.relationTo
      const val = doc.to.reference.value
      if (
        relationTo &&
        isUrlCollectionSlug(relationTo) &&
        val &&
        typeof val === 'object' &&
        typeof val.slug === 'string' &&
        val.slug.trim()
      ) {
        destination = buildContentPath(relationTo, val.slug)
      }
    }

    if (destination) {
      edges.push({
        id: doc.id,
        from: doc.from,
        to: destination,
        statusCode: doc.type === '302' ? 302 : 301,
      })
    }
  }

  return resolveFinalRedirectTarget({
    from: normalized.path,
    edges,
  })
}
