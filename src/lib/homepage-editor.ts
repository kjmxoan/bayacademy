import type { Payload, Where } from 'payload'
import { z } from 'zod'

import { isAdminUser } from '@/access'
import {
  computeClassStatus,
  isClassPubliclyListed,
  isClassPublishStatus,
  resolvePublishStatus,
} from '@/domain/class'
import {
  type PlacementAutoCandidate,
  type PlacementContentType,
  type PlacementManualItem,
  resolveSlot,
} from '@/domain/placement'
import { getTermWithDescendantIds } from '@/domain/taxonomy'
import { revalidatePublicCache } from '@/lib/cache'
import {
  HERO_SECONDARY_CTA_MODES,
  type HeroSecondaryCtaMode,
  HOME_SLOT_KEYS,
  type HomeSlotKey,
  normalizeHeroSecondaryCtaMode,
} from '@/lib/home-props'
import {
  buildHomepageEditorViewData,
  canAccessHomepageEditor,
  type ConcreteHomepageCollection,
  CONTENT_TYPE_LABELS,
  filterHomepageBackgroundMedia,
  type HomepageEditorActiveItem,
  type HomepageEditorCampaignConfig,
  type HomepageEditorExploreItem,
  type HomepageEditorManualItem,
  type HomepageEditorMediaOption,
  type HomepageEditorProofConfig,
  type HomepageEditorRawBlockInput,
  type HomepageEditorRawHeroMedia,
  type HomepageEditorSimpleOption,
  type HomepageEditorVideoOption,
  type HomepageEditorViewData,
  type HomepageSelectableDocOption,
  type HomepageTrustStatItem,
  type SlotMode,
} from '@/lib/homepage-editor-shared'
import { extractMediaAsset } from '@/lib/media-asset'
import { extractRelationId } from '@/lib/seo'
import { fetchPublicHomepageSiteMetadata } from '@/lib/site-seo'
import type { DateInput } from '@/lib/time'
import type { BackgroundVideo, Media, PlacementItem, Slot, User } from '@/payload-types'

export * from '@/lib/homepage-editor-shared'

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

const HOME_SLOT_KEY_SET = new Set<string>(HOME_SLOT_KEYS)

export type HomepageEditorErrorCode = 'FORBIDDEN' | 'INVALID_INPUT' | 'NOT_FOUND'

export class HomepageEditorError extends Error {
  readonly code: HomepageEditorErrorCode

  constructor(code: HomepageEditorErrorCode, message: string) {
    super(message)
    this.name = 'HomepageEditorError'
    this.code = code
  }
}

export function assertHomepageEditorAccess(user: unknown): User {
  if (!canAccessHomepageEditor(user)) {
    throw new HomepageEditorError(
      'FORBIDDEN',
      'Chỉ Quản trị viên và Biên tập viên mới có quyền chỉnh sửa Trang chủ.',
    )
  }
  return user as User
}

function isConcreteCollection(value: string): value is ConcreteHomepageCollection {
  return CONCRETE_COLLECTIONS.has(value)
}

function extractDocTitle(contentType: string, doc: Record<string, unknown>): string {
  const candidates =
    contentType === 'people' || contentType === 'classes'
      ? [doc.name, doc.title]
      : contentType === 'testimonials'
        ? [doc.authorName, doc.quote, doc.title]
        : [doc.title, doc.name]
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim()
    }
  }
  const id = doc.id
  return `${CONTENT_TYPE_LABELS[contentType] ?? contentType} #${String(id ?? '')}`
}

function extractDocThumbnail(doc: Record<string, unknown>): {
  url: string | null
  alt: string | null
} {
  const asset =
    extractMediaAsset(doc.heroImage, 'thumbnail') ??
    extractMediaAsset(doc.cover, 'thumbnail') ??
    extractMediaAsset(doc.avatar, 'thumbnail') ??
    extractMediaAsset(doc.heroImage, 'card') ??
    extractMediaAsset(doc.cover, 'card') ??
    extractMediaAsset(doc.avatar, 'card')
  if (asset) {
    return { url: asset.url, alt: asset.alt || null }
  }
  if (Array.isArray(doc.gallery) && doc.gallery[0] && typeof doc.gallery[0] === 'object') {
    const first = extractMediaAsset((doc.gallery[0] as Record<string, unknown>).image, 'thumbnail')
    if (first) {
      return { url: first.url, alt: first.alt || null }
    }
  }
  return { url: null, alt: null }
}

function isDocPublished(contentType: string, doc: Record<string, unknown>): boolean {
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
  collection: ConcreteHomepageCollection,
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

function resolveDocImageField(contentType: string): 'heroImage' | 'cover' | null {
  if (contentType === 'courses') return 'heroImage'
  if (contentType === 'projects') return 'cover'
  return null
}

function extractPopulatedMedia(
  raw: unknown,
): { id: number; url: string | null; alt: string | null } | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const doc = raw as Record<string, unknown>
  const id = typeof doc.id === 'number' ? doc.id : null
  if (id === null) {
    return null
  }
  const asset = extractMediaAsset(raw, 'card') ?? extractMediaAsset(raw, 'hero')
  return {
    id,
    url: asset?.url ?? (typeof doc.url === 'string' ? doc.url : null),
    alt: asset?.alt ?? (typeof doc.alt === 'string' ? doc.alt : null),
  }
}

function extractPopulatedVideo(raw: unknown): {
  id: number
  title: string
  url: string | null
  durationSeconds: number | null
} | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const doc = raw as Record<string, unknown>
  const id = typeof doc.id === 'number' ? doc.id : null
  if (id === null) {
    return null
  }
  return {
    id,
    title: typeof doc.title === 'string' && doc.title.trim() ? doc.title.trim() : `Video #${id}`,
    url: typeof doc.url === 'string' && doc.url.trim() ? doc.url.trim() : null,
    durationSeconds: typeof doc.durationSeconds === 'number' ? doc.durationSeconds : null,
  }
}

/**
 * Loads all homepage editor view data via Payload Local API strictly with `overrideAccess: false`
 * scoped to the signed-in Admin or Editor user.
 */
