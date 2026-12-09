import { unstable_cache } from 'next/cache'
import { getPayload, type Where } from 'payload'

import { DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import {
  type CourseCatalogCardProps,
  type CourseCatalogFilterPill,
  mapCourseCatalogCard,
  resolveCourseCatalogFilter,
} from '@/lib/courses-list-props'
import type { CourseClassSummaryInput } from '@/lib/home-props'
import { deserializeFilterQuery, serializeFilterQuery } from '@/lib/list-query'
import { DEFAULT_SITE_NAME, extractRelationId, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

export interface CoursesListData {
  siteName: string
  courses: CourseCatalogCardProps[]
  activeTermName: string | null
  activeTermDescription: string | null
  activeTermSlug: string | null
  activeRootTermName: string | null
  activeRootTermHref: string | null
  hasFilter: boolean
  rootFilters: CourseCatalogFilterPill[]
  childFilters: CourseCatalogFilterPill[]
}

const EMPTY_COURSES_LIST: CoursesListData = {
  siteName: DEFAULT_SITE_NAME,
  courses: [],
  activeTermName: null,
  activeTermDescription: null,
  activeTermSlug: null,
  activeRootTermName: null,
  activeRootTermHref: null,
  hasFilter: false,
  rootFilters: [],
  childFilters: [],
}

const getCachedCourseVocabularyKeys = unstable_cache(
  async (): Promise<string[]> => {
    const payload = await getPayload({ config })
    const vocabsResult = await payload.find({
      collection: 'vocabularies',
      where: { visible: { equals: true } },
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })

    return vocabsResult.docs
      .filter((vocab) => Array.isArray(vocab.appliesTo) && vocab.appliesTo.includes('courses'))
      .map((vocab) => vocab.key.trim())
      .filter((key) => key.length > 0)
  },
  ['courses-vocabulary-keys'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.taxonomy],
  },
)

const getCachedCoursesList = unstable_cache(
  async (serializedQuery: string): Promise<CoursesListData> => {
    const payload = await getPayload({ config })
    const now = new Date()
    const searchParams = deserializeFilterQuery(serializedQuery)

    const [settings, vocabsResult, termsResult] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'vocabularies',
        where: { visible: { equals: true } },
        limit: 50,
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'terms',
        sort: 'order',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    const courseVocabs = vocabsResult.docs
      .filter((vocab) => Array.isArray(vocab.appliesTo) && vocab.appliesTo.includes('courses'))
      .map((vocab) => ({
        id: vocab.id,
        key: vocab.key,
        name: vocab.name,
      }))

    const courseVocabIdSet = new Set(courseVocabs.map((vocab) => String(vocab.id)))
    const termInputs = termsResult.docs
      .map((term) => {
        const vocabId = extractRelationId(term.vocabulary)
        if (vocabId === undefined || !courseVocabIdSet.has(String(vocabId))) {
          return null
        }
        return {
          id: term.id,
          vocabularyId: vocabId,
          name: term.name,
          slug: term.slug,
          description: term.description ?? null,
          parentId: extractRelationId(term.parent) ?? null,
          order: term.order,
          visible: term.visible,
        }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)

    const filterResolution = resolveCourseCatalogFilter({
      searchParams,
      vocabularies: courseVocabs,
      terms: termInputs,
    })

    const siteName = resolveSiteName(settings.siteName)
    const activeVocabKey =
      filterResolution.matchedVocabulary?.key ?? filterResolution.primaryVocabKey ?? 'linh-vuc'

    const activeRootTermHref =
      filterResolution.activeRootTerm && activeVocabKey
        ? `/courses/?${encodeURIComponent(activeVocabKey)}=${encodeURIComponent(filterResolution.activeRootTerm.slug)}`
        : null

    if (filterResolution.hasFilter && filterResolution.matchingTermIds.length === 0) {
      return {
        siteName,
        courses: [],
        activeTermName: null,
        activeTermDescription: null,
        activeTermSlug: filterResolution.activeTermSlug,
        activeRootTermName: null,
        activeRootTermHref: null,
        hasFilter: true,
        rootFilters: filterResolution.rootFilters,
        childFilters: [],
      }
    }

    const whereClauses: Where[] = [{ _status: { equals: 'published' } }]
    if (filterResolution.hasFilter && filterResolution.matchingTermIds.length > 0) {
      whereClauses.push({
        terms: { in: filterResolution.matchingTermIds },
      })
    }

    const coursesResult = await payload.find({
      collection: 'courses',
      where: whereClauses.length === 1 ? whereClauses[0] : { and: whereClauses },
      sort: 'title',
      limit: 100,
      depth: 2,
      overrideAccess: true,
    })

    const courseIds = coursesResult.docs.map((doc) => doc.id)
    const classesByCourseId = new Map<string, CourseClassSummaryInput[]>()

    if (courseIds.length > 0) {
      const classesResult = await payload.find({
        collection: 'classes',
        where: {
          and: [{ _status: { equals: 'published' } }, { course: { in: courseIds } }],
        },
        sort: 'startDate',
        limit: 300,
        depth: 0,
        overrideAccess: true,
      })

      const seatsTakenMap = await loadSeatsTakenByClassIds(
        payload,
        classesResult.docs.map((cls) => cls.id),
      )

      for (const cls of classesResult.docs) {
        const courseId = extractRelationId(cls.course)
        if (courseId === undefined || !cls.startDate) {
          continue
        }
        const key = String(courseId)
        const bucket = classesByCourseId.get(key) ?? []
        bucket.push({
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
        classesByCourseId.set(key, bucket)
      }
    }

    const almostFullSeats =
      typeof settings.thresholds?.almostFullSeats === 'number'
        ? settings.thresholds.almostFullSeats
        : DEFAULT_ALMOST_FULL_SEATS

    const courses: CourseCatalogCardProps[] = []
    for (const rawDoc of coursesResult.docs) {
      const card = mapCourseCatalogCard({
        course: rawDoc as unknown as Record<string, unknown>,
        classes: classesByCourseId.get(String(rawDoc.id)) ?? [],
        now,
        almostFullSeats,
        vocabularyKey: activeVocabKey,
      })
      if (card) {
        courses.push(card)
      }
    }

    return {
      siteName,
      courses,
      activeTermName: filterResolution.activeTerm?.name ?? null,
      activeTermDescription: filterResolution.activeTerm?.description ?? null,
      activeTermSlug: filterResolution.activeTermSlug,
      activeRootTermName: filterResolution.activeRootTerm?.name ?? null,
      activeRootTermHref,
      hasFilter: filterResolution.hasFilter,
      rootFilters: filterResolution.rootFilters,
      childFilters: filterResolution.childFilters,
    }
  },
  ['courses-list-data'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.courses, CACHE_TAGS.classes, CACHE_TAGS.taxonomy, CACHE_TAGS.layout],
  },
)

export async function loadCoursesListData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<CoursesListData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_COURSES_LIST
  }

  try {
    const allowedVocabularyKeys = await getCachedCourseVocabularyKeys()
    const cacheKey = serializeFilterQuery({
      searchParams,
      allowedVocabularyKeys,
    })
    return await getCachedCoursesList(cacheKey)
  } catch {
    return EMPTY_COURSES_LIST
  }
}
