import { APIError, type CollectionConfig, ValidationError } from 'payload'

import { taxonomyAccess } from '@/access'
import { ADMIN_GROUPS, hideUnlessEditorOrAdmin } from '@/collections/admin-groups'
import {
  detectParentCycle,
  formatTermHasChildrenError,
  formatTermInUseError,
  TAXONOMY_ERROR_CODES,
} from '@/domain/taxonomy'
import { countTermUsages } from '@/fields/terms'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { createSlugLockedField } from '@/hooks/slug'
import { extractRelationId } from '@/lib/seo'
import { isValidSlug, slugifyVi } from '@/lib/slug'

function validateOrderInteger(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return 'Thứ tự hiển thị phải là số nguyên.'
  }
  return true
}

export const Terms: CollectionConfig = {
  slug: 'terms',
  labels: {
    singular: 'Mục phân loại',
    plural: 'Mục phân loại',
  },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'vocabulary', 'parent', 'order', 'visible'],
    group: ADMIN_GROUPS.ADVANCED,
    hidden: hideUnlessEditorOrAdmin,
    description:
      'Quản lý các mục phân loại dạng cây theo từng bộ phân loại. Không xóa mục đang được nội dung dùng — hãy tắt Hiển thị để ẩn.',
  },
  access: taxonomyAccess,
  hooks: {
    beforeValidate: [
      async ({ collection, context, data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined

        const originalId = originalRecord?.id as number | string | undefined
        const currentSlug =
          typeof originalRecord?.slug === 'string' ? originalRecord.slug : undefined
        const wasLocked = operation === 'update' && originalRecord?.slugLocked === true

        // Resolve effective vocabulary ID
        const rawVocabulary =
          data.vocabulary !== undefined ? data.vocabulary : originalRecord?.vocabulary
        const vocabularyId = extractRelationId(rawVocabulary)

        // Resolve & validate slug
        const rawNextSlug = typeof data.slug === 'string' ? data.slug.trim() : undefined
        let resolvedSlug = rawNextSlug
        if (!resolvedSlug) {
          if (operation === 'update' && currentSlug) {
            resolvedSlug = currentSlug
          } else if (typeof data.name === 'string' && data.name.trim().length > 0) {
            resolvedSlug = slugifyVi(data.name)
          }
        }

        if (resolvedSlug !== undefined) {
          if (!isValidSlug(resolvedSlug)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message:
                    'Slug chỉ gồm chữ thường không dấu, chữ số và dấu gạch ngang (ví dụ: chung-chi-uav).',
                  path: 'slug',
                },
              ],
              req,
            })
          }
          data.slug = resolvedSlug
        }

        // Enforce slug immutability once term has been used by any content
        let hasLiveUsage = false
        if (
          operation === 'update' &&
          originalId !== undefined &&
          currentSlug &&
          resolvedSlug &&
          resolvedSlug !== currentSlug
        ) {
          if (!wasLocked) {
            const usage = await countTermUsages(req, originalId)
            hasLiveUsage = usage.total > 0
          }
          if (wasLocked || hasLiveUsage) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: `${TAXONOMY_ERROR_CODES.TERM_SLUG_LOCKED}: Không thể đổi slug của mục phân loại sau khi đã được nội dung sử dụng.`,
                  path: 'slug',
                },
              ],
              req,
            })
          }
        }

        // Never allow resetting slugLocked back to false; only allow setting true via trusted lock context or live usage
        const shouldLockNow =
          Boolean((context as Record<string, unknown> | undefined)?.lockTermSlug) || hasLiveUsage
        data.slugLocked = wasLocked || shouldLockNow

        // Enforce slug uniqueness within the same vocabulary
        if (vocabularyId !== undefined && resolvedSlug) {
          const duplicateQuery = await req.payload.find({
            collection: 'terms',
            where: {
              and: [
                {
                  vocabulary: {
                    equals: vocabularyId,
                  },
                },
                {
                  slug: {
                    equals: resolvedSlug,
                  },
                },
                ...(originalId !== undefined
                  ? [
                      {
                        id: {
                          not_equals: originalId,
                        },
                      },
                    ]
                  : []),
              ],
            },
            limit: 1,
            depth: 0,
            overrideAccess: true,
            req,
          })

          if (duplicateQuery.totalDocs > 0) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: `Slug "${resolvedSlug}" đã tồn tại trong cùng bộ phân loại.`,
                  path: 'slug',
                },
              ],
              req,
            })
          }
        }

        // Validate parent hierarchy, vocabulary consistency, and cycle prevention
        const rawParent = data.parent !== undefined ? data.parent : originalRecord?.parent
        const parentId = extractRelationId(rawParent)

        if (parentId !== undefined && vocabularyId !== undefined) {
          const vocabDoc = await req.payload.findByID({
            collection: 'vocabularies',
            id: vocabularyId,
            depth: 0,
            overrideAccess: true,
            req,
          })

          if (!vocabDoc.hierarchical) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: `${TAXONOMY_ERROR_CODES.TERM_HIERARCHY_NOT_ALLOWED}: Bộ phân loại "${vocabDoc.name}" không hỗ trợ phân cấp cha – con.`,
                  path: 'parent',
                },
              ],
              req,
            })
          }

          const parentDoc = await req.payload.findByID({
            collection: 'terms',
            id: parentId,
            depth: 0,
            overrideAccess: true,
            req,
          })

          const parentVocabId = extractRelationId(parentDoc.vocabulary)
          if (parentVocabId === undefined || String(parentVocabId) !== String(vocabularyId)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: `${TAXONOMY_ERROR_CODES.TERM_PARENT_VOCABULARY_MISMATCH}: Mục cha phải thuộc cùng bộ phân loại.`,
                  path: 'parent',
                },
              ],
              req,
            })
          }

          if (operation === 'update' && originalId !== undefined) {
            const siblingTerms = await req.payload.find({
              collection: 'terms',
              where: {
                vocabulary: {
                  equals: vocabularyId,
                },
              },
              limit: 1000,
              depth: 0,
              overrideAccess: true,
              req,
            })

            const nodes = siblingTerms.docs.map((item) => ({
              id: item.id,
              parentId: extractRelationId(item.parent) ?? null,
            }))

            if (
              detectParentCycle({ termId: originalId, proposedParentId: parentId, terms: nodes })
            ) {
              throw new ValidationError({
                collection: collection.slug,
                errors: [
                  {
                    message: `${TAXONOMY_ERROR_CODES.TERM_CYCLE_DETECTED}: Không thể chọn mục cha gây vòng lặp cha – con.`,
                    path: 'parent',
                  },
                ],
                req,
              })
            }
          }
        }

        return data
      },
    ],
    afterChange: [createRevalidateAfterChangeHook('terms')],
    afterDelete: [createRevalidateAfterDeleteHook('terms')],
    beforeDelete: [
      async ({ id, req }) => {
        const termDoc = await req.payload
          .findByID({
            collection: 'terms',
            id,
            depth: 0,
            overrideAccess: true,
            req,
          })
          .catch(() => null)

        const usage = await countTermUsages(req, id)
        if (usage.total > 0) {
          throw new APIError(
            formatTermInUseError({
              termName: termDoc?.name,
              totalUsageCount: usage.total,
              breakdown: usage.breakdown,
            }),
            400,
          )
        }

        const childCount = await req.payload.count({
          collection: 'terms',
          where: {
            parent: {
              equals: id,
            },
          },
          overrideAccess: true,
          req,
        })

        if (childCount.totalDocs > 0) {
          throw new APIError(
            formatTermHasChildrenError({
              termName: termDoc?.name,
              childCount: childCount.totalDocs,
            }),
            400,
          )
        }
      },
    ],
  },
  fields: [
    {
      name: 'vocabulary',
      type: 'relationship',
      relationTo: 'vocabularies',
      label: 'Bộ phân loại',
      required: true,
      index: true,
      admin: {
        description: 'Chọn bộ phân loại mà mục này thuộc về (ví dụ: Lĩnh vực, Loại job).',
      },
    },
    {
      name: 'name',
      type: 'text',
      label: 'Tên mục phân loại',
      required: true,
      admin: {
        description:
          'Tên hiển thị trên menu, bộ lọc và thẻ nội dung (có thể đổi mà không đổi URL nội dung).',
      },
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Đường dẫn',
      required: true,
      index: true,
      admin: {
        description:
          'Duy nhất trong cùng bộ phân loại. Tự tạo từ tên khi tạo mới; tự khóa sau khi có nội dung sử dụng.',
      },
    },
    createSlugLockedField(),
    {
      name: 'parent',
      type: 'relationship',
      relationTo: 'terms',
      label: 'Mục phân loại cha',
      index: true,
      admin: {
        description:
          'Chọn mục cha cùng bộ phân loại nếu bộ phân loại cho phép cây cha – con (tự chặn vòng lặp).',
      },
    },
    {
      name: 'order',
      type: 'number',
      label: 'Thứ tự hiển thị',
      defaultValue: 0,
      validate: validateOrderInteger,
      admin: {
        description: 'Số nguyên nhỏ hơn đứng trước khi hiển thị bộ lọc và danh sách.',
      },
    },
    {
      name: 'visible',
      type: 'checkbox',
      label: 'Hiển thị công khai',
      required: true,
      defaultValue: true,
      admin: {
        description:
          'Tắt để ẩn mục phân loại khỏi website thay vì xóa khi đang có nội dung sử dụng.',
      },
    },
    {
      name: 'description',
      type: 'textarea',
      label: 'Mô tả mục phân loại',
      admin: {
        description: 'Mô tả ngắn giới thiệu nhóm khóa học hoặc nhóm nội dung này (tùy chọn).',
      },
    },
    {
      name: 'icon',
      type: 'text',
      label: 'Biểu tượng',
      admin: {
        description: 'Tên biểu tượng giao diện tùy chọn (ví dụ: compass, drone, video).',
      },
    },
  ],
}
