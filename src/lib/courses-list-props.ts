import {
  type ClassEnrollmentStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  hasCourseDisplayedClasses,
  isClassAcceptingRegistration,
  isClassPubliclyListed,
} from '@/domain/class'
import { getTermWithDescendantIdsBySlug, type TaxonomyId } from '@/domain/taxonomy'
import {
  COURSE_LEARNING_MODE_LABELS,
  COURSE_LEVEL_LABELS,
  COURSE_LEVEL_VALUES,
  type CourseLevelValue,
  type CourseTermPillProps,
  isCourseLevelValue,
} from '@/lib/course-props'
import {
  buildCoursesFilterHref,
  COURSE_SORT_OPTIONS,
  COURSE_SORT_VALUES,
  type CoursesCatalogLocationOption,
  type CourseSortKey,
  isCourseSortKey,
} from '@/lib/courses-filter-url'
import { computeCourseCardPriceLabel, type CourseClassSummaryInput } from '@/lib/home-props'
import { type ClassStatusBadgeSpec, getClassStatusBadgeSpec } from '@/lib/layout-props'
import { sanitizeFilterQueryParams } from '@/lib/list-query'
import { matchesVietnameseSearch } from '@/lib/listing-query'
import { extractMediaAsset, type MediaAssetProps } from '@/lib/media-asset'
import { isValidVnd } from '@/lib/money'
import { extractRelationId } from '@/lib/seo'
import { isValidSlug } from '@/lib/slug'
import { type DateInput, formatVnDayMonth, toDate } from '@/lib/time'

export {
  buildCoursesFilterHref,
  COURSE_SORT_OPTIONS,
  COURSE_SORT_VALUES,
  type CoursesCatalogLocationOption,
  type CourseSortKey,
}

export const COURSES_PAGE_SIZE = 9

export const COURSE_LEVEL_FILTER_OPTIONS: ReadonlyArray<{
  value: CourseLevelValue
  label: string
}> = COURSE_LEVEL_VALUES.map((value) => ({
  value,
  label: COURSE_LEVEL_LABELS[value],
}))

export interface CourseTermSelectOption {
  value: string
  label: string
}

export interface CoursesCatalogVocabularyInput {
  id: number | string
  key: string
  name: string
}

export interface CoursesCatalogTermInput {
  id: number | string
  vocabularyId: number | string
  name: string
  slug: string
  description?: string | null
  parentId?: number | string | null
  order?: number | null
  visible?: boolean | null
}

export interface CoursesCatalogLocationInput {
  id: number | string
  slug: string
  name: string
  city?: string | null
}

export interface CoursesCatalogExtraParams {
  locationSlug: string | null
  locationId: string | null
  locationLabel: string | null
  level: CourseLevelValue | null
  sort: CourseSortKey
}

export interface CourseCatalogFilterPill {
  id: string
  name: string
  slug: string
  vocabKey: string
  href: string
  active: boolean
  hasActiveDescendant: boolean
}

export interface CourseCatalogFilterResolution {
  primaryVocabKey: string | null
  matchedVocabulary: CoursesCatalogVocabularyInput | null
  activeTerm: CoursesCatalogTermInput | null
  activeRootTerm: CoursesCatalogTermInput | null
  activeTermSlug: string | null
  activeTermParamKey: string | null
  hasFilter: boolean
  matchingTermIds: TaxonomyId[]
  rootFilters: CourseCatalogFilterPill[]
  childFilters: CourseCatalogFilterPill[]
}

export interface CourseCatalogCardBadgeState {
  status: ClassEnrollmentStatus | 'waitlist'
  seatsLeft: number | null
  postponed: boolean
}

