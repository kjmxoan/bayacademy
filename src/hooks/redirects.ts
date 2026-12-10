import {
  type CollectionAfterChangeHook,
  type CollectionAfterDeleteHook,
  type CollectionBeforeValidateHook,
  type PayloadRequest,
  ValidationError,
} from 'payload'

import {
  buildContentPath,
  detectRedirectLoop,
  isUrlCollectionSlug,
  normalizeRedirectFromPath,
  REDIRECT_ERROR_CODES,
  type RedirectEdge,
  type UrlCollectionSlug,
  validateRedirectToUrl,
} from '@/domain/redirects'
import { revalidatePublicCache } from '@/lib/cache'
import { invalidateRedirectsCache } from '@/lib/redirects-db'
import { extractRelationId } from '@/lib/seo'

interface RawRedirectTo {
  type?: 'reference' | 'custom' | null
  url?: string | null
  reference?: {
    relationTo?: string
    value?: unknown
  } | null
}

/**
 * Resolves a redirect's `to` group to a concrete URL/path string.
 */
export async function resolveRedirectToPath(
  to: RawRedirectTo | null | undefined,
  req: PayloadRequest,
): Promise<string | null> {
  if (!to) {
    return null
  }

  if (to.type === 'custom') {
    if (typeof to.url !== 'string' || !to.url.trim()) {
      return null
    }
    const validated = validateRedirectToUrl(to.url)
    return validated.valid ? validated.url : null
  }

  if (to.type === 'reference' && to.reference) {
    const relationTo = to.reference.relationTo
    if (!relationTo || !isUrlCollectionSlug(relationTo)) {
      return null
    }

    const rawValue = to.reference.value
    if (typeof rawValue === 'object' && rawValue !== null && 'slug' in rawValue) {
      const slug = (rawValue as { slug?: unknown }).slug
      if (typeof slug === 'string' && slug.trim()) {
        return buildContentPath(relationTo, slug)
      }
    }

    const docId = extractRelationId(rawValue)
    if (docId === undefined) {
      return null
    }

    const doc = await req.payload
      .findByID({
        collection: relationTo,
        id: docId,
        depth: 0,
        overrideAccess: true,
        req,
      })
      .catch(() => null)

    const slug = doc && 'slug' in doc && typeof doc.slug === 'string' ? doc.slug : undefined
    return slug ? buildContentPath(relationTo, slug) : null
  }

  return null
}

export async function loadExistingRedirectEdges(req: PayloadRequest): Promise<RedirectEdge[]> {
  const existing = await req.payload.find({
    collection: 'redirects',
    limit: 1000,
    depth: 1,
    overrideAccess: true,
    req,
  })

  const edges: RedirectEdge[] = []
  for (const item of existing.docs) {
    const record = item as unknown as {
      id: number | string
      from?: string
      to?: RawRedirectTo
      type?: string
    }
    if (!record.from) {
      continue
    }
    const resolvedTo = await resolveRedirectToPath(record.to, req)
    if (!resolvedTo) {
      continue
    }
    edges.push({
      id: record.id,
      from: record.from,
      to: resolvedTo,
      statusCode: record.type === '302' ? 302 : 301,
    })
  }
  return edges
}

/**
 * Validates redirect records on create/update:
 * - Normalizes `from` path and rejects invalid/external paths (`INVALID_REDIRECT_PATH`)
 * - Validates `to.url` when custom (`INVALID_REDIRECT_PATH`)
 * - Blocks self-loops and multi-hop redirect cycles (`REDIRECT_LOOP`)
 */
