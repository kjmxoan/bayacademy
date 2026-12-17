import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { getPayload, type Where } from 'payload'

import { DEFAULT_ALMOST_FULL_SEATS } from '@/domain/class'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import type { CourseLevelValue } from '@/lib/course-props'
import {
  buildCoursesFilterHref,
  buildCoursesTermSelectOptions,
  COURSE_LEVEL_FILTER_OPTIONS,
  COURSE_SORT_OPTIONS,
  COURSES_PAGE_SIZE,
  type CourseCatalogCardProps,
  type CourseCatalogFilterPill,
  type CoursesCatalogLocationOption,
  type CourseSortKey,
  type CourseTermSelectOption,
  filterAndSortCourseCatalogCards,
  mapCourseCatalogCard,
  parseCoursesCatalogExtraParams,
  resolveCourseCatalogFilter,
} from '@/lib/courses-list-props'
import type { CourseClassSummaryInput } from '@/lib/home-props'
import { deserializeFilterQuery, serializeFilterQuery } from '@/lib/list-query'
import {
  buildListingPagination,
  type ListingPaginationProps,
  matchesVietnameseSearch,
  paginateListingItems,
  parseListingPageParam,
  sanitizeListingSearchQuery,
} from '@/lib/listing-query'
import { resolveSlotFromDb } from '@/lib/placement'
import { DEFAULT_SITE_NAME, extractRelationId, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

const EXTRA_COURSE_FILTER_KEYS = ['term', 'dia-diem', 'trinh-do', 'sap-xep'] as const

export interface CoursesListData {
  siteName: string
  courses: CourseCatalogCardProps[]
  totalCount: number
  pagination: ListingPaginationProps
  activeQuery: string | null
  activeVocabKey: string | null
  activeTermName: string | null
  activeTermDescription: string | null
  activeTermSlug: string | null
  /** Valid matched CMS term slug (null if unknown/invalid slug). Used for canonical URLs. */
  validActiveTermSlug: string | null
  activeTermParamKey: string | null
  activeRootTermName: string | null
  activeRootTermSlug: string | null
  activeRootTermHref: string | null
  activeLocationSlug: string | null
  activeLocationLabel: string | null
  activeLevel: CourseLevelValue | null
  activeSort: CourseSortKey
  hasFilter: boolean
  hasAnyActiveFilter: boolean
  clearFiltersHref: string
  allCategoryHref: string
  rootFilters: CourseCatalogFilterPill[]
  childFilters: CourseCatalogFilterPill[]
  termSelectOptions: CourseTermSelectOption[]
  locationOptions: CoursesCatalogLocationOption[]
  levelOptions: ReadonlyArray<{ value: CourseLevelValue; label: string }>
  sortOptions: ReadonlyArray<{ value: CourseSortKey; label: string }>
}

const EMPTY_COURSES_LIST: CoursesListData = {
  siteName: DEFAULT_SITE_NAME,
  courses: [],
  totalCount: 0,
  pagination: buildListingPagination({
    pathname: '/courses/',
    currentPage: 1,
    totalPages: 1,
  }),
  activeQuery: null,
  activeVocabKey: null,
  activeTermName: null,
  activeTermDescription: null,
  activeTermSlug: null,
  validActiveTermSlug: null,
  activeTermParamKey: null,
  activeRootTermName: null,
  activeRootTermSlug: null,
  activeRootTermHref: null,
  activeLocationSlug: null,
  activeLocationLabel: null,
  activeLevel: null,
  activeSort: 'noi-bat',
  hasFilter: false,
  hasAnyActiveFilter: false,
  clearFiltersHref: '/courses/',
  allCategoryHref: '/courses/',
  rootFilters: [],
  childFilters: [],
  termSelectOptions: [],
  locationOptions: [],
  levelOptions: COURSE_LEVEL_FILTER_OPTIONS,
  sortOptions: COURSE_SORT_OPTIONS,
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

    const [settings, vocabsResult, termsResult, locationsResult, hotTrendSlot] = await Promise.all([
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
        select: {
          vocabulary: true,
          name: true,
          slug: true,
          description: true,
          parent: true,
          order: true,
          visible: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'locations',
        where: { active: { equals: true } },
        sort: 'name',
        limit: 100,
        depth: 0,
        select: {
          slug: true,
          name: true,
          city: true,
          active: true,
        },
        overrideAccess: true,
      }),
      resolveSlotFromDb(payload, 'home.hot_trend', { now, depth: 0 }).catch(() => null),
    ])

    const locationInputs = locationsResult.docs.map((loc) => ({
      id: loc.id,
      slug: loc.slug,
      name: loc.name,
      city: loc.city ?? null,
    }))
    const locationOptions: CoursesCatalogLocationOption[] = locationInputs.map((loc) => ({
      id: String(loc.id),
      slug: loc.slug,
      label: loc.city?.trim() || loc.name.trim(),
    }))

    const extraParams = parseCoursesCatalogExtraParams({
      searchParams,
      locations: locationInputs,
    })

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

    const termSelectOptions = buildCoursesTermSelectOptions({
      vocabularies: courseVocabs,
      terms: termInputs,
    })

    const filterResolution = resolveCourseCatalogFilter({
      searchParams,
      vocabularies: courseVocabs,
      terms: termInputs,
      extraFilters: {
        locationSlug: extraParams.locationSlug,
        level: extraParams.level,
        sort: extraParams.sort,
      },
    })

    const siteName = resolveSiteName(settings.siteName)
    const activeVocabKey =
      filterResolution.matchedVocabulary?.key ?? filterResolution.primaryVocabKey ?? 'linh-vuc'

    const activeRootTermHref =
      filterResolution.activeRootTerm && activeVocabKey
        ? buildCoursesFilterHref({
            vocabKey: activeVocabKey,
            termSlug: filterResolution.activeRootTerm.slug,
            locationSlug: extraParams.locationSlug,
            level: extraParams.level,
            sort: extraParams.sort,
          })
        : null

    const allCategoryHref = buildCoursesFilterHref({
      locationSlug: extraParams.locationSlug,
      level: extraParams.level,
      sort: extraParams.sort,
    })

    const hasAnyActiveFilter = Boolean(
      filterResolution.hasFilter ||
      extraParams.locationSlug ||
      extraParams.level ||
      extraParams.sort !== 'noi-bat',
    )

    if (filterResolution.hasFilter && filterResolution.matchingTermIds.length === 0) {
      return {
        siteName,
        courses: [],
        totalCount: 0,
        pagination: buildListingPagination({
          pathname: '/courses/',
          currentPage: 1,
          totalPages: 1,
        }),
        activeQuery: null,
        activeVocabKey,
        activeTermName: null,
        activeTermDescription: null,
        activeTermSlug: filterResolution.activeTermSlug,
        validActiveTermSlug: null,
        activeTermParamKey: filterResolution.activeTermParamKey,
        activeRootTermName: null,
        activeRootTermSlug: null,
        activeRootTermHref: null,
        activeLocationSlug: extraParams.locationSlug,
        activeLocationLabel: extraParams.locationLabel,
        activeLevel: extraParams.level,
        activeSort: extraParams.sort,
        hasFilter: true,
        hasAnyActiveFilter: true,
        clearFiltersHref: '/courses/',
        allCategoryHref,
        rootFilters: filterResolution.rootFilters,
        childFilters: [],
        termSelectOptions,
        locationOptions,
        levelOptions: COURSE_LEVEL_FILTER_OPTIONS,
        sortOptions: COURSE_SORT_OPTIONS,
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
      depth: 1,
      select: {
        title: true,
        slug: true,
        summary: true,
        heroImage: true,
        learningMode: true,
        level: true,
        durationLabel: true,
        terms: true,
        availableLocations: true,
        referencePriceVnd: true,
        acceptsWaitlist: true,
        _status: true,
      },
      overrideAccess: true,
    })

    const featuredRankByCourseId = new Map<string, number>()
    if (hotTrendSlot) {
      let rank = 1
      for (const item of hotTrendSlot.items) {
        if (item.contentType === 'courses') {
          const key = String(item.contentId)
          if (!featuredRankByCourseId.has(key)) {
            featuredRankByCourseId.set(key, rank)
            rank += 1
          }
        }
      }
    }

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
        select: {
          course: true,
          location: true,
          _status: true,
          publishStatus: true,
          startDate: true,
          endDate: true,
          registrationDeadline: true,
          capacity: true,
          priceVnd: true,
          manuallyClosed: true,
          postponed: true,
        },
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
          locationId: extractRelationId(cls.location) ?? null,
        })
        classesByCourseId.set(key, bucket)
      }
    }

    const almostFullSeats =
      typeof settings.thresholds?.almostFullSeats === 'number'
        ? settings.thresholds.almostFullSeats
        : DEFAULT_ALMOST_FULL_SEATS

    const rawCards: CourseCatalogCardProps[] = []
    for (const rawDoc of coursesResult.docs) {
      const card = mapCourseCatalogCard({
        course: rawDoc as unknown as Record<string, unknown>,
        classes: classesByCourseId.get(String(rawDoc.id)) ?? [],
        now,
        almostFullSeats,
        vocabularyKey: activeVocabKey,
        featuredRank: featuredRankByCourseId.get(String(rawDoc.id)) ?? null,
      })
      if (card) {
        rawCards.push(card)
      }
    }

    const courses = filterAndSortCourseCatalogCards(rawCards, {
      locationId: extraParams.locationId,
      level: extraParams.level,
      sort: extraParams.sort,
    })

    return {
      siteName,
      courses,
      totalCount: courses.length,
      pagination: buildListingPagination({
        pathname: '/courses/',
        currentPage: 1,
        totalPages: Math.max(1, Math.ceil(courses.length / COURSES_PAGE_SIZE)),
      }),
      activeQuery: null,
      activeVocabKey,
      activeTermName: filterResolution.activeTerm?.name ?? null,
      activeTermDescription: filterResolution.activeTerm?.description ?? null,
      activeTermSlug: filterResolution.activeTermSlug,
      validActiveTermSlug: filterResolution.activeTerm?.slug ?? null,
      activeTermParamKey: filterResolution.activeTermParamKey,
      activeRootTermName: filterResolution.activeRootTerm?.name ?? null,
      activeRootTermSlug: filterResolution.activeRootTerm?.slug ?? null,
      activeRootTermHref,
      activeLocationSlug: extraParams.locationSlug,
      activeLocationLabel: extraParams.locationLabel,
      activeLevel: extraParams.level,
      activeSort: extraParams.sort,
      hasFilter: filterResolution.hasFilter,
      hasAnyActiveFilter,
      clearFiltersHref: '/courses/',
      allCategoryHref,
      rootFilters: filterResolution.rootFilters,
      childFilters: filterResolution.childFilters,
      termSelectOptions,
      locationOptions,
      levelOptions: COURSE_LEVEL_FILTER_OPTIONS,
      sortOptions: COURSE_SORT_OPTIONS,
    }
  },
  ['courses-list-data-v3'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.courses,
      CACHE_TAGS.classes,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.placement,
      CACHE_TAGS.layout,
    ],
  },
)

