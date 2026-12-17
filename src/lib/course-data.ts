import { unstable_cache } from 'next/cache'
import { getPayload, type Payload } from 'payload'

import { isStaffUser } from '@/access'
import { DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import {
  DEFAULT_WAITLIST_THRESHOLD,
  groupWaitlistRegistrations,
  type WaitlistRegistrationInput,
} from '@/domain/waitlist'
import type { ListingCardItem } from '@/components/listing'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { mapProjectToCommunityItem } from '@/lib/community-props'
import {
  buildCourseContactConfig,
  buildCourseSeoMetadata,
  type CourseClassInput,
  type CourseDetailProps,
  type CoursePublicWaitlistGroup,
  type CourseSeoMetadataResult,
  mapCourseDetailProps,
} from '@/lib/course-props'
import {
  buildCourseJsonLd,
  buildVideoObjectJsonLdList,
  extractCmsVideoJsonLdInputs,
  type VideoObjectJsonLdInput,
} from '@/lib/jsonld'
import { extractMediaAsset, type MediaAssetProps } from '@/lib/media-asset'
import { resolveSlotFromDb } from '@/lib/placement'
import { extractRelationId } from '@/lib/seo'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import config from '@/payload.config'
import type { User } from '@/payload-types'

export interface ContentSeoMetaFields {
  metaTitle: string | null
  metaDescription: string | null
  metaImage: MediaAssetProps | null
}

export interface CourseDetailPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  course: CourseDetailProps
  seo: CourseSeoMetadataResult
  seoMeta: ContentSeoMetaFields
  courseJsonLd: Record<string, unknown>
  videoJsonLdList: Array<Record<string, unknown>>
}

interface PostgresPoolLike {
  query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>
}

/**
 * BR-CLS-02: Counts HELD/PAID registrations per class once E5-01 adds `registrations`.
 * Returns an empty map cleanly before `registrations` exists in PostgreSQL.
 */
