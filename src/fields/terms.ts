import {
  type CollectionAfterChangeHook,
  type CollectionBeforeValidateHook,
  type PayloadRequest,
  type RelationshipField,
  ValidationError,
} from 'payload'

import { type AssignedTermInfo, validateTermAssignment } from '@/domain/taxonomy'
import { extractRelationId } from '@/lib/seo'

export const TAXONOMY_CONTENT_COLLECTIONS = ['courses', 'posts', 'projects', 'services'] as const

export type TaxonomyContentCollectionSlug = (typeof TAXONOMY_CONTENT_COLLECTIONS)[number]

export function createTermsField(): RelationshipField {
  return {
    name: 'terms',
    type: 'relationship',
    relationTo: 'terms',
    hasMany: true,
    label: 'Phân loại (Terms)',
    admin: {
      description:
        'Chọn các mục phân loại áp dụng cho nội dung này. Bộ phân loại đơn trị (multiple = false) chỉ cho phép chọn tối đa 1 mục.',
    },
  }
}

export function extractTermIds(rawTerms: unknown): Array<number | string> {
  if (!Array.isArray(rawTerms)) {
    return []
  }
  const seen = new Set<string>()
  const ids: Array<number | string> = []
  for (const item of rawTerms) {
    const id = extractRelationId(item)
    if (id !== undefined) {
      const key = String(id)
      if (!seen.has(key)) {
        seen.add(key)
        ids.push(id)
      }
    }
  }
  return ids
}

export async function countTermUsages(
  req: PayloadRequest,
  termId: number | string,
): Promise<{ total: number; breakdown: Record<string, number> }> {
  const breakdown: Record<string, number> = {}
  let total = 0

  for (const collectionSlug of TAXONOMY_CONTENT_COLLECTIONS) {
    const result = await req.payload.count({
      collection: collectionSlug,
      where: {
        terms: {
          in: [termId],
        },
      },
      overrideAccess: true,
      req,
    })
    if (result.totalDocs > 0) {
      breakdown[collectionSlug] = result.totalDocs
      total += result.totalDocs
    }
  }

  return { total, breakdown }
}

export function createTermsBeforeValidateHook(): CollectionBeforeValidateHook {
  return async ({ collection, data, req }) => {
    if (!data || data.terms === undefined) {
      return data
    }

    const termIds = extractTermIds(data.terms)
    if (termIds.length === 0) {
      return data
    }

    const foundTerms = await req.payload.find({
      collection: 'terms',
      where: {
        id: {
          in: termIds,
        },
      },
      depth: 1,
      limit: termIds.length,
      overrideAccess: true,
      req,
    })

    const assignedTerms: AssignedTermInfo[] = []
    for (const termDoc of foundTerms.docs) {
      const vocab = termDoc.vocabulary
      if (!vocab || typeof vocab !== 'object') {
        continue
      }
      assignedTerms.push({
        id: termDoc.id,
        name: termDoc.name,
        vocabulary: {
          id: vocab.id,
          name: vocab.name,
          key: vocab.key,
          multiple: vocab.multiple,
          appliesTo: Array.isArray(vocab.appliesTo) ? vocab.appliesTo : [],
        },
      })
    }

    const validation = validateTermAssignment({
      collectionSlug: collection.slug,
      assignedTerms,
    })

    if (!validation.valid) {
      throw new ValidationError({
        collection: collection.slug,
        errors: [{ message: validation.message, path: 'terms' }],
        req,
      })
    }

    return data
  }
}

export function createTermsAfterChangeHook(): CollectionAfterChangeHook {
  return async ({ doc, req }) => {
    const record = doc as Record<string, unknown> | undefined
    const termIds = extractTermIds(record?.terms)
    if (termIds.length === 0) {
      return doc
    }

    const unlockedTerms = await req.payload.find({
      collection: 'terms',
      where: {
        and: [
          {
            id: {
              in: termIds,
            },
          },
          {
            slugLocked: {
              not_equals: true,
            },
          },
        ],
      },
      depth: 0,
      limit: termIds.length,
      overrideAccess: true,
      req,
    })

    for (const term of unlockedTerms.docs) {
      await req.payload.update({
        collection: 'terms',
        id: term.id,
        data: {
          slugLocked: true,
        },
        context: {
          lockTermSlug: true,
        },
        overrideAccess: true,
        req,
      })
    }

    return doc
  }
}