export function createRedirectBeforeValidateHook(): CollectionBeforeValidateHook {
  return async ({ collection, data, originalDoc, req }) => {
    if (!data) {
      return data
    }

    const originalRecord =
      originalDoc && typeof originalDoc === 'object'
        ? (originalDoc as Record<string, unknown>)
        : undefined
    const originalId = originalRecord?.id as number | string | undefined

    const rawFrom =
      typeof data.from === 'string'
        ? data.from
        : typeof originalRecord?.from === 'string'
          ? originalRecord.from
          : ''

    const normalizedFrom = normalizeRedirectFromPath(rawFrom)
    if (!normalizedFrom.valid) {
      throw new ValidationError({
        collection: collection.slug,
        errors: [{ message: normalizedFrom.message, path: 'from' }],
        req,
      })
    }
    data.from = normalizedFrom.path

    const rawTo = (data.to ?? originalRecord?.to) as RawRedirectTo | undefined
    if (rawTo?.type === 'custom' && typeof rawTo.url === 'string') {
      const validatedTo = validateRedirectToUrl(rawTo.url)
      if (!validatedTo.valid) {
        throw new ValidationError({
          collection: collection.slug,
          errors: [{ message: validatedTo.message, path: 'to.url' }],
          req,
        })
      }
      if (data.to && typeof data.to === 'object') {
        ;(data.to as Record<string, unknown>).url = validatedTo.url
      }
    }

    const resolvedDestination = await resolveRedirectToPath(rawTo, req)
    if (resolvedDestination) {
      const existingEdges = await loadExistingRedirectEdges(req)
      const loopCheck = detectRedirectLoop({
        candidate: {
          id: originalId,
          from: normalizedFrom.path,
          to: resolvedDestination,
        },
        existing: existingEdges,
      })

      if (loopCheck.hasLoop) {
        throw new ValidationError({
          collection: collection.slug,
          errors: [
            {
              message: `${REDIRECT_ERROR_CODES.REDIRECT_LOOP}: Phát hiện vòng lặp chuyển hướng (${loopCheck.chain.join(' → ')}).`,
              path: 'from',
            },
          ],
          req,
        })
      }
    }

    return data
  }
}

/**
 * BR-URL-02 & AC-URL-01: When a previously published/locked document has its slug changed
 * by an authorized Admin, automatically creates a 301 redirect from the old URL to this document.
 */
export function createSlugRedirectAfterChangeHook(
  urlCollection: UrlCollectionSlug,
): CollectionAfterChangeHook {
  return async ({ doc, operation, previousDoc, req }) => {
    if (operation !== 'update' || !previousDoc || !doc) {
      return doc
    }

    const prevRecord = previousDoc as Record<string, unknown>
    const nextRecord = doc as Record<string, unknown>

    const wasLocked = prevRecord.slugLocked === true
    const oldSlug = typeof prevRecord.slug === 'string' ? prevRecord.slug.trim() : ''
    const newSlug = typeof nextRecord.slug === 'string' ? nextRecord.slug.trim() : ''
    const docId = nextRecord.id as number | string | undefined

    if (!wasLocked || !oldSlug || !newSlug || oldSlug === newSlug || docId === undefined) {
      return doc
    }

    const oldPath = buildContentPath(urlCollection, oldSlug)

    const existing = await req.payload.find({
      collection: 'redirects',
      where: {
        from: {
          equals: oldPath,
        },
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      req,
    })

    if (existing.totalDocs === 0) {
      await req.payload.create({
        collection: 'redirects',
        data: {
          from: oldPath,
          to: {
            type: 'reference',
            reference: {
              relationTo: urlCollection,
              value: docId as number,
            },
          },
          type: '301',
        },
        overrideAccess: true,
        req,
      })
    }

    invalidateRedirectsCache()
    revalidatePublicCache('redirects')
    return doc
  }
}

export function createRedirectCacheInvalidateAfterChangeHook(): CollectionAfterChangeHook {
  return ({ doc }) => {
    invalidateRedirectsCache()
    revalidatePublicCache('redirects')
    return doc
  }
}

export function createRedirectCacheInvalidateAfterDeleteHook(): CollectionAfterDeleteHook {
  return ({ doc }) => {
    invalidateRedirectsCache()
    revalidatePublicCache('redirects')
    return doc
  }
}
