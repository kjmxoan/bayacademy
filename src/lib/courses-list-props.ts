import {
  type ClassEnrollmentStatus,
  computeClassStatus,
  DEFAULT_ALMOST_FULL_SEATS,
  hasCourseDisplayedClasses,
  isClassPubliclyListed,
} from '@/domain/class'
import { getTermWithDescendantIdsBySlug, type TaxonomyId } from '@/domain/taxonomy'
import { COURSE_LEARNING_MODE_LABELS, type CourseTermPillProps } from '@/lib/course-props'
import { computeCourseCardPriceLabel, type CourseClassSummaryInput } from '@/lib/home-props'
import { type ClassStatusBadgeSpec, getClassStatusBadgeSpec } from '@/lib/layout-props'
import { sanitizeFilterQueryParams } from '@/lib/list-query'
import { extractMediaAsset, type MediaAssetProps } from '@/lib/media-asset'
import { isValidVnd } from '@/lib/money'
import { extractRelationId } from '@/lib/seo'
import type { DateInput } from '@/lib/time'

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
  terms: CourseTermPillProps[]
  hasDisplayedClasses: boolean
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
 * BR-TAX-03: Resolves active taxonomy filter for `/courses/` using ONLY valid visible
 * course vocabulary keys from CMS and slug-validated values.
 * Unknown keys and invalid slugs are ignored cleanly (unfiltered 200 result).
 * Returns the selected term ID plus ALL visible descendant term IDs.
 */
export function resolveCourseCatalogFilter(params: {
  searchParams: Record<string, string | string[] | undefined>
  vocabularies: readonly CoursesCatalogVocabularyInput[]
  terms: readonly CoursesCatalogTermInput[]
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
    allowedVocabularyKeys: vocabByKey.keys(),
  })

  let matchedVocabulary: CoursesCatalogVocabularyInput | null = null
  let activeTermSlug: string | null = null
  let hasFilter = false

  for (const [key, slug] of Object.entries(sanitizedParams)) {
    const vocab = vocabByKey.get(key)
    if (vocab) {
      matchedVocabulary = vocab
      activeTermSlug = slug
      hasFilter = true
      break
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
          href: `/courses/?${encodeURIComponent(displayVocab.key)}=${encodeURIComponent(term.slug)}`,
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
            href: `/courses/?${encodeURIComponent(displayVocab.key)}=${encodeURIComponent(term.slug)}`,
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
    hasFilter,
    matchingTermIds,
    rootFilters,
    childFilters,
  }
}

function pickCourseCardBadge(params: {
  classes: readonly CourseClassSummaryInput[]
  acceptsWaitlist: boolean
  now: DateInput
  almostFullSeats: number
}): {
  badge: ClassStatusBadgeSpec | null
  badgeState: CourseCatalogCardBadgeState | null
  listedPrices: number[]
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
    }
  }

  return { badge: null, badgeState: null, listedPrices }
}

export function mapCourseCatalogCard(params: {
  course: Record<string, unknown>
  classes: readonly CourseClassSummaryInput[]
  now: DateInput
  almostFullSeats?: number
  vocabularyKey?: string | null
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
  const { badge, badgeState, listedPrices } = pickCourseCardBadge({
    classes: params.classes,
    acceptsWaitlist,
    now: params.now,
    almostFullSeats,
  })

  const priceLabel = computeCourseCardPriceLabel({
    hasDisplayedClasses,
    classPrices: listedPrices,
    acceptsWaitlist,
    referencePriceVnd: typeof doc.referencePriceVnd === 'number' ? doc.referencePriceVnd : null,
  })

  const rawLearningMode = cleanString(doc.learningMode)
  const learningModeLabel =
    rawLearningMode === 'offline' || rawLearningMode === 'online' || rawLearningMode === 'hybrid'
      ? COURSE_LEARNING_MODE_LABELS[rawLearningMode]
      : null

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

  return {
    id: String(doc.id ?? slug),
    title,
    slug,
    href: `/courses/${slug}/`,
    summary: cleanString(doc.summary),
    heroImage: extractMediaAsset(doc.heroImage, 'card'),
    learningModeLabel,
    terms,
    hasDisplayedClasses,
    acceptsWaitlist,
    priceLabel,
    badge,
    badgeState,
  }
}
