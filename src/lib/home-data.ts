import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import {
  type CampaignBlockProps,
  type CommunityBlockProps,
  type CourseClassSummaryInput,
  type CourseGridBlockProps,
  type CourseTaxonomyTermInput,
  type ExploreBlockProps,
  type ExploreRawItemInput,
  type HeroBlockProps,
  HOME_SLOT_KEYS,
  type HomeSlotKey,
  type HotTrendBlockProps,
  mapCampaignBlockProps,
  mapCommunityBlockProps,
  mapCourseGridBlockProps,
  mapExploreBlockProps,
  mapHeroBlockProps,
  mapHotTrendBlockProps,
  mapProjectFeatureGridProps,
  mapProofBlockProps,
  mapScheduleListBlockProps,
  mapStudentStoriesBlockProps,
  mapWhyBayBlockProps,
  type ProjectFeatureGridBlockProps,
  type ProofBlockProps,
  type ScheduleListBlockProps,
  sortHomepageSlotKeys,
  type StudentStoriesBlockProps,
  type WhyBayBlockProps,
} from '@/lib/home-props'
import {
  buildVideoObjectJsonLdList,
  extractCmsVideoJsonLdInputs,
  type VideoObjectJsonLdInput,
} from '@/lib/jsonld'
import { extractMediaAsset } from '@/lib/media-asset'
import { resolveSlotFromDb } from '@/lib/placement'
import { DEFAULT_SITE_NAME, extractRelationId, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

export type HomeRenderSection =
  | { kind: 'hero'; key: string; props: HeroBlockProps }
  | { kind: 'campaign'; key: string; props: CampaignBlockProps }
  | { kind: 'hot_trend'; key: string; props: HotTrendBlockProps }
  | { kind: 'courses'; key: string; props: CourseGridBlockProps }
  | { kind: 'explore'; key: string; props: ExploreBlockProps }
  | { kind: 'schedule'; key: string; props: ScheduleListBlockProps }
  | { kind: 'projects'; key: string; props: ProjectFeatureGridBlockProps }
  | { kind: 'student_stories'; key: string; props: StudentStoriesBlockProps }
  | { kind: 'proof'; key: string; props: ProofBlockProps }
  | { kind: 'why_bay'; key: string; props: WhyBayBlockProps }
  | { kind: 'community'; key: string; props: CommunityBlockProps }

const DEFAULT_HOME_SLOT_ORDER = new Map<string, number>(
  HOME_SLOT_KEYS.map((key, idx) => [key, idx + 1]),
)

const PLACEMENT_BASED_HOME_SLOTS = HOME_SLOT_KEYS.filter(
  (key) => key !== 'home.explore' && key !== 'home.proof',
)

export interface HomePageData {
  siteName: string
  hero: HeroBlockProps | null
  sections: HomeRenderSection[]
  videoJsonLdList: Array<Record<string, unknown>>
}

const EMPTY_HOME_DATA: HomePageData = {
  siteName: DEFAULT_SITE_NAME,
  hero: null,
  sections: [],
  videoJsonLdList: [],
}

const getCachedHomePageData = unstable_cache(
  async (): Promise<HomePageData> => {
    const payload = await getPayload({ config })
    const now = new Date()

    const [settings, termsResult, classesResult, slotsResult] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'terms',
        where: { visible: { equals: true } },
        limit: 500,
        depth: 1,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'classes',
        where: { _status: { equals: 'published' } },
        sort: 'startDate',
        limit: 200,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'slots',
        where: { key: { in: [...HOME_SLOT_KEYS] } },
        limit: HOME_SLOT_KEYS.length + 5,
        depth: 2,
        overrideAccess: true,
      }),
    ])

    const slotByKey = new Map(slotsResult.docs.map((slot) => [slot.key, slot]))
    const slotResults = await Promise.all(
      PLACEMENT_BASED_HOME_SLOTS.map((slotKey) =>
        resolveSlotFromDb(payload, slotKey, {
          now,
          depth: 2,
          preloadedSettings: settings,
          preloadedSlot: slotByKey.get(slotKey) ?? null,
          hasPreloadedSlot: true,
        }),
      ),
    )

    const resolvedByKey = new Map<HomeSlotKey, (typeof slotResults)[number]>()
    PLACEMENT_BASED_HOME_SLOTS.forEach((slotKey, index) => {
      const result = slotResults[index]
      if (result) {
        resolvedByKey.set(slotKey, result)
      }
    })

    const siteName = resolveSiteName(settings.siteName)
    const almostFullSeats =
      typeof settings.thresholds?.almostFullSeats === 'number'
        ? settings.thresholds.almostFullSeats
        : DEFAULT_ALMOST_FULL_SEATS

    const taxonomyTerms: CourseTaxonomyTermInput[] = termsResult.docs.map((term) => {
      const vocab = term.vocabulary && typeof term.vocabulary === 'object' ? term.vocabulary : null
      return {
        id: term.id,
        name: term.name,
        slug: term.slug,
        description: term.description ?? null,
        parentId: extractRelationId(term.parent) ?? null,
        order: term.order ?? 0,
        visible: term.visible,
        vocabularyKey: vocab?.key ?? null,
      }
    })

    const scheduleItems = resolvedByKey.get('home.schedule')?.items ?? []
    const allClassIdsSet = new Set<number>()
    for (const cls of classesResult.docs) {
      allClassIdsSet.add(cls.id)
    }
    for (const item of scheduleItems) {
      if (item.contentType === 'classes') {
        const numericId =
          typeof item.contentId === 'number'
            ? item.contentId
            : typeof item.contentId === 'string' && /^\d+$/.test(item.contentId)
              ? Number(item.contentId)
              : null
        if (numericId !== null) {
          allClassIdsSet.add(numericId)
        }
      }
    }
    const seatsTakenMap = await loadSeatsTakenByClassIds(payload, Array.from(allClassIdsSet))

    const classSummaries: CourseClassSummaryInput[] = []
    for (const cls of classesResult.docs) {
      const courseId = extractRelationId(cls.course)
      if (courseId === undefined || !cls.startDate) {
        continue
      }
      classSummaries.push({
        id: cls.id,
        courseId,
        _status: cls._status,
        publishStatus: cls.publishStatus ?? null,
        startDate: cls.startDate,
        endDate: cls.endDate ?? null,
        registrationDeadline: cls.registrationDeadline ?? null,
        capacity: cls.capacity,
        priceVnd: cls.priceVnd,
        manuallyClosed: cls.manuallyClosed,
        postponed: cls.postponed,
        seatsTaken: seatsTakenMap.get(String(cls.id)) ?? 0,
      })
    }

    const heroRes = resolvedByKey.get('home.hero')
    const showreelRes = resolvedByKey.get('home.showreel')
    const hero = mapHeroBlockProps({
      siteName,
      heroSlot: heroRes?.slot ?? null,
      heroItems: heroRes?.items ?? [],
      showreelSlot: showreelRes?.slot ?? null,
      showreelItems: showreelRes?.items ?? [],
    })

    // HOME-01: Pre-compute active campaign block so `home.schedule` deduplicates its courses
    // regardless of the admin-configured section order.
    const campaignSlot = slotByKey.get('home.campaign') ?? null
    let campaignProps: CampaignBlockProps | null = null
    if (campaignSlot?.enabled) {
      const configuredCourses: Record<string, unknown>[] = []
      const rawCampaignCourses = campaignSlot.campaignConfig?.courses
      if (Array.isArray(rawCampaignCourses)) {
        for (const entry of rawCampaignCourses) {
          if (entry && typeof entry === 'object') {
            configuredCourses.push(entry as unknown as Record<string, unknown>)
          }
        }
      }
      const fallbackManualCourses =
        configuredCourses.length === 0
          ? (resolvedByKey.get('home.campaign')?.items ?? [])
              .filter((item) => item.contentType === 'courses')
              .map((item) => item.data)
          : []

      campaignProps = mapCampaignBlockProps({
        slot: campaignSlot,
        config: campaignSlot.campaignConfig ?? null,
        courses: configuredCourses.length > 0 ? configuredCourses : fallbackManualCourses,
        classes: classSummaries,
        now,
        almostFullSeats,
      })
    }

    const excludedCampaignCourseIds = campaignProps
      ? new Set<string>(campaignProps.courseIds)
      : undefined

    const displayOrderByKey = new Map<string, number | null | undefined>()
    for (const [key, slotDoc] of slotByKey.entries()) {
      displayOrderByKey.set(key, slotDoc.displayOrder)
    }
    const orderedSlotKeys = sortHomepageSlotKeys(
      HOME_SLOT_KEYS,
      displayOrderByKey,
      DEFAULT_HOME_SLOT_ORDER,
    )

    const sections: HomeRenderSection[] = []

    for (const slotKey of orderedSlotKeys) {
      if (slotKey === 'home.hero' || slotKey === 'home.showreel' || slotKey === 'home.store') {
        continue
      }

      if (slotKey === 'home.campaign') {
        if (campaignProps) {
          sections.push({ kind: 'campaign', key: slotKey, props: campaignProps })
        }
        continue
      }

      if (slotKey === 'home.explore') {
        const exploreSlot = slotByKey.get('home.explore') ?? null
        if (exploreSlot?.enabled) {
          const rawExploreItems: ExploreRawItemInput[] = Array.isArray(exploreSlot.exploreItems)
            ? exploreSlot.exploreItems.map((item) => ({
                id: item.id,
                image: item.image,
                title: item.title,
                description: item.description,
                href: item.href,
              }))
            : []
          const props = mapExploreBlockProps({
            slot: exploreSlot,
            items: rawExploreItems,
            bayWorldEnabled: false,
            zones: [],
          })
          if (props) {
            sections.push({ kind: 'explore', key: slotKey, props })
          }
        }
        continue
      }

      if (slotKey === 'home.proof') {
        const proofSlot = slotByKey.get('home.proof') ?? null
        if (proofSlot?.enabled) {
          const storyDoc =
            proofSlot.proofConfig?.story && typeof proofSlot.proofConfig.story === 'object'
              ? (proofSlot.proofConfig.story as unknown as Record<string, unknown>)
              : null
          const personDoc =
            proofSlot.proofConfig?.person && typeof proofSlot.proofConfig.person === 'object'
              ? (proofSlot.proofConfig.person as unknown as Record<string, unknown>)
              : null
          const props = mapProofBlockProps({
            slot: proofSlot,
            story: storyDoc,
            person: personDoc,
          })
          if (props) {
            sections.push({ kind: 'proof', key: slotKey, props })
          }
        }
        continue
      }

      const resolved = resolvedByKey.get(slotKey)
      if (!resolved || !resolved.slot || !resolved.slot.enabled || resolved.items.length === 0) {
        continue
      }

      if (slotKey === 'home.hot_trend') {
        const props = mapHotTrendBlockProps({
          slot: resolved.slot,
          items: resolved.items,
          classes: classSummaries,
          now,
          almostFullSeats,
        })
        if (props) {
          sections.push({ kind: 'hot_trend', key: slotKey, props })
        }
      } else if (slotKey === 'home.courses') {
        const props = mapCourseGridBlockProps({
          slot: resolved.slot,
          items: resolved.items,
          terms: taxonomyTerms,
          classes: classSummaries,
          now,
          almostFullSeats,
        })
        if (props) {
          sections.push({ kind: 'courses', key: slotKey, props })
        }
      } else if (slotKey === 'home.schedule') {
        const props = mapScheduleListBlockProps({
          slot: resolved.slot,
          items: resolved.items,
          now,
          almostFullSeats,
          seatsTakenByClassId: seatsTakenMap,
          excludeCourseIds: excludedCampaignCourseIds,
        })
        if (props) {
          sections.push({ kind: 'schedule', key: slotKey, props })
        }
      } else if (slotKey === 'home.projects') {
        const props = mapProjectFeatureGridProps({ slot: resolved.slot, items: resolved.items })
        if (props) {
          sections.push({ kind: 'projects', key: slotKey, props })
        }
      } else if (slotKey === 'home.student_stories') {
        const props = mapStudentStoriesBlockProps({ slot: resolved.slot, items: resolved.items })
        if (props) {
          sections.push({ kind: 'student_stories', key: slotKey, props })
        }
      } else if (slotKey === 'home.why_bay') {
        const props = mapWhyBayBlockProps({ slot: resolved.slot, items: resolved.items })
        if (props) {
          sections.push({ kind: 'why_bay', key: slotKey, props })
        }
      } else if (slotKey === 'home.community') {
        const props = mapCommunityBlockProps({ slot: resolved.slot, items: resolved.items })
        if (props) {
          sections.push({ kind: 'community', key: slotKey, props })
        }
      }
    }

    const videoInputs: VideoObjectJsonLdInput[] = []

    const showreelItems = showreelRes?.slot?.enabled ? (showreelRes.items ?? []) : []
    for (const item of showreelItems) {
      const doc = item.data
      const docCover = extractMediaAsset(doc.cover, 'hero')?.url ?? hero?.poster?.url ?? null
      const docSummary =
        (typeof doc.summary === 'string' && doc.summary.trim()) ||
        (typeof doc.outcomeHeadline === 'string' && doc.outcomeHeadline.trim()) ||
        hero?.subtitle ||
        null
      videoInputs.push(
        ...extractCmsVideoJsonLdInputs({
          rawVideos: doc.videos,
          fallbackDescription: docSummary,
          fallbackThumbnailUrl: docCover,
          uploadDate:
            (typeof doc.projectDate === 'string' && doc.projectDate) ||
            (typeof doc.publishedAt === 'string' && doc.publishedAt) ||
            (typeof doc.updatedAt === 'string' && doc.updatedAt) ||
            null,
          preferredPosterSize: 'hero',
        }),
      )
    }

    const storiesResolved = resolvedByKey.get('home.student_stories')
    if (storiesResolved?.slot?.enabled) {
      for (const item of storiesResolved.items) {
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
            : typeof storyDoc.outcomeHeadline === 'string' &&
                storyDoc.outcomeHeadline.trim().length > 0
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
    }

    const videoJsonLdList = buildVideoObjectJsonLdList(videoInputs)

    return {
      siteName,
      hero,
      sections,
      videoJsonLdList,
    }
  },
  ['home-page-data-v5'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.home,
      CACHE_TAGS.layout,
      CACHE_TAGS.placement,
      CACHE_TAGS.courses,
      CACHE_TAGS.classes,
      CACHE_TAGS.projects,
      CACHE_TAGS.studentStories,
      CACHE_TAGS.posts,
      CACHE_TAGS.testimonials,
      CACHE_TAGS.people,
      CACHE_TAGS.services,
      CACHE_TAGS.pages,
      CACHE_TAGS.taxonomy,
    ],
  },
)

export async function loadHomePageData(): Promise<HomePageData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_HOME_DATA
  }

  try {
    return await getCachedHomePageData()
  } catch {
    return EMPTY_HOME_DATA
  }
}
