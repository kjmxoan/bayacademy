import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  GlobalAfterChangeHook,
} from 'payload'

import { type RevalidationEntity, revalidatePublicCache } from '@/lib/cache'

export function createRevalidateAfterChangeHook(
  entity: RevalidationEntity,
): CollectionAfterChangeHook {
  return ({ doc, req }) => {
    if (req.context?.disableRevalidate === true) {
      return doc
    }
    const record = doc && typeof doc === 'object' ? (doc as Record<string, unknown>) : null
    revalidatePublicCache(entity, record)
    return doc
  }
}

export function createRevalidateAfterDeleteHook(
  entity: RevalidationEntity,
): CollectionAfterDeleteHook {
  return ({ doc, req }) => {
    if (req.context?.disableRevalidate === true) {
      return doc
    }
    const record = doc && typeof doc === 'object' ? (doc as Record<string, unknown>) : null
    revalidatePublicCache(entity, record)
    return doc
  }
}

export function createGlobalRevalidateAfterChangeHook(
  entity: Extract<RevalidationEntity, 'site-settings' | 'navigation'>,
): GlobalAfterChangeHook {
  return ({ doc, req }) => {
    if (req.context?.disableRevalidate === true) {
      return doc
    }
    revalidatePublicCache(entity)
    return doc
  }
}