export async function loadSeatsTakenByClassIds(
  payload: Payload,
  classIds: readonly number[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>()
  if (classIds.length === 0) {
    return counts
  }

  const dbAdapter = payload.db as unknown as { pool?: PostgresPoolLike }
  const pool = dbAdapter?.pool
  if (!pool || typeof pool.query !== 'function') {
    return counts
  }

  try {
    const tableCheck = await pool.query<{ exists: string | null }>(
      `SELECT to_regclass('public.registrations') AS exists`,
    )
    if (!tableCheck.rows[0]?.exists) {
      return counts
    }

    const result = await pool.query<{ class_id: number; taken: string }>(
      `SELECT class_id, COUNT(*)::text AS taken
       FROM "registrations"
       WHERE class_id = ANY($1::int[]) AND status IN ('HELD', 'PAID')
       GROUP BY class_id`,
      [classIds],
    )

    for (const row of result.rows) {
      const taken = Number(row.taken)
      if (Number.isFinite(taken) && taken > 0) {
        counts.set(String(row.class_id), Math.trunc(taken))
      }
    }
  } catch {
    // Fail open to 0 seats taken if registrations schema is not yet migrated
  }

  return counts
}

const WAITLIST_PUBLIC_REVALIDATE_SECONDS = 60

/**
 * UX-01 #4: Loads active (non-past VN month) waitlist groups for a single course using the
 * shared `src/domain/waitlist` grouping engine.
 * - Strictly selects only minimal columns needed for distinct-phone aggregation; NEVER exposes
 *   customer PII (phones, names, emails, registration IDs) to public pages.
 * - Cached with a short 60s TTL AND tagged with `CACHE_TAGS.waitlist` for immediate invalidation
 *   whenever a registration enters or leaves `WAITING` in `transitionRegistration`.
 */
async function fetchCourseWaitlistGroupsFromDb(params: {
  payload: Payload
  courseId: number
  courseTitle: string
  courseWaitlistThreshold?: number | null
  defaultThreshold: number
  now: Date
}): Promise<CoursePublicWaitlistGroup[]> {
  const dbAdapter = params.payload.db as unknown as { pool?: PostgresPoolLike }
  const pool = dbAdapter?.pool
  if (!pool || typeof pool.query !== 'function') {
    return []
  }

  try {
    const tableCheck = await pool.query<{ exists: string | null }>(
      `SELECT to_regclass('public.registrations') AS exists`,
    )
    if (!tableCheck.rows[0]?.exists) {
      return []
    }

    const result = await pool.query<{
      location_id: number | null
      location_name: string | null
      location_city: string | null
      preferred_month: string | null
      phone: string | null
    }>(
      `SELECT DISTINCT
         r.preferred_location_id AS location_id,
         NULLIF(BTRIM(l.name), '') AS location_name,
         NULLIF(BTRIM(l.city), '') AS location_city,
         NULLIF(BTRIM(r.preferred_month), '') AS preferred_month,
         r.phone AS phone
       FROM "registrations" r
       LEFT JOIN "locations" l ON l.id = r.preferred_location_id
       WHERE r.status = 'WAITING' AND r.course_id = $1`,
      [params.courseId],
    )

    const records: WaitlistRegistrationInput[] = []
    for (const row of result.rows) {
      if (typeof row.phone !== 'string' || row.phone.trim().length === 0) {
        continue
      }
      records.push({
        status: 'WAITING',
        phone: row.phone,
        courseId: params.courseId,
        courseTitle: params.courseTitle,
        courseWaitlistThreshold: params.courseWaitlistThreshold ?? null,
        locationId:
          typeof row.location_id === 'number' && Number.isInteger(row.location_id)
            ? row.location_id
            : null,
        locationName: row.location_city || row.location_name || null,
        preferredMonth: row.preferred_month ?? null,
      })
    }

    const grouped = groupWaitlistRegistrations(records, {
      defaultThreshold: params.defaultThreshold,
      now: params.now,
    })

    return grouped.allGroups.map((group) => ({
      groupKey: group.groupKey,
      locationId: group.locationId !== null ? String(group.locationId) : null,
      locationName: group.locationName,
      preferredMonth: group.preferredMonth,
      monthLabel: group.monthLabel,
      memberCount: group.memberCount,
      threshold: group.threshold,
      progressPercent: group.progressPercent,
      isReady: group.isReady,
      isAlmostReady: group.isAlmostReady,
    }))
  } catch {
    return []
  }
}

const getCachedCoursePublicWaitlistGroups = unstable_cache(
  async (
    courseId: number,
    courseTitle: string,
    courseWaitlistThreshold: number | null,
    defaultThreshold: number,
  ): Promise<CoursePublicWaitlistGroup[]> => {
    const payload = await getPayload({ config })
    return fetchCourseWaitlistGroupsFromDb({
      payload,
      courseId,
      courseTitle,
      courseWaitlistThreshold,
      defaultThreshold,
      now: new Date(),
    })
  },
  ['course-public-waitlist-groups'],
  {
    revalidate: WAITLIST_PUBLIC_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.waitlist, CACHE_TAGS.courses, CACHE_TAGS.classes],
  },
)