export async function loadHomepageEditorData(
  payload: Payload,
  user: unknown,
  now: Date = new Date(),
): Promise<HomepageEditorViewData> {
  const actor = assertHomepageEditorAccess(user)

  const [
    slotsRes,
    bgVideosRes,
    mediaRes,
    siteSettingsMeta,
    publishedCoursesRes,
    publishedStoriesRes,
    publishedPeopleRes,
  ] = await Promise.all([
    payload.find({
      collection: 'slots',
      where: { key: { in: [...HOME_SLOT_KEYS] } },
      limit: HOME_SLOT_KEYS.length + 5,
      depth: 2,
      user: actor,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'background-videos',
      sort: '-createdAt',
      limit: 100,
      depth: 0,
      user: actor,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'media',
      where: { mimeType: { like: 'image/' } },
      sort: '-createdAt',
      limit: 100,
      depth: 0,
      user: actor,
      overrideAccess: false,
    }),
    isAdminUser(actor)
      ? payload
          .findGlobal({
            slug: 'site-settings',
            depth: 0,
            user: actor,
            overrideAccess: false,
          })
          .then((settings) => {
            const excludedIds = new Set<number>()
            for (const rawBrandMedia of [
              settings.seo?.logo,
              settings.seo?.logoOnDark,
              settings.seo?.favicon,
            ]) {
              const id = extractRelationId(rawBrandMedia)
              if (typeof id === 'number') {
                excludedIds.add(id)
              }
            }
            const trustStats: HomepageTrustStatItem[] = Array.isArray(settings.trustStats)
              ? settings.trustStats
                  .filter((row): row is { id?: string | null; value: string; label: string } =>
                    Boolean(row && typeof row.value === 'string' && typeof row.label === 'string'),
                  )
                  .map((row) => ({
                    ...(typeof row.id === 'string' && row.id.trim() ? { id: row.id } : {}),
                    value: row.value,
                    label: row.label,
                  }))
              : []
            return {
              storeFeatureEnabled: settings.features?.store === true,
              excludedBrandMediaIds: excludedIds,
              trustStats,
            }
          })
          .catch(() => ({
            storeFeatureEnabled: false,
            excludedBrandMediaIds: new Set<number>(),
            trustStats: [] as HomepageTrustStatItem[],
          }))
      : fetchPublicHomepageSiteMetadata(payload).catch(() => ({
          storeFeatureEnabled: false,
          excludedBrandMediaIds: new Set<number>(),
          trustStats: [] as HomepageTrustStatItem[],
        })),
    payload.find({
      collection: 'courses',
      where: { _status: { equals: 'published' } },
      sort: 'title',
      limit: 100,
      depth: 0,
      user: actor,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'student-stories',
      where: {
        and: [{ _status: { equals: 'published' } }, { consentConfirmed: { equals: true } }],
      },
      sort: '-publishedAt',
      limit: 100,
      depth: 0,
      user: actor,
      overrideAccess: false,
    }),
    payload.find({
      collection: 'people',
      where: { _status: { equals: 'published' } },
      sort: 'name',
      limit: 100,
      depth: 0,
      user: actor,
      overrideAccess: false,
    }),
  ])

  const { storeFeatureEnabled, excludedBrandMediaIds, trustStats } = siteSettingsMeta

  const slotIds = slotsRes.docs.map((slot) => slot.id)
  const placementItemsRes =
    slotIds.length > 0
      ? await payload.find({
          collection: 'placement-items',
          where: { slot: { in: slotIds } },
          limit: 300,
          depth: 2,
          user: actor,
          overrideAccess: false,
        })
      : { docs: [] as PlacementItem[] }

  const itemsBySlotId = new Map<number, PlacementItem[]>()
  for (const item of placementItemsRes.docs) {
    const slotId = extractRelationId(item.slot)
    if (typeof slotId !== 'number') {
      continue
    }
    const bucket = itemsBySlotId.get(slotId) ?? []
    bucket.push(item)
    itemsBySlotId.set(slotId, bucket)
  }

  const needsTerms = slotsRes.docs.some(
    (slot) =>
      (slot.mode === 'auto' || slot.mode === 'mixed') &&
      extractRelationId(slot.autoRule?.term) !== undefined,
  )
  const allTerms = needsTerms
    ? await payload
        .find({
          collection: 'terms',
          limit: 1000,
          depth: 0,
          user: actor,
          overrideAccess: false,
        })
        .then((res) =>
          res.docs.map((term) => ({
            id: term.id,
            vocabularyId: extractRelationId(term.vocabulary) ?? 0,
            slug: term.slug,
            parentId: extractRelationId(term.parent) ?? null,
            visible: term.visible,
            order: term.order,
          })),
        )
    : []

  const rawBlocks: HomepageEditorRawBlockInput[] = await Promise.all(
    slotsRes.docs
      .filter((slot) => HOME_SLOT_KEY_SET.has(slot.key))
      .map(async (slot): Promise<HomepageEditorRawBlockInput> => {
        const slotKey = slot.key as HomeSlotKey
        const slotPlacementDocs = itemsBySlotId.get(slot.id) ?? []

        const manualItemsForResolve: PlacementManualItem<Record<string, unknown>>[] = []
        const manualItemsList: HomepageEditorManualItem[] = []

        for (const rawItem of slotPlacementDocs) {
          const content = rawItem.content
          if (!content || typeof content !== 'object') {
            continue
          }
          const contentType = String(content.relationTo) as PlacementContentType
          const rawDoc = content.value
          if (!rawDoc || typeof rawDoc !== 'object') {
            continue
          }
          const docRecord = rawDoc as unknown as Record<string, unknown>
          const docId = docRecord.id as number | string | undefined
          if (docId === undefined) {
            continue
          }

          const title = extractDocTitle(contentType, docRecord)
          const thumb = extractDocThumbnail(docRecord)

          manualItemsList.push({
            id: rawItem.id,
            contentType,
            docId,
            title,
            thumbnailUrl: thumb.url,
            order: typeof rawItem.order === 'number' ? rawItem.order : 0,
            enabled: rawItem.enabled !== false,
            startAt:
              typeof rawItem.startAt === 'string' && rawItem.startAt ? rawItem.startAt : null,
            endAt: typeof rawItem.endAt === 'string' && rawItem.endAt ? rawItem.endAt : null,
            note:
              typeof rawItem.note === 'string' && rawItem.note.trim() ? rawItem.note.trim() : null,
          })

          manualItemsForResolve.push({
            id: rawItem.id,
            contentType,
            contentId: docId,
            published: isDocPublished(contentType, docRecord),
            enabled: rawItem.enabled !== false,
            order: rawItem.order,
            startAt: rawItem.startAt,
            endAt: rawItem.endAt,
            createdAt: rawItem.createdAt,
            data: docRecord,
          })
        }

        const autoCandidates: PlacementAutoCandidate<Record<string, unknown>>[] = []
        const sourceType = slot.autoRule?.sourceType
        if (
          slot.enabled &&
          (slot.mode === 'auto' || slot.mode === 'mixed') &&
          typeof sourceType === 'string' &&
          isConcreteCollection(sourceType)
        ) {
          const whereClauses: Where[] = [{ _status: { equals: 'published' } }]
          const filterTermId = extractRelationId(slot.autoRule?.term)
          let skipAutoQuery = false
          if (filterTermId !== undefined && TAXONOMY_FILTERABLE_COLLECTIONS.has(sourceType)) {
            const matchingTermIds = getTermWithDescendantIds(allTerms, filterTermId, {
              onlyVisible: true,
            })
            if (matchingTermIds.length > 0) {
              whereClauses.push({ terms: { in: matchingTermIds } })
            } else {
              skipAutoQuery = true
            }
          }

          if (!skipAutoQuery) {
            const foundAuto = await payload.find({
              collection: sourceType,
              where: whereClauses.length === 1 ? whereClauses[0] : { and: whereClauses },
              sort: resolveAutoSort(sourceType, slot.autoRule?.sortBy),
              limit: Math.max((slot.limit ?? 6) * 3, 24),
              depth: 2,
              user: actor,
              overrideAccess: false,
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
                data: docRecord,
              })
            }
          }
        }

        const resolved = resolveSlot({
          slot: {
            key: slot.key,
            enabled: slot.enabled !== false,
            mode: slot.mode,
            allowedTypes: (slot.allowedTypes ?? []) as PlacementContentType[],
            limit: slot.limit,
          },
          manualItems: manualItemsForResolve,
          autoCandidates,
          now,
          features: { store: storeFeatureEnabled },
        })

        let activeItems: HomepageEditorActiveItem[] = resolved.map((item) => {
          const thumb = extractDocThumbnail(item.data)
          return {
            contentType: item.contentType,
            docId: item.contentId,
            title: extractDocTitle(item.contentType, item.data),
            thumbnailUrl: thumb.url,
            thumbnailAlt: thumb.alt,
            source: item.source,
            placementItemId: typeof item.placementItemId === 'number' ? item.placementItemId : null,
          }
        })

        let campaignConfig: HomepageEditorCampaignConfig | null = null
        let exploreItems: HomepageEditorExploreItem[] = []
        let proofConfig: HomepageEditorProofConfig | null = null

        if (slotKey === 'home.campaign') {
          const cfg = slot.campaignConfig
          const rawCourses = Array.isArray(cfg?.courses) ? cfg.courses : []
          const courseIds: number[] = []
          const campaignPreviews: HomepageEditorActiveItem[] = []
          for (const rawCourse of rawCourses) {
            const id = extractRelationId(rawCourse)
            if (typeof id === 'number' && !courseIds.includes(id)) {
              courseIds.push(id)
              if (rawCourse && typeof rawCourse === 'object') {
                const rec = rawCourse as unknown as Record<string, unknown>
                const thumb = extractDocThumbnail(rec)
                campaignPreviews.push({
                  contentType: 'courses',
                  docId: id,
                  title: extractDocTitle('courses', rec),
                  thumbnailUrl: thumb.url,
                  thumbnailAlt: thumb.alt,
                  source: 'manual',
                  placementItemId: null,
                })
              }
            }
          }
          campaignConfig = {
            eyebrow: typeof cfg?.eyebrow === 'string' ? cfg.eyebrow : 'Đang tuyển sinh',
            secondaryCtaLabel:
              typeof cfg?.secondaryCtaLabel === 'string'
                ? cfg.secondaryCtaLabel
                : 'So sánh các hạng',
            secondaryCtaHref:
              typeof cfg?.secondaryCtaHref === 'string'
                ? cfg.secondaryCtaHref
                : '/courses/?linh-vuc=chung-chi-uav',
            footnote:
              typeof cfg?.footnote === 'string'
                ? cfg.footnote
                : 'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.',
            courseIds: courseIds.slice(0, 2),
          }
          if (campaignPreviews.length > 0) {
            activeItems = campaignPreviews.slice(0, 2)
          }
        } else if (slotKey === 'home.explore') {
          const rawExplore = Array.isArray(slot.exploreItems) ? slot.exploreItems : []
          exploreItems = rawExplore.slice(0, 4).map((row) => {
            const img = extractPopulatedMedia(row.image)
            const imgId = extractRelationId(row.image)
            return {
              ...(typeof row.id === 'string' && row.id ? { id: row.id } : {}),
              imageId: typeof imgId === 'number' ? imgId : (img?.id ?? null),
              imageUrl: img?.url ?? null,
              title: typeof row.title === 'string' ? row.title : '',
              description: typeof row.description === 'string' ? row.description : '',
              href: typeof row.href === 'string' ? row.href : '/',
            }
          })
          activeItems = exploreItems
            .filter(
              (item) => item.imageId !== null && item.title.trim() && item.href.startsWith('/'),
            )
            .map((item, idx) => ({
              contentType: 'pages',
              docId: item.id ?? `explore-${idx + 1}`,
              title: item.title,
              thumbnailUrl: item.imageUrl,
              thumbnailAlt: item.title,
              source: 'manual',
              placementItemId: null,
            }))
        } else if (slotKey === 'home.proof') {
          const cfg = slot.proofConfig
          const storyId = extractRelationId(cfg?.story)
          const personId = extractRelationId(cfg?.person)
          proofConfig = {
            storyId: typeof storyId === 'number' ? storyId : null,
            personId: typeof personId === 'number' ? personId : null,
          }
          const proofPreviews: HomepageEditorActiveItem[] = []
          if (cfg?.story && typeof cfg.story === 'object') {
            const rec = cfg.story as unknown as Record<string, unknown>
            const thumb = extractDocThumbnail(rec)
            proofPreviews.push({
              contentType: 'student-stories',
              docId: typeof storyId === 'number' ? storyId : 0,
              title: extractDocTitle('student-stories', rec),
              thumbnailUrl: thumb.url,
              thumbnailAlt: thumb.alt,
              source: 'manual',
              placementItemId: null,
            })
          }
          if (cfg?.person && typeof cfg.person === 'object') {
            const rec = cfg.person as unknown as Record<string, unknown>
            const thumb = extractDocThumbnail(rec)
            proofPreviews.push({
              contentType: 'people',
              docId: typeof personId === 'number' ? personId : 0,
              title: extractDocTitle('people', rec),
              thumbnailUrl: thumb.url,
              thumbnailAlt: thumb.alt,
              source: 'manual',
              placementItemId: null,
            })
          }
          activeItems = proofPreviews
        }

        let heroMedia: HomepageEditorRawHeroMedia | null = null
        if (slotKey === 'home.hero' || slotKey === 'home.showreel') {
          const sortedPlacementDocs = [...slotPlacementDocs].sort(
            (a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id - b.id,
          )
          const primaryPlacement =
            sortedPlacementDocs.find((item) => item.enabled !== false) ??
            sortedPlacementDocs[0] ??
            null

          if (
            primaryPlacement &&
            primaryPlacement.content &&
            typeof primaryPlacement.content === 'object'
          ) {
            const pType = String(primaryPlacement.content.relationTo)
            const pDoc =
              primaryPlacement.content.value && typeof primaryPlacement.content.value === 'object'
                ? (primaryPlacement.content.value as unknown as Record<string, unknown>)
                : null
            const pDocId = typeof pDoc?.id === 'number' ? pDoc.id : null
            const imageFieldName = resolveDocImageField(pType)
            const rawImage =
              imageFieldName && pDoc ? pDoc[imageFieldName] : (pDoc?.heroImage ?? pDoc?.cover)
            const bgImage = extractPopulatedMedia(rawImage)
            const desktopVideo = extractPopulatedVideo(primaryPlacement.backgroundVideo)
            const mobileVideo = desktopVideo
              ? extractPopulatedVideo(primaryPlacement.backgroundVideoMobile)
              : null

            heroMedia = {
              primaryPlacementItemId: primaryPlacement.id,
              primaryContentType: pType,
              primaryContentId: pDocId,
              primaryContentTitle: pDoc ? extractDocTitle(pType, pDoc) : null,
              imageFieldName,
              backgroundImageId: bgImage?.id ?? null,
              backgroundImageUrl: bgImage?.url ?? null,
              backgroundImageAlt: bgImage?.alt ?? null,
              desktopVideoId: desktopVideo?.id ?? null,
              desktopVideoTitle: desktopVideo?.title ?? null,
              desktopVideoUrl: desktopVideo?.url ?? null,
              desktopVideoDurationSeconds: desktopVideo?.durationSeconds ?? null,
              mobileVideoId: mobileVideo?.id ?? null,
              mobileVideoTitle: mobileVideo?.title ?? null,
              mobileVideoUrl: mobileVideo?.url ?? null,
            }
          }
        }

        return {
          slotKey,
          slotId: slot.id,
          slotLabel: slot.label,
          slotTitle: typeof slot.title === 'string' && slot.title.trim() ? slot.title.trim() : null,
          slotSubtitle:
            typeof slot.subtitle === 'string' && slot.subtitle.trim() ? slot.subtitle.trim() : null,
          displayOrder: typeof slot.displayOrder === 'number' ? slot.displayOrder : null,
          enabled: slot.enabled !== false,
          showBackdropMedia: slot.showBackdropMedia !== false,
          heroSecondaryCta: normalizeHeroSecondaryCtaMode(slot.heroSecondaryCta),
          mode: slot.mode,
          limit: slot.limit,
          allowedTypes: (slot.allowedTypes ?? []) as string[],
          activeItems,
          manualItems: manualItemsList,
          heroMedia,
          campaignConfig,
          exploreItems,
          proofConfig,
        }
      }),
  )

  const backgroundVideos: HomepageEditorVideoOption[] = bgVideosRes.docs.map(
    (doc: BackgroundVideo) => ({
      id: doc.id,
      title: doc.title?.trim() || doc.filename || `Video #${doc.id}`,
      url: doc.url ?? null,
      durationSeconds: typeof doc.durationSeconds === 'number' ? doc.durationSeconds : null,
      filesize: typeof doc.filesize === 'number' ? doc.filesize : null,
    }),
  )

  const filteredMediaDocs = filterHomepageBackgroundMedia(mediaRes.docs, excludedBrandMediaIds)

  const mediaItems: HomepageEditorMediaOption[] = filteredMediaDocs.map((doc: Media) => {
    const asset = extractMediaAsset(doc, 'thumbnail') ?? extractMediaAsset(doc, 'card')
    return {
      id: doc.id,
      alt: doc.alt?.trim() || doc.filename || `Ảnh #${doc.id}`,
      filename: doc.filename || `media-${doc.id}`,
      url: asset?.url ?? doc.url ?? null,
    }
  })

  const publishedCourses: HomepageEditorSimpleOption[] = publishedCoursesRes.docs.map((doc) => ({
    id: doc.id,
    label: doc.title,
    meta: doc.slug,
  }))

  const publishedConsentedStories: HomepageEditorSimpleOption[] = publishedStoriesRes.docs.map(
    (doc) => ({
      id: doc.id,
      label: doc.title,
      meta: doc.studentName,
    }),
  )

  const publishedPeople: HomepageEditorSimpleOption[] = publishedPeopleRes.docs.map((doc) => ({
    id: doc.id,
    label: doc.name,
    meta: doc.roleTitle ?? null,
  }))

  return buildHomepageEditorViewData({
    blocks: rawBlocks,
    backgroundVideos,
    mediaItems,
    publishedCourses,
    publishedConsentedStories,
    publishedPeople,
    storeFeatureEnabled,
    trustStats,
    canEditTrustStats: isAdminUser(actor),
  })
}

const toggleSlotSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  enabled: z.boolean(),
})

const toggleHeroBackdropMediaSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  showBackdropMedia: z.boolean(),
})

const updateHeroSecondaryCtaSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  heroSecondaryCta: z.enum(HERO_SECONDARY_CTA_MODES, {
    message: 'Giá trị nút phụ của hero không hợp lệ.',
  }),
})

const updateSlotSettingsSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  title: z.string().trim().max(160, 'Tiêu đề tối đa 160 ký tự.').optional().nullable(),
  subtitle: z.string().trim().max(400, 'Mô tả ngắn tối đa 400 ký tự.').optional().nullable(),
  mode: z.enum(['manual', 'auto', 'mixed']),
  limit: z.coerce
    .number()
    .int('Số mục hiển thị phải là số nguyên.')
    .min(1, 'Số mục hiển thị tối thiểu là 1.')
    .max(24, 'Số mục hiển thị tối đa là 24.'),
  enabled: z.boolean(),
  showBackdropMedia: z.boolean().optional(),
  heroSecondaryCta: z.enum(HERO_SECONDARY_CTA_MODES).optional(),
})

const updateHeroMediaSchema = z.object({
  slotKey: z.enum(['home.hero', 'home.showreel']),
  backgroundImageId: z.union([z.coerce.number().int().positive(), z.null()]).optional(),
  desktopVideoId: z.union([z.coerce.number().int().positive(), z.null()]),
  mobileVideoId: z.union([z.coerce.number().int().positive(), z.null()]),
})

const addSlotItemSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  collectionSlug: z.enum([
    'courses',
    'classes',
    'posts',
    'projects',
    'student-stories',
    'services',
    'testimonials',
    'people',
    'pages',
  ]),
  docId: z.coerce.number().int().positive('Vui lòng chọn nội dung cần ghim.'),
  order: z.coerce.number().int('Thứ tự phải là số nguyên.').min(0).max(999).default(1),
  enabled: z.boolean().default(true),
  note: z.string().trim().max(240).optional().nullable(),
})

const updateSlotItemSchema = z.object({
  placementItemId: z.coerce.number().int().positive('Mã mục hiển thị không hợp lệ.'),
  order: z.coerce.number().int('Thứ tự phải là số nguyên.').min(0).max(999).optional(),
  enabled: z.boolean().optional(),
})

const removeSlotItemSchema = z.object({
  placementItemId: z.coerce.number().int().positive('Mã mục hiển thị không hợp lệ.'),
})

const selectableDocsSchema = z.object({
  collectionSlug: z.enum([
    'courses',
    'classes',
    'posts',
    'projects',
    'student-stories',
    'services',
    'testimonials',
    'people',
    'pages',
  ]),
})

async function assertHomepageSlot(payload: Payload, slotId: number, actor: User): Promise<Slot> {
  const slot = await payload
    .findByID({
      collection: 'slots',
      id: slotId,
      depth: 0,
      user: actor,
      overrideAccess: false,
    })
    .catch(() => null)

  if (!slot || !HOME_SLOT_KEY_SET.has(slot.key)) {
    throw new HomepageEditorError('NOT_FOUND', 'Không tìm thấy khối hiển thị của trang chủ.')
  }
  return slot
}