export interface CourseCatalogCardProps {
  id: string
  title: string
  slug: string
  href: string
  summary: string | null
  heroImage: MediaAssetProps | null
  learningModeLabel: string | null
  level: CourseLevelValue | null
  levelLabel: string | null
  durationLabel: string | null
  terms: CourseTermPillProps[]
  locationIds: string[]
  hasDisplayedClasses: boolean
  openClassCount: number
  earliestStartTimestamp: number | null
  earliestStartDayMonth: string | null
  effectivePriceVnd: number | null
  featuredRank: number | null
  acceptsWaitlist: boolean
  priceLabel: string
  badge: ClassStatusBadgeSpec | null
  badgeState: CourseCatalogCardBadgeState | null
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function firstParam(raw: string | string[] | undefined): string | null {
  const val = Array.isArray(raw) ? raw[0] : raw
  return cleanString(val)
}

function sortTerms(a: CoursesCatalogTermInput, b: CoursesCatalogTermInput): number {
  const orderDiff = (a.order ?? 0) - (b.order ?? 0)
  return orderDiff !== 0 ? orderDiff : a.name.localeCompare(b.name, 'vi')
}

function findRootTerm(
  term: CoursesCatalogTermInput,
  termById: Map<string, CoursesCatalogTermInput>,
): CoursesCatalogTermInput {
  const visited = new Set<string>()
  let current = term
  while (current.parentId !== null && current.parentId !== undefined) {
    const key = String(current.id)
    if (visited.has(key)) {
      break
    }
    visited.add(key)
    const parent = termById.get(String(current.parentId))
    if (!parent) {
      break
    }
    current = parent
  }
  return current
}

/**
 * UX-01 #5: Strict whitelist parser for `/courses/` secondary filters & sort params:
 * - `dia-diem`: must be a valid slug matching an active CMS location.
 * - `trinh-do`: must be one of `beginner | intermediate | advanced`.
 * - `sap-xep`: must be one of `noi-bat | khai-giang | gia-tang | gia-giam` (default `noi-bat`).
 * Unknown/malformed values are silently ignored (never error).
 */
export function parseCoursesCatalogExtraParams(params: {
  searchParams: Record<string, string | string[] | undefined>
  locations: readonly CoursesCatalogLocationInput[]
}): CoursesCatalogExtraParams {
  const rawLocationSlug = firstParam(params.searchParams['dia-diem'])
  let locationSlug: string | null = null
  let locationId: string | null = null
  let locationLabel: string | null = null

  if (rawLocationSlug && isValidSlug(rawLocationSlug)) {
    const matchedLoc = params.locations.find((loc) => loc.slug === rawLocationSlug)
    if (matchedLoc) {
      locationSlug = matchedLoc.slug
      locationId = String(matchedLoc.id)
      locationLabel =
        cleanString(matchedLoc.city) || cleanString(matchedLoc.name) || matchedLoc.slug
    }
  }

  const rawLevel = firstParam(params.searchParams['trinh-do'])
  const level: CourseLevelValue | null = isCourseLevelValue(rawLevel) ? rawLevel : null

  const rawSort = firstParam(params.searchParams['sap-xep'])
  const sort: CourseSortKey = isCourseSortKey(rawSort) ? rawSort : 'noi-bat'

  return {
    locationSlug,
    locationId,
    locationLabel,
    level,
    sort,
  }
}

/**
 * Builds `<select name="term">` options dynamically from visible CMS course taxonomy terms
 * (root groups ordered by `order`, followed by indented child terms). Never hard-codes group names.
 */
export function buildCoursesTermSelectOptions(params: {
  vocabularies: readonly CoursesCatalogVocabularyInput[]
  terms: readonly CoursesCatalogTermInput[]
}): CourseTermSelectOption[] {
  const primaryVocab = params.vocabularies[0] ?? null
  if (!primaryVocab) {
    return []
  }

  const visibleTerms = params.terms
    .filter(
      (term) =>
        term.visible !== false && String(term.vocabularyId) === String(primaryVocab.id),
    )
    .sort(sortTerms)

  const roots = visibleTerms.filter((term) => term.parentId === null || term.parentId === undefined)
  const childrenByParentId = new Map<string, CoursesCatalogTermInput[]>()
  for (const term of visibleTerms) {
    if (term.parentId !== null && term.parentId !== undefined) {
      const key = String(term.parentId)
      const list = childrenByParentId.get(key) ?? []
      list.push(term)
      childrenByParentId.set(key, list)
    }
  }

  const options: CourseTermSelectOption[] = []
  const seen = new Set<string>()
  for (const root of roots) {
    if (!seen.has(root.slug)) {
      seen.add(root.slug)
      options.push({ value: root.slug, label: root.name })
    }
    const children = childrenByParentId.get(String(root.id)) ?? []
    for (const child of children) {
      if (!seen.has(child.slug)) {
        seen.add(child.slug)
        options.push({ value: child.slug, label: `— ${child.name}` })
      }
    }
  }

  return options
}

/**
 * BR-TAX-03: Resolves active taxonomy filter for `/courses/` using ONLY valid visible
 * course vocabulary keys from CMS (or unified `?term=<slug>` from UI-03) and slug-validated values.
 * Unknown keys and invalid slugs are ignored cleanly (unfiltered 200 result).
 * Returns the selected term ID plus ALL visible descendant term IDs.
 */
export function resolveCourseCatalogFilter(params: {
  searchParams: Record<string, string | string[] | undefined>
  vocabularies: readonly CoursesCatalogVocabularyInput[]
  terms: readonly CoursesCatalogTermInput[]
  extraFilters?: {
    q?: string | null
    locationSlug?: string | null
    level?: CourseLevelValue | null
    sort?: CourseSortKey | null
  }
}): CourseCatalogFilterResolution {
  const vocabByKey = new Map<string, CoursesCatalogVocabularyInput>()
  const vocabById = new Map<string, CoursesCatalogVocabularyInput>()
  for (const vocab of params.vocabularies) {
    vocabByKey.set(vocab.key, vocab)
    vocabById.set(String(vocab.id), vocab)
  }

  const primaryVocab = params.vocabularies[0] ?? null
  const visibleTerms = params.terms.filter(
    (term) => term.visible !== false && vocabById.has(String(term.vocabularyId)),
  )
  const termById = new Map<string, CoursesCatalogTermInput>()
  for (const term of visibleTerms) {
    termById.set(String(term.id), term)
  }

  const sanitizedParams = sanitizeFilterQueryParams({
    searchParams: params.searchParams,
    allowedVocabularyKeys: [...vocabByKey.keys(), 'term'],
  })

  let matchedVocabulary: CoursesCatalogVocabularyInput | null = null
  let activeTermSlug: string | null = null
  let activeTermParamKey: string | null = null
  let hasFilter = false

  // Prefer unified UI-03 `?term=<slug>` when supplied, otherwise match CMS vocabulary keys (e.g. `?linh-vuc=`)
  if (typeof sanitizedParams.term === 'string' && sanitizedParams.term.length > 0) {
    const slug = sanitizedParams.term
    const matchingVisibleTerm =
      visibleTerms.find(
        (term) =>
          term.slug === slug &&
          primaryVocab !== null &&
          String(term.vocabularyId) === String(primaryVocab.id),
      ) ?? visibleTerms.find((term) => term.slug === slug)

    matchedVocabulary = matchingVisibleTerm
      ? (vocabById.get(String(matchingVisibleTerm.vocabularyId)) ?? primaryVocab)
      : primaryVocab
    activeTermSlug = slug
    activeTermParamKey = 'term'
    hasFilter = matchedVocabulary !== null
  }

  if (!hasFilter) {
    for (const [key, slug] of Object.entries(sanitizedParams)) {
      if (key === 'term') {
        continue
      }
      const vocab = vocabByKey.get(key)
      if (vocab) {
        matchedVocabulary = vocab
        activeTermSlug = slug
        activeTermParamKey = vocab.key
        hasFilter = true
        break
      }
    }
  }

  const displayVocab = matchedVocabulary ?? primaryVocab
  const displayVocabTerms = displayVocab
    ? visibleTerms
        .filter((term) => String(term.vocabularyId) === String(displayVocab.id))
        .sort(sortTerms)
    : []

  let activeTerm: CoursesCatalogTermInput | null = null
  let activeRootTerm: CoursesCatalogTermInput | null = null
  let matchingTermIds: TaxonomyId[] = []

  if (hasFilter && matchedVocabulary && activeTermSlug) {
    const vocabNodes = params.terms
      .filter((term) => String(term.vocabularyId) === String(matchedVocabulary.id))
      .map((term) => ({
        id: term.id,
        vocabularyId: term.vocabularyId,
        slug: term.slug,
        parentId: term.parentId ?? null,
        visible: term.visible,
        order: term.order,
      }))

    matchingTermIds = getTermWithDescendantIdsBySlug(
      vocabNodes,
      matchedVocabulary.id,
      activeTermSlug,
      { onlyVisible: true },
    )

    if (matchingTermIds.length > 0) {
      activeTerm =
        displayVocabTerms.find((term) => String(term.id) === String(matchingTermIds[0])) ?? null
      if (activeTerm) {
        activeRootTerm = findRootTerm(activeTerm, termById)
      }
    }
  }

  const rootTerms = displayVocabTerms.filter(
    (term) => term.parentId === null || term.parentId === undefined,
  )

  const rootFilters: CourseCatalogFilterPill[] = displayVocab
    ? rootTerms.map((term) => {
        const isDirectActive = activeTerm !== null && String(activeTerm.id) === String(term.id)
        const hasActiveDescendant =
          activeRootTerm !== null &&
          !isDirectActive &&
          String(activeRootTerm.id) === String(term.id)
        return {
          id: String(term.id),
          name: term.name,
          slug: term.slug,
          vocabKey: displayVocab.key,
          href: buildCoursesFilterHref({
            vocabKey: displayVocab.key,
            termSlug: term.slug,
            q: params.extraFilters?.q,
            locationSlug: params.extraFilters?.locationSlug,
            level: params.extraFilters?.level,
            sort: params.extraFilters?.sort,
          }),
          active: isDirectActive,
          hasActiveDescendant,
        }
      })
    : []

  const childFilters: CourseCatalogFilterPill[] =
    displayVocab && activeRootTerm
      ? displayVocabTerms
          .filter(
            (term) =>
              term.parentId !== null &&
              term.parentId !== undefined &&
              String(term.parentId) === String(activeRootTerm.id),
          )
          .map((term) => ({
            id: String(term.id),
            name: term.name,
            slug: term.slug,
            vocabKey: displayVocab.key,
            href: buildCoursesFilterHref({
              vocabKey: displayVocab.key,
              termSlug: term.slug,
              q: params.extraFilters?.q,
              locationSlug: params.extraFilters?.locationSlug,
              level: params.extraFilters?.level,
              sort: params.extraFilters?.sort,
            }),
            active: activeTerm !== null && String(activeTerm.id) === String(term.id),
            hasActiveDescendant: false,
          }))
      : []

  return {
    primaryVocabKey: primaryVocab?.key ?? null,
    matchedVocabulary,
    activeTerm,
    activeRootTerm,
    activeTermSlug,
    activeTermParamKey,
    hasFilter,
    matchingTermIds,
    rootFilters,
    childFilters,
  }
}

function summarizeCourseClasses(params: {
  classes: readonly CourseClassSummaryInput[]
  acceptsWaitlist: boolean
  now: DateInput
  almostFullSeats: number
}): {
  badge: ClassStatusBadgeSpec | null
  badgeState: CourseCatalogCardBadgeState | null
  listedPrices: number[]
  listedLocationIds: string[]
  openClassCount: number
  earliestStartTimestamp: number | null
  earliestStartDayMonth: string | null
} {
  const computedList = params.classes
    .map((cls) => ({
      cls,
      computed: computeClassStatus(cls, {
        now: params.now,
        seatsTaken: cls.seatsTaken ?? 0,
        almostFullSeats: params.almostFullSeats,
      }),
    }))
    .filter(({ computed }) => isClassPubliclyListed(computed))

  const listedPrices = computedList
    .map(({ cls }) => cls.priceVnd)
    .filter((price) => isValidVnd(price))

  const listedLocationIds: string[] = []
  const seenLocIds = new Set<string>()
  let openClassCount = 0
  let earliestOpenTime: number | null = null
  let earliestOpenDate: DateInput | null = null
  let earliestAnyTime: number | null = null
  let earliestAnyDate: DateInput | null = null

  for (const { cls, computed } of computedList) {
    if (cls.locationId !== undefined && cls.locationId !== null) {
      const locKey = String(cls.locationId)
      if (!seenLocIds.has(locKey)) {
        seenLocIds.add(locKey)
        listedLocationIds.push(locKey)
      }
    }

    const accepting = isClassAcceptingRegistration(computed.enrollmentStatus)
    if (accepting) {
      openClassCount += 1
    }

    try {
      const ts = toDate(cls.startDate).getTime()
      if (earliestAnyTime === null || ts < earliestAnyTime) {
        earliestAnyTime = ts
        earliestAnyDate = cls.startDate
      }
      if (accepting && (earliestOpenTime === null || ts < earliestOpenTime)) {
        earliestOpenTime = ts
        earliestOpenDate = cls.startDate
      }
    } catch {
      // Skip malformed date
    }
  }

  const chosenStartTimestamp = earliestOpenTime ?? earliestAnyTime
  const chosenStartDate = earliestOpenDate ?? earliestAnyDate
  let earliestStartDayMonth: string | null = null
  if (chosenStartDate !== null) {
    try {
      earliestStartDayMonth = formatVnDayMonth(chosenStartDate)
    } catch {
      earliestStartDayMonth = null
    }
  }

  const openEntry = computedList.find(({ computed }) => computed.enrollmentStatus === 'open')
  if (openEntry) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'open',
      seatsLeft: null,
      postponed: false,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  const almostFullEntry = computedList.find(
    ({ computed }) => computed.enrollmentStatus === 'almost_full',
  )
  if (almostFullEntry) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'almost_full',
      seatsLeft: almostFullEntry.computed.seatsLeft,
      postponed: false,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  const fullEntry = computedList.find(({ computed }) => computed.enrollmentStatus === 'full')
  if (fullEntry) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'full',
      seatsLeft: 0,
      postponed: false,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  const postponedEntry = computedList.find(({ computed }) => computed.postponed)
  if (postponedEntry) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'closed',
      seatsLeft: 0,
      postponed: true,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  const closedEntry = computedList.find(({ computed }) => computed.enrollmentStatus === 'closed')
  if (closedEntry) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'closed',
      seatsLeft: 0,
      postponed: false,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  if (params.acceptsWaitlist) {
    const badgeState: CourseCatalogCardBadgeState = {
      status: 'waitlist',
      seatsLeft: null,
      postponed: false,
    }
    return {
      badge: getClassStatusBadgeSpec(badgeState),
      badgeState,
      listedPrices,
      listedLocationIds,
      openClassCount,
      earliestStartTimestamp: chosenStartTimestamp,
      earliestStartDayMonth,
    }
  }

  return {
    badge: null,
    badgeState: null,
    listedPrices,
    listedLocationIds,
    openClassCount,
    earliestStartTimestamp: chosenStartTimestamp,
    earliestStartDayMonth,
  }
}

export function mapCourseCatalogCard(params: {
  course: Record<string, unknown>
  classes: readonly CourseClassSummaryInput[]
  now: DateInput
  almostFullSeats?: number
  vocabularyKey?: string | null
  featuredRank?: number | null
}): CourseCatalogCardProps | null {
  const doc = params.course
  const title = cleanString(doc.title)
  const slug = cleanString(doc.slug)
  if (!title || !slug) {
    return null
  }

  const vocabKey = params.vocabularyKey ?? 'linh-vuc'
  const almostFullSeats = params.almostFullSeats ?? DEFAULT_ALMOST_FULL_SEATS
  const acceptsWaitlist = doc.acceptsWaitlist !== false
  const hasDisplayedClasses = hasCourseDisplayedClasses(params.classes, {
    now: params.now,
    almostFullSeats,
  })
  const summary = summarizeCourseClasses({
    classes: params.classes,
    acceptsWaitlist,
    now: params.now,
    almostFullSeats,
  })

  const referencePriceVnd =
    typeof doc.referencePriceVnd === 'number' && isValidVnd(doc.referencePriceVnd)
      ? doc.referencePriceVnd
      : null

  const priceLabel = computeCourseCardPriceLabel({
    hasDisplayedClasses,
    classPrices: summary.listedPrices,
    acceptsWaitlist,
    referencePriceVnd,
  })

  const effectivePriceVnd =
    summary.listedPrices.length > 0 ? Math.min(...summary.listedPrices) : referencePriceVnd

  const rawLearningMode = cleanString(doc.learningMode)
  const learningModeLabel =
    rawLearningMode === 'offline' || rawLearningMode === 'online' || rawLearningMode === 'hybrid'
      ? COURSE_LEARNING_MODE_LABELS[rawLearningMode]
      : null

  const rawLevel = cleanString(doc.level)
  const level: CourseLevelValue | null = isCourseLevelValue(rawLevel) ? rawLevel : null
  const levelLabel = level ? COURSE_LEVEL_LABELS[level] : null
  const durationLabel = cleanString(doc.durationLabel)

  const terms: CourseTermPillProps[] = []
  if (Array.isArray(doc.terms)) {
    for (const rawTerm of doc.terms) {
      if (!rawTerm || typeof rawTerm !== 'object') {
        continue
      }
      const term = rawTerm as Record<string, unknown>
      if (term.visible === false) {
        continue
      }
      const name = cleanString(term.name)
      const termSlug = cleanString(term.slug)
      const id = extractRelationId(term)
      if (name && termSlug && id !== undefined) {
        terms.push({
          id: String(id),
          name,
          slug: termSlug,
          href: `/courses/?${encodeURIComponent(vocabKey)}=${encodeURIComponent(termSlug)}`,
        })
      }
    }
  }

  const locationIdSet = new Set<string>(summary.listedLocationIds)
  if (Array.isArray(doc.availableLocations)) {
    for (const rawLoc of doc.availableLocations) {
      const locId = extractRelationId(rawLoc)
      if (locId !== undefined) {
        locationIdSet.add(String(locId))
      }
    }
  }

  return {
    id: String(doc.id ?? slug),
    title,
    slug,
    href: `/courses/${slug}/`,
    summary: cleanString(doc.summary),
    heroImage: extractMediaAsset(doc.heroImage, 'card'),
    learningModeLabel,
    level,
    levelLabel,
    durationLabel,
    terms,
    locationIds: Array.from(locationIdSet),
    hasDisplayedClasses,
    openClassCount: summary.openClassCount,
    earliestStartTimestamp: summary.earliestStartTimestamp,
    earliestStartDayMonth: summary.earliestStartDayMonth,
    effectivePriceVnd,
    featuredRank: params.featuredRank ?? null,
    acceptsWaitlist,
    priceLabel,
    badge: summary.badge,
    badgeState: summary.badgeState,
  }
}

/**
 * UX-01 #5 & UI-03: Pure filter + search + sort pipeline for `/courses/` cards.
 */
export function filterAndSortCourseCatalogCards(
  cards: readonly CourseCatalogCardProps[],
  options: {
    locationId: string | null
    level: CourseLevelValue | null
    sort: CourseSortKey
    query?: string | null
  },
): CourseCatalogCardProps[] {
  const filtered = cards.filter((card) => {
    if (options.locationId && !card.locationIds.includes(options.locationId)) {
      return false
    }
    if (options.level && card.level !== options.level) {
      return false
    }
    if (
      options.query &&
      !matchesVietnameseSearch(
        [
          card.title,
          card.summary,
          card.learningModeLabel,
          card.levelLabel,
          card.durationLabel,
          ...card.terms.map((t) => t.name),
        ],
        options.query,
      )
    ) {
      return false
    }
    return true
  })

  return [...filtered].sort((a, b) => {
    switch (options.sort) {
      case 'khai-giang': {
        const aTime = a.earliestStartTimestamp ?? Number.POSITIVE_INFINITY
        const bTime = b.earliestStartTimestamp ?? Number.POSITIVE_INFINITY
        if (aTime !== bTime) {
          return aTime - bTime
        }
        return a.title.localeCompare(b.title, 'vi')
      }
      case 'gia-tang': {
        const aPrice = a.effectivePriceVnd ?? Number.POSITIVE_INFINITY
        const bPrice = b.effectivePriceVnd ?? Number.POSITIVE_INFINITY
        if (aPrice !== bPrice) {
          return aPrice - bPrice
        }
        return a.title.localeCompare(b.title, 'vi')
      }
      case 'gia-giam': {
        const aPrice = a.effectivePriceVnd ?? -1
        const bPrice = b.effectivePriceVnd ?? -1
        if (aPrice !== bPrice) {
          return bPrice - aPrice
        }
        return a.title.localeCompare(b.title, 'vi')
      }
      case 'noi-bat':
      default: {
        const aRank = a.featuredRank ?? Number.POSITIVE_INFINITY
        const bRank = b.featuredRank ?? Number.POSITIVE_INFINITY
        if (aRank !== bRank) {
          return aRank - bRank
        }
        if (a.openClassCount !== b.openClassCount) {
          return b.openClassCount - a.openClassCount
        }
        return a.title.localeCompare(b.title, 'vi')
      }
    }
  })
}
