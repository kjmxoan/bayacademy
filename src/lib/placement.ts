import type { Payload, Where } from 'payload'

import {
  computeClassStatus,
  isClassPubliclyListed,
  isClassPublishStatus,
  resolvePublishStatus,
} from '@/domain/class'
import {
  type PlacementAutoCandidate,
  type PlacementBackgroundVideoAsset,
  type PlacementContentType,
  type PlacementManualItem,
  type ResolvedPlacementItem,
  resolveSlot,
} from '@/domain/placement'
import { getTermWithDescendantIds } from '@/domain/taxonomy'
import { extractRelationId } from '@/lib/seo'
import { type DateInput } from '@/lib/time'
import type { SiteSetting, Slot } from '@/payload-types'

type ConcreteContentCollection =
  | 'courses'
  | 'classes'
  | 'posts'
  | 'projects'
  | 'student-stories'
  | 'services'
  | 'testimonials'
  | 'people'
  | 'pages'

const CONCRETE_COLLECTIONS = new Set<string>([
  'courses',
  'classes',
  'posts',
  'projects',
  'student-stories',
  'services',
  'testimonials',
  'people',
  'pages',
])

const TAXONOMY_FILTERABLE_COLLECTIONS = new Set<string>([
  'courses',
  'posts',
  'projects',
  'services',
])

function extractPlacementBackgroundVideo(raw: unknown): PlacementBackgroundVideoAsset | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const doc = raw as Record<string, unknown>
  const url = typeof doc.url === 'string' ? doc.url.trim() : ''
  if (!url) {
    return null
  }
  const alt = typeof doc.alt === 'string' ? doc.alt.trim() : ''
  return {
    url,
    alt,
    width: typeof doc.width === 'number' ? doc.width : null,
    height: typeof doc.height === 'number' ? doc.height : null,
    durationSeconds: typeof doc.durationSeconds === 'number' ? doc.durationSeconds : null,
  }
}

function isConcreteCollection(value: string): value is ConcreteContentCollection {
  return CONCRETE_COLLECTIONS.has(value)
}

function isDocPublished(contentType: PlacementContentType, doc: Record<string, unknown>): boolean {
  if (contentType === 'classes') {
    const effective = resolvePublishStatus({
      _status: doc._status === 'published' ? 'published' : 'draft',
      publishStatus: isClassPublishStatus(doc.publishStatus) ? doc.publishStatus : null,
    })
    return effective === 'published'
  }
  return doc._status === 'published'
}

function resolveAutoSort(
  collection: ConcreteContentCollection,
  sortBy: string | null | undefined,
): string {
  if (sortBy === 'startDateAsc' && collection === 'classes') {
    return 'startDate'
  }
  if (sortBy === 'titleAsc') {
    if (collection === 'people' || collection === 'classes') {
      return 'name'
    }
    if (collection === 'testimonials') {
      return 'authorName'
    }
    return 'title'
  }
  return '-createdAt'
}

export interface ResolveSlotDbOptions {
  now?: DateInput
  courseId?: number | string
  depth?: number
  preloadedSettings?: SiteSetting | null
  preloadedSlot?: Slot | null
  hasPreloadedSlot?: boolean
}

export interface ResolveSlotDbResult<TData = Record<string, unknown>> {
  slot: Slot | null
  items: ResolvedPlacementItem<TData>[]
}

/**
 * Separate DB query layer for E3-02:
 * Loads slot configuration, feature flags, manual placement items, and auto-rule candidates
 * from PostgreSQL via Payload Local API, then delegates 100% of filtering/sorting/merging
 * to pure `resolveSlot()`.
 */