export async function toggleHomepageSlotEnabled(
  payload: Payload,
  params: { user: unknown; slotId: number | string; enabled: boolean },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = toggleSlotSchema.safeParse({ slotId: params.slotId, enabled: params.enabled })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu bật/tắt khối không hợp lệ.',
    )
  }

  await assertHomepageSlot(payload, parsed.data.slotId, actor)

  const updated = await payload.update({
    collection: 'slots',
    id: parsed.data.slotId,
    data: { enabled: parsed.data.enabled },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

export async function toggleHomepageHeroBackdropMedia(
  payload: Payload,
  params: { user: unknown; slotId: number | string; showBackdropMedia: boolean },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = toggleHeroBackdropMediaSchema.safeParse({
    slotId: params.slotId,
    showBackdropMedia: params.showBackdropMedia,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu bật/tắt ảnh/video nền Hero không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  if (slot.key !== 'home.hero') {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Tùy chọn ảnh/video nền chỉ áp dụng cho khối Đầu trang (Hero).',
    )
  }

  const updated = await payload.update({
    collection: 'slots',
    id: parsed.data.slotId,
    data: { showBackdropMedia: parsed.data.showBackdropMedia },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

export async function updateHomepageHeroSecondaryCta(
  payload: Payload,
  params: { user: unknown; slotId: number | string; heroSecondaryCta: HeroSecondaryCtaMode },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateHeroSecondaryCtaSchema.safeParse({
    slotId: params.slotId,
    heroSecondaryCta: params.heroSecondaryCta,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Giá trị nút phụ của hero không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  if (slot.key !== 'home.hero') {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Tùy chọn nút phụ chỉ áp dụng cho khối Đầu trang (Hero).',
    )
  }

  const updated = await payload.update({
    collection: 'slots',
    id: parsed.data.slotId,
    data: { heroSecondaryCta: parsed.data.heroSecondaryCta },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

export async function updateHomepageSlotSettings(
  payload: Payload,
  params: {
    user: unknown
    slotId: number | string
    title?: string | null
    subtitle?: string | null
    mode: SlotMode
    limit: number | string
    enabled: boolean
    showBackdropMedia?: boolean
    heroSecondaryCta?: HeroSecondaryCtaMode
  },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateSlotSettingsSchema.safeParse({
    slotId: params.slotId,
    title: params.title ?? '',
    subtitle: params.subtitle ?? '',
    mode: params.mode,
    limit: params.limit,
    enabled: params.enabled,
    ...(params.showBackdropMedia !== undefined
      ? { showBackdropMedia: params.showBackdropMedia }
      : {}),
    ...(params.heroSecondaryCta !== undefined ? { heroSecondaryCta: params.heroSecondaryCta } : {}),
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Thông tin cấu hình khối không hợp lệ.',
    )
  }

  const existingSlot = await assertHomepageSlot(payload, parsed.data.slotId, actor)

  const updated = await payload.update({
    collection: 'slots',
    id: parsed.data.slotId,
    data: {
      title: parsed.data.title ?? '',
      subtitle: parsed.data.subtitle ?? '',
      mode: parsed.data.mode,
      limit: parsed.data.limit,
      enabled: parsed.data.enabled,
      ...(existingSlot.key === 'home.hero' && parsed.data.showBackdropMedia !== undefined
        ? { showBackdropMedia: parsed.data.showBackdropMedia }
        : {}),
      ...(existingSlot.key === 'home.hero' && parsed.data.heroSecondaryCta !== undefined
        ? { heroSecondaryCta: parsed.data.heroSecondaryCta }
        : {}),
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

export async function updateHomepageHeroMedia(
  payload: Payload,
  params: {
    user: unknown
    slotKey: string
    backgroundImageId?: number | string | null
    desktopVideoId: number | string | null
    mobileVideoId: number | string | null
  },
): Promise<void> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateHeroMediaSchema.safeParse({
    slotKey: params.slotKey,
    backgroundImageId:
      params.backgroundImageId === undefined || params.backgroundImageId === ''
        ? undefined
        : params.backgroundImageId,
    desktopVideoId: params.desktopVideoId === '' ? null : params.desktopVideoId,
    mobileVideoId: params.mobileVideoId === '' ? null : params.mobileVideoId,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Thông tin ảnh hoặc video nền không hợp lệ.',
    )
  }

  const { slotKey, backgroundImageId, desktopVideoId, mobileVideoId } = parsed.data
  if (mobileVideoId !== null && desktopVideoId === null) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Vui lòng chọn Video nền (desktop) trước khi chọn Video nền (mobile).',
    )
  }

  const slotsRes = await payload.find({
    collection: 'slots',
    where: { key: { equals: slotKey } },
    limit: 1,
    depth: 0,
    user: actor,
    overrideAccess: false,
  })
  const slot = slotsRes.docs[0]
  if (!slot) {
    throw new HomepageEditorError('NOT_FOUND', 'Không tìm thấy khối hiển thị tương ứng.')
  }

  const itemsRes = await payload.find({
    collection: 'placement-items',
    where: { slot: { equals: slot.id } },
    sort: 'order',
    limit: 20,
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  const primaryItem =
    itemsRes.docs.find((item) => item.enabled !== false) ?? itemsRes.docs[0] ?? null

  if (!primaryItem) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Khối này chưa có mục nội dung chính. Hãy bấm "Sửa nội dung" để ghim 1 mục trước khi gắn ảnh hoặc video nền.',
    )
  }

  const updatedItem = await payload.update({
    collection: 'placement-items',
    id: primaryItem.id,
    data: {
      backgroundVideo: desktopVideoId,
      backgroundVideoMobile: desktopVideoId !== null ? mobileVideoId : null,
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  if (
    backgroundImageId !== undefined &&
    primaryItem.content &&
    typeof primaryItem.content === 'object'
  ) {
    const relationTo = String(primaryItem.content.relationTo)
    const targetDocId = extractRelationId(primaryItem.content.value)
    if (typeof targetDocId === 'number') {
      if (relationTo === 'courses') {
        const updatedCourse = await payload.update({
          collection: 'courses',
          id: targetDocId,
          data: { heroImage: backgroundImageId },
          depth: 0,
          user: actor,
          overrideAccess: false,
        })
        revalidatePublicCache('courses', updatedCourse as unknown as Record<string, unknown>)
      } else if (relationTo === 'projects') {
        if (backgroundImageId === null) {
          throw new HomepageEditorError(
            'INVALID_INPUT',
            'Dự án bắt buộc phải có ảnh bìa, hãy chọn một ảnh khác thay vì bỏ trống.',
          )
        }
        const updatedProject = await payload.update({
          collection: 'projects',
          id: targetDocId,
          data: { cover: backgroundImageId },
          depth: 0,
          user: actor,
          overrideAccess: false,
        })
        revalidatePublicCache('projects', updatedProject as unknown as Record<string, unknown>)
      }
    }
  }

  revalidatePublicCache('placement-items', updatedItem as unknown as Record<string, unknown>)
  revalidatePublicCache('slots', slot as unknown as Record<string, unknown>)
}

export async function loadHomepageSelectableDocs(
  payload: Payload,
  params: { user: unknown; collectionSlug: string },
): Promise<HomepageSelectableDocOption[]> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = selectableDocsSchema.safeParse({ collectionSlug: params.collectionSlug })
  if (!parsed.success) {
    throw new HomepageEditorError('INVALID_INPUT', 'Loại nội dung không được hỗ trợ.')
  }

  const slug = parsed.data.collectionSlug
  const found = await payload.find({
    collection: slug,
    sort: '-updatedAt',
    limit: 50,
    depth: 1,
    user: actor,
    overrideAccess: false,
  })

  return found.docs.map((rawDoc) => {
    const record = rawDoc as unknown as Record<string, unknown>
    const thumb = extractDocThumbnail(record)
    const published = isDocPublished(slug, record)
    return {
      id: Number(record.id),
      title: extractDocTitle(slug, record),
      collectionSlug: slug,
      thumbnailUrl: thumb.url,
      statusLabel: published ? 'Đã xuất bản' : 'Bản nháp',
    }
  })
}

export async function addHomepageSlotItem(
  payload: Payload,
  params: {
    user: unknown
    slotId: number | string
    collectionSlug: string
    docId: number | string
    order?: number | string
    enabled?: boolean
    note?: string | null
  },
): Promise<PlacementItem> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = addSlotItemSchema.safeParse({
    slotId: params.slotId,
    collectionSlug: params.collectionSlug,
    docId: params.docId,
    order: params.order ?? 1,
    enabled: params.enabled ?? true,
    note: params.note ?? null,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu ghim nội dung không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  const allowedTypes = (slot.allowedTypes ?? []) as string[]
  if (!allowedTypes.includes(parsed.data.collectionSlug)) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      `Khối này không hỗ trợ loại nội dung "${CONTENT_TYPE_LABELS[parsed.data.collectionSlug] ?? parsed.data.collectionSlug}".`,
    )
  }

  const created = await payload.create({
    collection: 'placement-items',
    data: {
      slot: slot.id,
      content: {
        relationTo: parsed.data.collectionSlug,
        value: parsed.data.docId,
      },
      order: parsed.data.order,
      enabled: parsed.data.enabled,
      ...(parsed.data.note ? { note: parsed.data.note } : {}),
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('placement-items', created as unknown as Record<string, unknown>)
  return created
}

export async function updateHomepageSlotItem(
  payload: Payload,
  params: {
    user: unknown
    placementItemId: number | string
    order?: number | string
    enabled?: boolean
  },
): Promise<PlacementItem> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateSlotItemSchema.safeParse({
    placementItemId: params.placementItemId,
    order: params.order,
    enabled: params.enabled,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu cập nhật mục hiển thị không hợp lệ.',
    )
  }

  const existing = await payload
    .findByID({
      collection: 'placement-items',
      id: parsed.data.placementItemId,
      depth: 0,
      user: actor,
      overrideAccess: false,
    })
    .catch(() => null)
  if (!existing) {
    throw new HomepageEditorError('NOT_FOUND', 'Không tìm thấy mục hiển thị cần sửa.')
  }
  const slotId = extractRelationId(existing.slot)
  if (typeof slotId !== 'number') {
    throw new HomepageEditorError('NOT_FOUND', 'Không xác định được khối chứa mục hiển thị này.')
  }
  await assertHomepageSlot(payload, slotId, actor)

  const updateData: Partial<PlacementItem> = {}
  if (parsed.data.order !== undefined) updateData.order = parsed.data.order
  if (parsed.data.enabled !== undefined) updateData.enabled = parsed.data.enabled

  const updated = await payload.update({
    collection: 'placement-items',
    id: parsed.data.placementItemId,
    data: updateData,
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('placement-items', updated as unknown as Record<string, unknown>)
  return updated
}

export async function removeHomepageSlotItem(
  payload: Payload,
  params: {
    user: unknown
    placementItemId: number | string
  },
): Promise<void> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = removeSlotItemSchema.safeParse({ placementItemId: params.placementItemId })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Mã mục hiển thị không hợp lệ.',
    )
  }

  const existing = await payload
    .findByID({
      collection: 'placement-items',
      id: parsed.data.placementItemId,
      depth: 0,
      user: actor,
      overrideAccess: false,
    })
    .catch(() => null)
  if (!existing) {
    throw new HomepageEditorError('NOT_FOUND', 'Không tìm thấy mục hiển thị cần gỡ.')
  }
  const slotId = extractRelationId(existing.slot)
  if (typeof slotId !== 'number') {
    throw new HomepageEditorError('NOT_FOUND', 'Không xác định được khối chứa mục hiển thị này.')
  }
  await assertHomepageSlot(payload, slotId, actor)

  await payload.delete({
    collection: 'placement-items',
    id: parsed.data.placementItemId,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('placement-items')
}

const trustStatRowSchema = z.object({
  id: z.string().trim().min(1).optional(),
  value: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập giá trị số liệu (ví dụ: 1.200+).')
    .max(40, 'Giá trị số liệu tối đa 40 ký tự.'),
  label: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập nhãn mô tả cho số liệu.')
    .max(120, 'Nhãn mô tả tối đa 120 ký tự.'),
})

export const updateHomepageTrustStatsSchema = z.object({
  items: z.array(trustStatRowSchema).max(8, 'Tối đa 8 mục số liệu uy tín.'),
})

/**
 * UX-14: Saves `site-settings.trustStats` directly from `/admin/trang-chu` using Zod validation
 * and Payload Local API with `overrideAccess: false` scoped to the signed-in user.
 */
export async function updateHomepageTrustStats(
  payload: Payload,
  params: {
    user: unknown
    items: readonly HomepageTrustStatItem[]
  },
): Promise<HomepageTrustStatItem[]> {
  const actor = assertHomepageEditorAccess(params.user)
  if (!isAdminUser(actor)) {
    throw new HomepageEditorError(
      'FORBIDDEN',
      'Chỉ Quản trị viên mới có quyền chỉnh sửa Số liệu uy tín.',
    )
  }

  const parsed = updateHomepageTrustStatsSchema.safeParse({ items: params.items })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu số liệu uy tín không hợp lệ.',
    )
  }

  const updated = await payload.updateGlobal({
    slug: 'site-settings',
    data: {
      trustStats: parsed.data.items.map((item) => ({
        ...(item.id ? { id: item.id } : {}),
        value: item.value,
        label: item.label,
      })),
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('site-settings')

  return Array.isArray(updated.trustStats)
    ? updated.trustStats.map((row) => ({
        ...(typeof row.id === 'string' && row.id.trim() ? { id: row.id } : {}),
        value: row.value,
        label: row.label,
      }))
    : []
}

const reorderBlocksSchema = z.object({
  orderedSlotKeys: z.array(z.string().trim().min(1)).min(1),
})

/**
 * HOME-01: Persists drag-and-drop / up-down ordering of homepage body slots onto `slots.displayOrder`.
 * `home.hero` (1) and `home.showreel` (2) stay pinned at the top.
 */
export async function reorderHomepageBlocks(
  payload: Payload,
  params: { user: unknown; orderedSlotKeys: readonly string[] },
): Promise<void> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = reorderBlocksSchema.safeParse({ orderedSlotKeys: params.orderedSlotKeys })
  if (!parsed.success) {
    throw new HomepageEditorError('INVALID_INPUT', 'Thứ tự khối trang chủ không hợp lệ.')
  }

  const bodyKeys = parsed.data.orderedSlotKeys.filter(
    (key) => HOME_SLOT_KEY_SET.has(key) && key !== 'home.hero' && key !== 'home.showreel',
  )
  if (bodyKeys.length === 0) {
    throw new HomepageEditorError('INVALID_INPUT', 'Không có khối hợp lệ để sắp xếp.')
  }

  const slotsRes = await payload.find({
    collection: 'slots',
    where: { key: { in: bodyKeys } },
    limit: HOME_SLOT_KEYS.length + 5,
    depth: 0,
    user: actor,
    overrideAccess: false,
  })
  const slotByKey = new Map(slotsRes.docs.map((s) => [s.key, s]))

  let nextOrder = 3
  for (const key of bodyKeys) {
    const slot = slotByKey.get(key)
    if (!slot) {
      continue
    }
    if (slot.displayOrder !== nextOrder) {
      await payload.update({
        collection: 'slots',
        id: slot.id,
        data: { displayOrder: nextOrder },
        depth: 0,
        user: actor,
        overrideAccess: false,
      })
    }
    nextOrder += 1
  }

  revalidatePublicCache('slots')
}

const updateCampaignSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  title: z.string().trim().max(160).optional().nullable(),
  eyebrow: z.string().trim().max(80).optional().nullable(),
  secondaryCtaLabel: z.string().trim().max(80).optional().nullable(),
  secondaryCtaHref: z
    .string()
    .trim()
    .refine((val) => val === '' || (val.startsWith('/') && !val.startsWith('//')), {
      message: 'Đường dẫn nút phụ phải là đường dẫn nội bộ bắt đầu bằng "/".',
    })
    .optional()
    .nullable(),
  footnote: z.string().trim().max(260).optional().nullable(),
  courseIds: z
    .array(z.coerce.number().int().positive())
    .max(2, 'Chỉ chọn tối đa 2 khóa học cho khối Tuyển sinh chứng chỉ.'),
})

export async function updateHomepageCampaignConfig(
  payload: Payload,
  params: {
    user: unknown
    slotId: number | string
    title?: string | null
    eyebrow?: string | null
    secondaryCtaLabel?: string | null
    secondaryCtaHref?: string | null
    footnote?: string | null
    courseIds: readonly (number | string)[]
  },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateCampaignSchema.safeParse({
    slotId: params.slotId,
    title: params.title ?? '',
    eyebrow: params.eyebrow ?? '',
    secondaryCtaLabel: params.secondaryCtaLabel ?? '',
    secondaryCtaHref: params.secondaryCtaHref ?? '',
    footnote: params.footnote ?? '',
    courseIds: params.courseIds,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Cấu hình khối Tuyển sinh chứng chỉ không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  if (slot.key !== 'home.campaign') {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Khối được chọn không phải Tuyển sinh chứng chỉ.',
    )
  }

  const uniqueCourseIds = Array.from(new Set(parsed.data.courseIds)).slice(0, 2)

  const updated = await payload.update({
    collection: 'slots',
    id: slot.id,
    data: {
      title: parsed.data.title ?? '',
      campaignConfig: {
        eyebrow: parsed.data.eyebrow ?? '',
        secondaryCtaLabel: parsed.data.secondaryCtaLabel ?? '',
        secondaryCtaHref: parsed.data.secondaryCtaHref ?? '',
        footnote: parsed.data.footnote ?? '',
        courses: uniqueCourseIds,
      },
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

const exploreItemRowSchema = z.object({
  id: z.string().trim().min(1).optional(),
  imageId: z.coerce.number().int().positive('Vui lòng chọn ảnh cho mỗi ô khám phá.'),
  title: z.string().trim().min(1, 'Vui lòng nhập tiêu đề ô khám phá.').max(120),
  description: z.string().trim().min(1, 'Vui lòng nhập mô tả ngắn cho ô khám phá.').max(220),
  href: z
    .string()
    .trim()
    .refine((val) => val.startsWith('/') && !val.startsWith('//'), {
      message: 'Đường dẫn nội bộ phải bắt đầu bằng dấu "/" (ví dụ: /courses/).',
    }),
})

const updateExploreSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  title: z.string().trim().max(160).optional().nullable(),
  subtitle: z.string().trim().max(400).optional().nullable(),
  items: z.array(exploreItemRowSchema).max(4, 'Khối Khám phá chỉ hỗ trợ tối đa 4 ô.'),
})

export async function updateHomepageExploreItems(
  payload: Payload,
  params: {
    user: unknown
    slotId: number | string
    title?: string | null
    subtitle?: string | null
    items: readonly {
      id?: string
      imageId: number | string | null
      title: string
      description: string
      href: string
    }[]
  },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateExploreSchema.safeParse({
    slotId: params.slotId,
    title: params.title ?? '',
    subtitle: params.subtitle ?? '',
    items: params.items,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Dữ liệu khối Khám phá không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  if (slot.key !== 'home.explore') {
    throw new HomepageEditorError('INVALID_INPUT', 'Khối được chọn không phải Khám phá.')
  }

  const updated = await payload.update({
    collection: 'slots',
    id: slot.id,
    data: {
      title: parsed.data.title ?? '',
      subtitle: parsed.data.subtitle ?? '',
      exploreItems: parsed.data.items.map((row) => ({
        ...(row.id ? { id: row.id } : {}),
        image: row.imageId,
        title: row.title,
        description: row.description,
        href: row.href,
      })),
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}

const updateProofSchema = z.object({
  slotId: z.coerce.number().int().positive('Mã khối không hợp lệ.'),
  title: z.string().trim().max(160).optional().nullable(),
  subtitle: z.string().trim().max(400).optional().nullable(),
  storyId: z.union([z.coerce.number().int().positive(), z.null()]),
  personId: z.union([z.coerce.number().int().positive(), z.null()]),
})

export async function updateHomepageProofConfig(
  payload: Payload,
  params: {
    user: unknown
    slotId: number | string
    title?: string | null
    subtitle?: string | null
    storyId: number | string | null
    personId: number | string | null
  },
): Promise<Slot> {
  const actor = assertHomepageEditorAccess(params.user)
  const parsed = updateProofSchema.safeParse({
    slotId: params.slotId,
    title: params.title ?? '',
    subtitle: params.subtitle ?? '',
    storyId: params.storyId === '' ? null : params.storyId,
    personId: params.personId === '' ? null : params.personId,
  })
  if (!parsed.success) {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      parsed.error.issues[0]?.message ?? 'Cấu hình khối Bay thật. Người thật. không hợp lệ.',
    )
  }

  const slot = await assertHomepageSlot(payload, parsed.data.slotId, actor)
  if (slot.key !== 'home.proof') {
    throw new HomepageEditorError(
      'INVALID_INPUT',
      'Khối được chọn không phải Bay thật. Người thật.',
    )
  }

  if (parsed.data.storyId !== null) {
    const storyDoc = await payload
      .findByID({
        collection: 'student-stories',
        id: parsed.data.storyId,
        depth: 0,
        user: actor,
        overrideAccess: false,
      })
      .catch(() => null)
    if (!storyDoc || storyDoc._status !== 'published' || storyDoc.consentConfirmed !== true) {
      throw new HomepageEditorError(
        'INVALID_INPUT',
        'Chỉ được chọn câu chuyện học viên đã xuất bản và đã có xác nhận đồng ý hiển thị.',
      )
    }
  }

  if (parsed.data.personId !== null) {
    const personDoc = await payload
      .findByID({
        collection: 'people',
        id: parsed.data.personId,
        depth: 0,
        user: actor,
        overrideAccess: false,
      })
      .catch(() => null)
    if (!personDoc || personDoc._status !== 'published') {
      throw new HomepageEditorError('INVALID_INPUT', 'Chỉ được chọn giảng viên đã xuất bản.')
    }
  }

  const updated = await payload.update({
    collection: 'slots',
    id: slot.id,
    data: {
      title: parsed.data.title ?? '',
      subtitle: parsed.data.subtitle ?? '',
      proofConfig: {
        story: parsed.data.storyId,
        person: parsed.data.personId,
      },
    },
    depth: 0,
    user: actor,
    overrideAccess: false,
  })

  revalidatePublicCache('slots', updated as unknown as Record<string, unknown>)
  return updated
}