async function fetchCourseDetailFromDb(params: {
  slug: string
  draft: boolean
  user?: User | null
}): Promise<CourseDetailPageData | null> {
  const payload = await getPayload({ config })
  const now = new Date()

  const [settings, courseQuery, vocabsResult] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    params.draft
      ? payload.find({
          collection: 'courses',
          where: { slug: { equals: params.slug } },
          limit: 1,
          depth: 2,
          draft: true,
          user: params.user ?? undefined,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'courses',
          where: {
            and: [{ slug: { equals: params.slug } }, { _status: { equals: 'published' } }],
          },
          limit: 1,
          depth: 2,
          overrideAccess: true,
        }),
    payload.find({
      collection: 'vocabularies',
      where: { visible: { equals: true } },
      limit: 50,
      depth: 0,
      overrideAccess: true,
    }),
  ])

  const courseDoc = courseQuery.docs[0]
  if (!courseDoc) {
    return null
  }

  const [classesQuery, storiesSlotResult, testimonialsSlotResult, relatedProjectsQuery] =
    await Promise.all([
      payload.find({
        collection: 'classes',
        where: {
          and: [{ course: { equals: courseDoc.id } }, { _status: { equals: 'published' } }],
        },
        sort: 'startDate',
        limit: 100,
        depth: 1,
        overrideAccess: true,
      }),
      resolveSlotFromDb(payload, 'course.stories', {
        courseId: courseDoc.id,
        now,
        depth: 2,
        preloadedSettings: settings,
      }),
      resolveSlotFromDb(payload, 'course.testimonials', {
        courseId: courseDoc.id,
        now,
        depth: 2,
        preloadedSettings: settings,
      }),
      payload
        .find({
          collection: 'projects',
          where: {
            and: [
              { _status: { equals: 'published' } },
              { relatedCourses: { contains: courseDoc.id } },
            ],
          },
          sort: '-projectDate',
          limit: 3,
          depth: 1,
          overrideAccess: true,
        })
        .catch(() => ({ docs: [] })),
    ])

  const relatedProjects: ListingCardItem[] = []
  for (const rawProject of relatedProjectsQuery.docs) {
    const mapped = mapProjectToCommunityItem(rawProject as unknown as Record<string, unknown>)
    if (mapped) {
      relatedProjects.push(mapped)
    }
  }

  const classIds = classesQuery.docs.map((cls) => cls.id)
  const seatsTakenMap = await loadSeatsTakenByClassIds(payload, classIds)

  const classInputs: CourseClassInput[] = classesQuery.docs
    .filter((cls) => Boolean(cls.startDate))
    .map((cls) => {
      const loc =
        cls.location && typeof cls.location === 'object'
          ? (cls.location as unknown as Record<string, unknown>)
          : null

      return {
        id: cls.id,
        name: cls.name,
        _status: cls._status,
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        scheduleNote: cls.scheduleNote ?? null,
        locationId: extractRelationId(cls.location) ?? null,
        locationName: typeof loc?.name === 'string' ? loc.name : null,
        locationCity: typeof loc?.city === 'string' ? loc.city : null,
        locationAddress: typeof loc?.address === 'string' ? loc.address : null,
        capacity: cls.capacity,
        priceVnd: cls.priceVnd,
        manuallyClosed: cls.manuallyClosed,
        postponed: cls.postponed,
        postponedNote: cls.postponedNote ?? null,
        seatsTaken: seatsTakenMap.get(String(cls.id)) ?? 0,
      }
    })

  const courseVocab = vocabsResult.docs.find(
    (vocab) => Array.isArray(vocab.appliesTo) && vocab.appliesTo.includes('courses'),
  )

  const almostFullSeats =
    typeof settings.thresholds?.almostFullSeats === 'number'
      ? settings.thresholds.almostFullSeats
      : DEFAULT_ALMOST_FULL_SEATS
  const waitlistThresholdDefault =
    typeof settings.thresholds?.waitlistThresholdDefault === 'number'
      ? settings.thresholds.waitlistThresholdDefault
      : DEFAULT_WAITLIST_THRESHOLD

  const waitlistGroups =
    courseDoc.acceptsWaitlist !== false
      ? params.draft
        ? await fetchCourseWaitlistGroupsFromDb({
            payload,
            courseId: courseDoc.id,
            courseTitle: courseDoc.title,
            courseWaitlistThreshold: courseDoc.waitlistThreshold ?? null,
            defaultThreshold: waitlistThresholdDefault,
            now,
          })
        : await getCachedCoursePublicWaitlistGroups(
            courseDoc.id,
            courseDoc.title,
            courseDoc.waitlistThreshold ?? null,
            waitlistThresholdDefault,
          )
      : []

  const consentText =
    typeof settings.legal?.consentText === 'string' ? settings.legal.consentText : null

  const courseRecord = courseDoc as unknown as Record<string, unknown>
  const detail = mapCourseDetailProps({
    course: courseRecord,
    classes: classInputs,
    waitlistGroups,
    storiesSlot: storiesSlotResult.slot,
    storiesItems: storiesSlotResult.items,
    testimonialsSlot: testimonialsSlotResult.slot,
    testimonialsItems: testimonialsSlotResult.items,
    relatedProjects,
    contact: buildCourseContactConfig(settings.contact),
    now,
    almostFullSeats,
    waitlistThresholdDefault,
    consentText,
    vocabularyKey: courseVocab?.key ?? 'linh-vuc',
  })

  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  const rawMeta =
    courseRecord.meta && typeof courseRecord.meta === 'object'
      ? (courseRecord.meta as Record<string, unknown>)
      : null
  const metaTitle =
    typeof rawMeta?.title === 'string' && rawMeta.title.trim().length > 0
      ? rawMeta.title.trim()
      : null
  const metaDescription =
    typeof rawMeta?.description === 'string' && rawMeta.description.trim().length > 0
      ? rawMeta.description.trim()
      : null
  const metaImage = extractMediaAsset(rawMeta?.image, 'hero')

  const seo = buildCourseSeoMetadata({
    course: courseRecord,
  })

  const courseJsonLd = buildCourseJsonLd({
    course: {
      title: detail.title,
      slug: detail.slug,
      summary: detail.summary,
      metaDescription,
      learningMode:
        typeof courseRecord.learningMode === 'string' ? courseRecord.learningMode : null,
      imageUrl: metaImage?.url ?? detail.heroImage?.url ?? null,
    },
    classes: classInputs,
    siteSeo,
    now,
    almostFullSeats,
  })

  const videoInputs: VideoObjectJsonLdInput[] = [
    ...extractCmsVideoJsonLdInputs({
      rawVideos: courseRecord.videos,
      fallbackDescription: metaDescription ?? detail.summary,
      fallbackThumbnailUrl: detail.heroImage?.url ?? null,
      uploadDate: typeof courseRecord.updatedAt === 'string' ? courseRecord.updatedAt : null,
      preferredPosterSize: 'hero',
    }),
  ]

  for (const item of storiesSlotResult.items) {
    if (item.contentType !== 'student-stories') {
      continue
    }
    const storyDoc = item.data
    const galleryFirst =
      Array.isArray(storyDoc.gallery) &&
      storyDoc.gallery[0] &&
      typeof storyDoc.gallery[0] === 'object'
        ? extractMediaAsset((storyDoc.gallery[0] as Record<string, unknown>).image, 'card')
        : null
    const storyFallbackThumb =
      galleryFirst?.url ?? extractMediaAsset(storyDoc.avatar, 'card')?.url ?? null
    const storySummary =
      typeof storyDoc.summary === 'string' && storyDoc.summary.trim().length > 0
        ? storyDoc.summary.trim()
        : typeof storyDoc.outcomeHeadline === 'string' && storyDoc.outcomeHeadline.trim().length > 0
          ? storyDoc.outcomeHeadline.trim()
          : null

    videoInputs.push(
      ...extractCmsVideoJsonLdInputs({
        rawVideos: storyDoc.videos,
        fallbackDescription: storySummary,
        fallbackThumbnailUrl: storyFallbackThumb,
        uploadDate:
          (typeof storyDoc.publishedAt === 'string' && storyDoc.publishedAt) ||
          (typeof storyDoc.updatedAt === 'string' && storyDoc.updatedAt) ||
          null,
        preferredPosterSize: 'card',
      }),
    )
  }

  const videoJsonLdList = buildVideoObjectJsonLdList(videoInputs)

  return {
    siteName: siteSeo.siteName,
    siteSeo,
    course: detail,
    seo,
    seoMeta: {
      metaTitle,
      metaDescription,
      metaImage,
    },
    courseJsonLd,
    videoJsonLdList,
  }
}

const getCachedCourseDetail = unstable_cache(
  async (slug: string): Promise<CourseDetailPageData | null> => {
    return fetchCourseDetailFromDb({ slug, draft: false })
  },
  ['course-detail-data-v3'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.courses,
      CACHE_TAGS.classes,
      CACHE_TAGS.projects,
      CACHE_TAGS.people,
      CACHE_TAGS.studentStories,
      CACHE_TAGS.testimonials,
      CACHE_TAGS.placement,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.layout,
      CACHE_TAGS.waitlist,
    ],
  },
)

export async function loadCourseDetailData(
  slug: string,
  options?: { draft?: boolean; user?: User | null },
): Promise<CourseDetailPageData | null> {
  const normalizedSlug = slug.trim()
  if (!process.env.DATABASE_URI?.trim() || !normalizedSlug) {
    return null
  }

  try {
    if (options?.draft && isStaffUser(options.user)) {
      return await fetchCourseDetailFromDb({
        slug: normalizedSlug,
        draft: true,
        user: options.user,
      })
    }
    return await getCachedCourseDetail(normalizedSlug)
  } catch {
    return null
  }
}