export async function resolveSlotFromDb<TData = Record<string, unknown>>(
  payload: Payload,
  slotKey: string,
  options: ResolveSlotDbOptions = {},
): Promise<ResolveSlotDbResult<TData>> {
  const now = options.now ?? new Date()

  const [settings, slot] = await Promise.all([
    options.preloadedSettings
      ? Promise.resolve(options.preloadedSettings)
      : payload.findGlobal({
          slug: 'site-settings',
          depth: 0,
          overrideAccess: true,
        }),
    options.hasPreloadedSlot
      ? Promise.resolve(options.preloadedSlot ?? null)
      : payload
          .find({
            collection: 'slots',
            where: { key: { equals: slotKey } },
            limit: 1,
            depth: 0,
            overrideAccess: true,
          })
          .then((res) => res.docs[0] ?? null),
  ])

  if (!slot) {
    return { slot: null, items: [] }
  }

  const features = {
    store: settings.features?.store === true,
  }

  if (!slot.enabled) {
    return { slot, items: [] }
  }

  const queryDepth = options.depth ?? 2

  // 1. Load manual placement items for this slot
  const manualItems: PlacementManualItem<TData>[] = []
  if (slot.mode === 'manual' || slot.mode === 'mixed') {
    const foundManual = await payload.find({
      collection: 'placement-items',
      where: { slot: { equals: slot.id } },
      limit: 200,
      depth: queryDepth,
      overrideAccess: true,
    })

    for (const rawItem of foundManual.docs) {
      const content = rawItem.content
      if (!content || typeof content !== 'object') {
        continue
      }
      const contentType = content.relationTo as PlacementContentType
      const rawDoc = content.value
      if (!rawDoc || typeof rawDoc !== 'object') {
        continue
      }
      const docRecord = rawDoc as unknown as Record<string, unknown>
      const contentId = docRecord.id as number | string | undefined
      if (contentId === undefined) {
        continue
      }

      // Contextual filter for course slots (e.g. course.stories / course.testimonials)
      if (options.courseId !== undefined && 'course' in docRecord) {
        const docCourseId = extractRelationId(docRecord.course)
        if (docCourseId === undefined || String(docCourseId) !== String(options.courseId)) {
          continue
        }
      }

      const backgroundVideo = extractPlacementBackgroundVideo(rawItem.backgroundVideo)
      const backgroundVideoMobile = backgroundVideo
        ? extractPlacementBackgroundVideo(rawItem.backgroundVideoMobile)
        : null

      manualItems.push({
        id: rawItem.id,
        contentType,
        contentId,
        published: isDocPublished(contentType, docRecord),
        enabled: rawItem.enabled !== false,
        order: rawItem.order,
        startAt: rawItem.startAt,
        endAt: rawItem.endAt,
        createdAt: rawItem.createdAt,
        backgroundVideo,
        backgroundVideoMobile,
        data: docRecord as TData,
      })
    }
  }

  // 2. Load auto-rule candidates if slot mode is `auto` or `mixed`
  const autoCandidates: PlacementAutoCandidate<TData>[] = []
  const sourceType = slot.autoRule?.sourceType
  if (
    (slot.mode === 'auto' || slot.mode === 'mixed') &&
    typeof sourceType === 'string' &&
    isConcreteCollection(sourceType)
  ) {
    const whereClauses: Where[] = [
      {
        _status: {
          equals: 'published',
        },
      },
    ]

    if (
      options.courseId !== undefined &&
      (sourceType === 'student-stories' ||
        sourceType === 'testimonials' ||
        sourceType === 'classes')
    ) {
      whereClauses.push({
        course: {
          equals: options.courseId,
        },
      })
    }

    const filterTermId = extractRelationId(slot.autoRule?.term)
    if (filterTermId !== undefined && TAXONOMY_FILTERABLE_COLLECTIONS.has(sourceType)) {
      const allTerms = await payload.find({
        collection: 'terms',
        limit: 1000,
        depth: 0,
        overrideAccess: true,
      })
      const nodes = allTerms.docs.map((term) => ({
        id: term.id,
        vocabularyId: extractRelationId(term.vocabulary) ?? 0,
        slug: term.slug,
        parentId: extractRelationId(term.parent) ?? null,
        visible: term.visible,
        order: term.order,
      }))
      const matchingTermIds = getTermWithDescendantIds(nodes, filterTermId, { onlyVisible: true })
      if (matchingTermIds.length > 0) {
        whereClauses.push({
          terms: {
            in: matchingTermIds,
          },
        })
      } else {
        // Hidden/non-existent term matches nothing
        return {
          slot,
          items: resolveSlot({
            slot: {
              key: slot.key,
              enabled: slot.enabled,
              mode: slot.mode,
              allowedTypes: slot.allowedTypes as PlacementContentType[],
              limit: slot.limit,
            },
            manualItems,
            autoCandidates: [],
            now,
            features,
          }),
        }
      }
    }

    const sort = resolveAutoSort(sourceType, slot.autoRule?.sortBy)
    const foundAuto = await payload.find({
      collection: sourceType,
      where: whereClauses.length === 1 ? whereClauses[0] : { and: whereClauses },
      sort,
      limit: Math.max(slot.limit * 3, 24),
      depth: queryDepth,
      overrideAccess: true,
    })

    for (const rawDoc of foundAuto.docs) {
      const docRecord = rawDoc as unknown as Record<string, unknown>
      const contentId = docRecord.id as number | string | undefined
      if (contentId === undefined) {
        continue
      }

      if (sourceType === 'classes' && slot.autoRule?.statusFilter === 'upcoming_classes') {
        const computed = computeClassStatus(
          {
            _status: docRecord._status === 'published' ? 'published' : 'draft',
            publishStatus: isClassPublishStatus(docRecord.publishStatus)
              ? docRecord.publishStatus
              : null,
            startDate: docRecord.startDate as DateInput,
            endDate: (docRecord.endDate as DateInput | null | undefined) ?? null,
            registrationDeadline:
              (docRecord.registrationDeadline as DateInput | null | undefined) ?? null,
            capacity: typeof docRecord.capacity === 'number' ? docRecord.capacity : 0,
            manuallyClosed: docRecord.manuallyClosed === true,
            postponed: docRecord.postponed === true,
          },
          { now, seatsTaken: 0 },
        )
        if (!isClassPubliclyListed(computed)) {
          continue
        }
      }

      if (slot.autoRule?.statusFilter === 'featured_video') {
        const videos = Array.isArray(docRecord.videos) ? docRecord.videos : []
        if (videos.length === 0) {
          continue
        }
      }

      autoCandidates.push({
        contentType: sourceType,
        contentId,
        published: isDocPublished(sourceType, docRecord),
        data: docRecord as TData,
      })
    }
  }

  const items = resolveSlot({
    slot: {
      key: slot.key,
      enabled: slot.enabled,
      mode: slot.mode,
      allowedTypes: slot.allowedTypes as PlacementContentType[],
      limit: slot.limit,
    },
    manualItems,
    autoCandidates,
    now,
    features,
  })

  return { slot, items }
}