const loadCachedCoursesListByKey = cache(async (cacheKey: string): Promise<CoursesListData> =>
  getCachedCoursesList(cacheKey),
)

const loadAllowedCourseVocabularyKeys = cache(async (): Promise<string[]> =>
  getCachedCourseVocabularyKeys(),
)

export async function loadCoursesListData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<CoursesListData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_COURSES_LIST
  }

  try {
    const allowedVocabularyKeys = await loadAllowedCourseVocabularyKeys()
    const cacheKey = serializeFilterQuery({
      searchParams,
      allowedVocabularyKeys: [...allowedVocabularyKeys, ...EXTRA_COURSE_FILTER_KEYS],
    })
    const base = await loadCachedCoursesListByKey(cacheKey)
    const activeQuery = sanitizeListingSearchQuery(searchParams.q)
    const requestedPage = parseListingPageParam(searchParams.page)

    const matchedCourses = activeQuery
      ? base.courses.filter((course) =>
          matchesVietnameseSearch(
            [
              course.title,
              course.summary,
              course.learningModeLabel,
              course.levelLabel,
              course.durationLabel,
              ...course.terms.map((t) => t.name),
            ],
            activeQuery,
          ),
        )
      : base.courses

    const paged = paginateListingItems(matchedCourses, {
      page: requestedPage,
      pageSize: COURSES_PAGE_SIZE,
    })

    const extraPaginationParams: Record<string, string | null> = {
      'dia-diem': base.activeLocationSlug,
      'trinh-do': base.activeLevel,
      'sap-xep': base.activeSort !== 'noi-bat' ? base.activeSort : null,
    }

    const pagination = buildListingPagination({
      pathname: '/courses/',
      currentPage: paged.currentPage,
      totalPages: paged.totalPages,
      q: activeQuery,
      term: base.activeTermSlug,
      termParamKey: base.activeTermParamKey ?? base.activeVocabKey ?? 'term',
      extraParams: extraPaginationParams,
    })

    const rebuildPillHref = (pill: CourseCatalogFilterPill): CourseCatalogFilterPill => ({
      ...pill,
      href: buildCoursesFilterHref({
        vocabKey: pill.vocabKey,
        termSlug: pill.slug,
        q: activeQuery,
        locationSlug: base.activeLocationSlug,
        level: base.activeLevel,
        sort: base.activeSort,
      }),
    })

    const allCategoryHref = buildCoursesFilterHref({
      q: activeQuery,
      locationSlug: base.activeLocationSlug,
      level: base.activeLevel,
      sort: base.activeSort,
    })

    const activeRootTermHref =
      base.activeRootTermSlug && base.activeVocabKey
        ? buildCoursesFilterHref({
            vocabKey: base.activeVocabKey,
            termSlug: base.activeRootTermSlug,
            q: activeQuery,
            locationSlug: base.activeLocationSlug,
            level: base.activeLevel,
            sort: base.activeSort,
          })
        : base.activeRootTermHref

    return {
      ...base,
      courses: paged.items,
      totalCount: paged.totalItems,
      pagination,
      activeQuery,
      hasAnyActiveFilter: base.hasAnyActiveFilter || Boolean(activeQuery),
      allCategoryHref,
      activeRootTermHref,
      rootFilters: activeQuery ? base.rootFilters.map(rebuildPillHref) : base.rootFilters,
      childFilters: activeQuery ? base.childFilters.map(rebuildPillHref) : base.childFilters,
    }
  } catch {
    return EMPTY_COURSES_LIST
  }
}
