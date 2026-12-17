import { unstable_cache } from 'next/cache'
import { getPayload, type Where } from 'payload'

import type { ListingCardItem } from '@/components/listing'
import { computeClassStatus, isClassPubliclyListed } from '@/domain/class'
import { getTermWithDescendantIdsBySlug } from '@/domain/taxonomy'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { mapProjectToCommunityItem } from '@/lib/community-props'
import type { ContentSeoMetaFields } from '@/lib/course-data'
import { mapProjectRecordToCard, type ProjectCardProps } from '@/lib/home-secondary-props'
import { buildVideoObjectJsonLdList, extractCmsVideoJsonLdInputs } from '@/lib/jsonld'
import { extractMediaAsset } from '@/lib/media-asset'
import {
  buildProjectSeoMetadata,
  mapProjectDetailProps,
  type ProjectDetailProps,
  type ProjectSeoMetadataResult,
} from '@/lib/project-props'
import { DEFAULT_SITE_NAME, extractRelationId, resolveSiteName } from '@/lib/seo'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import config from '@/payload.config'

export interface ProjectFilterOption {
  id: string
  name: string
  slug: string
  vocabKey: string
  href: string
  active: boolean
}

export interface ProjectsListData {
  siteName: string
  projects: ProjectCardProps[]
  filterVocabKey: string | null
  activeTermSlug: string | null
  filters: ProjectFilterOption[]
}

export interface ProjectDetailPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  project: ProjectDetailProps
  isDraft: boolean
  seo: ProjectSeoMetadataResult
  seoMeta: ContentSeoMetaFields
  videoJsonLdList: Array<Record<string, unknown>>
  relatedItems: ListingCardItem[]
}

const EMPTY_PROJECTS_LIST: ProjectsListData = {
  siteName: DEFAULT_SITE_NAME,
  projects: [],
  filterVocabKey: null,
  activeTermSlug: null,
  filters: [],
}

const getCachedProjectsList = unstable_cache(
  async (vocabKey: string, termSlug: string): Promise<ProjectsListData> => {
    const payload = await getPayload({ config })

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
        where: { visible: { equals: true } },
        sort: 'order',
        limit: 500,
        depth: 0,
        overrideAccess: true,
      }),
    ])

    const projectVocab =
      vocabsResult.docs.find(
        (vocab) => Array.isArray(vocab.appliesTo) && vocab.appliesTo.includes('projects'),
      ) ?? null

    const filterVocabKey = projectVocab?.key ?? null
    const vocabTerms = projectVocab
      ? termsResult.docs.filter(
          (term) => String(extractRelationId(term.vocabulary)) === String(projectVocab.id),
        )
      : []

    const activeTermSlug =
      filterVocabKey && vocabKey === filterVocabKey && termSlug ? termSlug : null

    const whereClauses: Where[] = [{ _status: { equals: 'published' } }]

    if (projectVocab && activeTermSlug) {
      const nodes = vocabTerms.map((term) => ({
        id: term.id,
        vocabularyId: projectVocab.id,
        slug: term.slug,
        parentId: extractRelationId(term.parent) ?? null,
        visible: term.visible,
        order: term.order,
      }))
      const matchingIds = getTermWithDescendantIdsBySlug(nodes, projectVocab.id, activeTermSlug, {
        onlyVisible: true,
      })

      if (matchingIds.length > 0) {
        whereClauses.push({ terms: { in: matchingIds } })
      } else {
        return {
          siteName: resolveSiteName(settings.siteName),
          projects: [],
          filterVocabKey,
          activeTermSlug,
          filters: vocabTerms.map((term) => ({
            id: String(term.id),
            name: term.name,
            slug: term.slug,
            vocabKey: projectVocab.key,
            href: `/projects/?${encodeURIComponent(projectVocab.key)}=${encodeURIComponent(term.slug)}`,
            active: term.slug === activeTermSlug,
          })),
        }
      }
    }

    const projectsResult = await payload.find({
      collection: 'projects',
      where: whereClauses.length === 1 ? whereClauses[0] : { and: whereClauses },
      sort: '-projectDate',
      limit: 60,
      depth: 2,
      overrideAccess: true,
    })

    const projects: ProjectCardProps[] = []
    for (const rawDoc of projectsResult.docs) {
      const card = mapProjectRecordToCard(rawDoc as unknown as Record<string, unknown>, 'card')
      if (card) {
        projects.push(card)
      }
    }

    const filters: ProjectFilterOption[] = projectVocab
      ? vocabTerms.map((term) => ({
          id: String(term.id),
          name: term.name,
          slug: term.slug,
          vocabKey: projectVocab.key,
          href: `/projects/?${encodeURIComponent(projectVocab.key)}=${encodeURIComponent(term.slug)}`,
          active: term.slug === activeTermSlug,
        }))
      : []

    return {
      siteName: resolveSiteName(settings.siteName),
      projects,
      filterVocabKey,
      activeTermSlug,
      filters,
    }
  },
  ['projects-list-data'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.projects, CACHE_TAGS.taxonomy, CACHE_TAGS.layout],
  },
)

