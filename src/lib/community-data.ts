import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { getPayload } from 'payload'

import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  buildCommunityListResult,
  COMMUNITY_PAGE_SIZE,
  type CommunityListResult,
} from '@/lib/community-props'
import { buildListingPagination } from '@/lib/listing-query'
import { DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

interface CachedCommunityDataset {
  siteName: string
  posts: Record<string, unknown>[]
  stories: Record<string, unknown>[]
  projects: Record<string, unknown>[]
}

export interface CommunityPageData extends CommunityListResult {
  siteName: string
}

const EMPTY_COMMUNITY_DATA: CommunityPageData = {
  siteName: DEFAULT_SITE_NAME,
  items: [],
  totalItems: 0,
  activeTermSlug: null,
  activeTermLabel: null,
  activeQuery: null,
  hasActiveFilters: false,
  pagination: buildListingPagination({
    pathname: '/community/',
    currentPage: 1,
    totalPages: 1,
  }),
}

const getCachedCommunityDataset = unstable_cache(
  async (): Promise<CachedCommunityDataset> => {
    const payload = await getPayload({ config })

    const [settings, postsResult, storiesResult, projectsResult] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'posts',
        where: { _status: { equals: 'published' } },
        sort: '-publishedAt',
        limit: 100,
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
        collection: 'student-stories',
        where: {
          and: [{ _status: { equals: 'published' } }, { consentConfirmed: { equals: true } }],
        },
        sort: '-publishedAt',
        limit: 100,
        depth: 1,
        // Strictly omit studentPhone & consentNote from public reads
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
      payload.find({
        collection: 'projects',
        where: { _status: { equals: 'published' } },
        sort: '-projectDate',
        limit: 100,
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
    ])

    return {
      siteName: resolveSiteName(settings.siteName),
      posts: postsResult.docs as unknown as Record<string, unknown>[],
      stories: storiesResult.docs as unknown as Record<string, unknown>[],
      projects: projectsResult.docs as unknown as Record<string, unknown>[],
    }
  },
  ['community-dataset-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [
      CACHE_TAGS.posts,
      CACHE_TAGS.projects,
      CACHE_TAGS.studentStories,
      CACHE_TAGS.courses,
      CACHE_TAGS.people,
      CACHE_TAGS.taxonomy,
      CACHE_TAGS.layout,
    ],
  },
)

const loadCachedDataset = cache(async (): Promise<CachedCommunityDataset> =>
  getCachedCommunityDataset(),
)

export async function loadCommunityListData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<CommunityPageData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_COMMUNITY_DATA
  }

  try {
    const dataset = await loadCachedDataset()
    const result = buildCommunityListResult({
      posts: dataset.posts,
      stories: dataset.stories,
      projects: dataset.projects,
      searchParams,
      pageSize: COMMUNITY_PAGE_SIZE,
    })

    return {
      siteName: dataset.siteName,
      ...result,
    }
  } catch {
    return EMPTY_COMMUNITY_DATA
  }
}
