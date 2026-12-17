import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { getPayload } from 'payload'

import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  buildSearchSuggestions,
  createEmptySearchPageResult,
  type ExecutedSiteSearchResult,
  executeSiteSearch,
  extractPopularSearchKeywords,
  sanitizeSearchQuery,
  SEARCH_PAGE_SIZE,
  SEARCH_SUGGEST_MAX_RESULTS,
  SEARCH_SUGGEST_MIN_LENGTH,
  type SearchContentDataset,
  type SearchSuggestionItem,
} from '@/lib/search-props'
import { DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

export interface SearchPageData extends ExecutedSiteSearchResult {
  siteName: string
}

const getCachedSearchContentDataset = unstable_cache(
  async (): Promise<SearchContentDataset> => {
    const payload = await getPayload({ config })

    const [coursesResult, postsResult, projectsResult, storiesResult] = await Promise.all([
      payload.find({
        collection: 'courses',
        where: { _status: { equals: 'published' } },
        sort: 'title',
        limit: 150,
        depth: 1,
        select: {
          title: true,
          slug: true,
          summary: true,
          overview: true,
          heroImage: true,
          durationLabel: true,
          terms: true,
          updatedAt: true,
          createdAt: true,
          _status: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'posts',
        where: { _status: { equals: 'published' } },
        sort: '-publishedAt',
        limit: 150,
        depth: 1,
        select: {
          title: true,
          slug: true,
          excerpt: true,
          cover: true,
          body: true,
          author: true,
          terms: true,
          publishedAt: true,
          updatedAt: true,
          createdAt: true,
          _status: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'projects',
        where: { _status: { equals: 'published' } },
        sort: '-projectDate',
        limit: 150,
        depth: 1,
        select: {
          title: true,
          slug: true,
          summary: true,
          cover: true,
          body: true,
          clientName: true,
          projectDate: true,
          terms: true,
          updatedAt: true,
          createdAt: true,
          _status: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'student-stories',
        where: {
          and: [{ _status: { equals: 'published' } }, { consentConfirmed: { equals: true } }],
        },
        sort: '-publishedAt',
        limit: 150,
        depth: 1,
        // Strictly omit studentPhone & consentNote from all public reads
        select: {
          title: true,
          slug: true,
          studentName: true,
          avatar: true,
          course: true,
          outcomeHeadline: true,
          summary: true,
          body: true,
          gallery: true,
          videos: true,
          consentConfirmed: true,
          publishedAt: true,
          updatedAt: true,
          createdAt: true,
          _status: true,
        },
        overrideAccess: true,
      }),
    ])

    return {
      courses: coursesResult.docs as unknown as Record<string, unknown>[],
      posts: postsResult.docs as unknown as Record<string, unknown>[],
      projects: projectsResult.docs as unknown as Record<string, unknown>[],
      stories: storiesResult.docs as unknown as Record<string, unknown>[],
    }
  },
  ['site-search-content-dataset-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.courses,
      CACHE_TAGS.posts,
      CACHE_TAGS.projects,
      CACHE_TAGS.studentStories,
      CACHE_TAGS.people,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.layout,
    ],
  },
)

const getCachedPopularSearchKeywordsAndSiteName = unstable_cache(
  async (): Promise<{ siteName: string; keywords: string[] }> => {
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
        select: {
          key: true,
          appliesTo: true,
          visible: true,
        },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'terms',
        where: { visible: { equals: true } },
        sort: 'order',
        limit: 200,
        depth: 0,
        select: {
          vocabulary: true,
          name: true,
          parent: true,
          order: true,
          visible: true,
        },
        overrideAccess: true,
      }),
    ])

    return {
      siteName: resolveSiteName(settings.siteName),
      keywords: extractPopularSearchKeywords({
        vocabularies: vocabsResult.docs as unknown as Record<string, unknown>[],
        terms: termsResult.docs as unknown as Record<string, unknown>[],
        limit: 6,
      }),
    }
  },
  ['site-search-popular-keywords-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.taxonomy, CACHE_TAGS.courses, CACHE_TAGS.layout],
  },
)

const loadCachedContentDataset = cache(async (): Promise<SearchContentDataset> =>
  getCachedSearchContentDataset(),
)

const loadCachedPopularMeta = cache(async () => getCachedPopularSearchKeywordsAndSiteName())

export async function loadSearchPageData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<SearchPageData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return {
      siteName: DEFAULT_SITE_NAME,
      ...createEmptySearchPageResult(),
      popularKeywords: [],
    }
  }

  try {
    const popularMeta = await loadCachedPopularMeta()
    const result = await executeSiteSearch({
      searchParams,
      loadContentDataset: loadCachedContentDataset,
      loadPopularKeywords: async () => popularMeta.keywords,
      pageSize: SEARCH_PAGE_SIZE,
    })

    return {
      siteName: popularMeta.siteName,
      ...result,
    }
  } catch {
    return {
      siteName: DEFAULT_SITE_NAME,
      ...createEmptySearchPageResult(),
      popularKeywords: [],
    }
  }
}

export async function loadSearchSuggestionsData(rawQuery: string): Promise<SearchSuggestionItem[]> {
  const sanitized = sanitizeSearchQuery(rawQuery)
  if (!sanitized || sanitized.length < SEARCH_SUGGEST_MIN_LENGTH) {
    return []
  }

  if (!process.env.DATABASE_URI?.trim()) {
    return []
  }

  try {
    const dataset = await getCachedSearchContentDataset()
    return buildSearchSuggestions({
      ...dataset,
      rawQuery: sanitized,
      limit: SEARCH_SUGGEST_MAX_RESULTS,
    })
  } catch {
    return []
  }
}