async function fetchProjectDetailUncached(
  slug: string,
  options?: { draft?: boolean; user?: unknown },
): Promise<ProjectDetailPageData | null> {
  const payload = await getPayload({ config })
  const now = new Date()
  const isDraftMode = options?.draft === true && Boolean(options?.user)

  const [settings, projectQuery, vocabsResult] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    isDraftMode
      ? payload.find({
          collection: 'projects',
          where: { slug: { equals: slug } },
          limit: 1,
          depth: 2,
          draft: true,
          user: options?.user as never,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'projects',
          where: {
            and: [{ slug: { equals: slug } }, { _status: { equals: 'published' } }],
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

  const projectDoc = projectQuery.docs[0]
  if (!projectDoc) {
    return null
  }

  const relatedProjectsQuery = await payload.find({
    collection: 'projects',
    where: {
      and: [{ _status: { equals: 'published' } }, { id: { not_equals: projectDoc.id } }],
    },
    sort: '-projectDate',
    limit: 3,
    depth: 1,
    overrideAccess: true,
  })

  const relatedItems: ListingCardItem[] = []
  for (const rawRelated of relatedProjectsQuery.docs) {
    const card = mapProjectToCommunityItem(rawRelated as unknown as Record<string, unknown>)
    if (card) {
      relatedItems.push(card)
    }
  }

  const projectRecord = projectDoc as unknown as Record<string, unknown>
  const relatedCourseIds: Array<number | string> = []
  if (Array.isArray(projectDoc.relatedCourses)) {
    for (const item of projectDoc.relatedCourses) {
      const id = extractRelationId(item)
      if (id !== undefined) {
        relatedCourseIds.push(id)
      }
    }
  }

  const classPricesByCourseId = new Map<number | string, number[]>()
  if (relatedCourseIds.length > 0) {
    const classesQuery = await payload.find({
      collection: 'classes',
      where: {
        and: [{ _status: { equals: 'published' } }, { course: { in: relatedCourseIds } }],
      },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })

    for (const cls of classesQuery.docs) {
      const courseId = extractRelationId(cls.course)
      if (courseId === undefined || !cls.startDate) {
        continue
      }
      const computed = computeClassStatus(
        {
          _status: cls._status,
          publishStatus: cls.publishStatus ?? null,
          startDate: cls.startDate,
          endDate: cls.endDate ?? null,
          registrationDeadline: cls.registrationDeadline ?? null,
          capacity: cls.capacity,
          manuallyClosed: cls.manuallyClosed,
          postponed: cls.postponed,
        },
        { now, seatsTaken: 0 },
      )
      if (!isClassPubliclyListed(computed)) {
        continue
      }
      const key = String(courseId)
      const existing = classPricesByCourseId.get(key) ?? []
      existing.push(cls.priceVnd)
      classPricesByCourseId.set(key, existing)
    }
  }

  const projectVocab = vocabsResult.docs.find(
    (vocab) => Array.isArray(vocab.appliesTo) && vocab.appliesTo.includes('projects'),
  )

  const detail = mapProjectDetailProps({
    project: projectRecord,
    classPricesByCourseId,
    vocabularyKey: projectVocab?.key ?? 'loai-job',
  })
  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  const rawMeta =
    projectRecord.meta && typeof projectRecord.meta === 'object'
      ? (projectRecord.meta as Record<string, unknown>)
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

  const seo = buildProjectSeoMetadata({
    project: projectRecord,
  })

  const videoJsonLdList = buildVideoObjectJsonLdList(
    extractCmsVideoJsonLdInputs({
      rawVideos: projectRecord.videos,
      fallbackDescription: metaDescription ?? detail.summary,
      fallbackThumbnailUrl: detail.cover?.url ?? null,
      uploadDate:
        (typeof projectRecord.projectDate === 'string' && projectRecord.projectDate) ||
        (typeof projectRecord.updatedAt === 'string' && projectRecord.updatedAt) ||
        null,
      preferredPosterSize: 'hero',
    }),
  )

  return {
    siteName: siteSeo.siteName,
    siteSeo,
    project: detail,
    isDraft: projectDoc._status !== 'published',
    seo,
    seoMeta: {
      metaTitle,
      metaDescription,
      metaImage,
    },
    videoJsonLdList,
    relatedItems,
  }
}

const getCachedProjectDetail = unstable_cache(
  async (slug: string): Promise<ProjectDetailPageData | null> => fetchProjectDetailUncached(slug),
  ['project-detail-data-v3'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.projects,
      CACHE_TAGS.courses,
      CACHE_TAGS.classes,
      CACHE_TAGS.people,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.layout,
    ],
  },
)

export async function loadProjectsListData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<ProjectsListData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_PROJECTS_LIST
  }

  let selectedVocabKey = ''
  let selectedTermSlug = ''
  for (const [key, rawVal] of Object.entries(searchParams)) {
    const val = Array.isArray(rawVal) ? rawVal[0] : rawVal
    if (typeof val === 'string' && val.trim().length > 0) {
      selectedVocabKey = key.trim()
      selectedTermSlug = val.trim()
      break
    }
  }

  try {
    return await getCachedProjectsList(selectedVocabKey, selectedTermSlug)
  } catch {
    return EMPTY_PROJECTS_LIST
  }
}

export async function loadProjectDetailData(
  slug: string,
  options?: { draft?: boolean; user?: unknown },
): Promise<ProjectDetailPageData | null> {
  if (!process.env.DATABASE_URI?.trim() || !slug.trim()) {
    return null
  }

  try {
    if (options?.draft && options.user) {
      return await fetchProjectDetailUncached(slug.trim(), options)
    }
    return await getCachedProjectDetail(slug.trim())
  } catch {
    return null
  }
}
