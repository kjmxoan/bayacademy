import { unstable_cache } from 'next/cache'
import { cache } from 'react'
import { getPayload } from 'payload'

import {
  ABOUT_INTRO_PAGE_SLUGS,
  ABOUT_TEAM_PAGE_SIZE,
  type AboutIntroPageProps,
  type AboutTeamResult,
  buildAboutTeamResult,
  resolveAboutIntroPage,
} from '@/lib/about-props'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { buildListingPagination } from '@/lib/listing-query'
import { DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/seo'
import config from '@/payload.config'

interface CachedAboutDataset {
  siteName: string
  introPage: AboutIntroPageProps | null
  people: Record<string, unknown>[]
}

export interface AboutPageData {
  siteName: string
  introPage: AboutIntroPageProps | null
  team: AboutTeamResult
}

const EMPTY_ABOUT_DATA: AboutPageData = {
  siteName: DEFAULT_SITE_NAME,
  introPage: null,
  team: {
    items: [],
    totalItems: 0,
    activeQuery: null,
    hasActiveFilters: false,
    pagination: buildListingPagination({
      pathname: '/about/',
      currentPage: 1,
      totalPages: 1,
    }),
  },
}

const getCachedAboutDataset = unstable_cache(
  async (): Promise<CachedAboutDataset> => {
    const payload = await getPayload({ config })

    const [settings, pagesResult, peopleResult] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'pages',
        where: {
          and: [
            { _status: { equals: 'published' } },
            { slug: { in: [...ABOUT_INTRO_PAGE_SLUGS] } },
          ],
        },
        limit: 10,
        depth: 2,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'people',
        where: { _status: { equals: 'published' } },
        sort: 'createdAt',
        limit: 100,
        depth: 1,
        select: {
          name: true,
          slug: true,
          roleTitle: true,
          avatar: true,
          bio: true,
          kind: true,
          _status: true,
        },
        overrideAccess: true,
      }),
    ])

    const introPage = resolveAboutIntroPage(
      pagesResult.docs as unknown as Record<string, unknown>[],
    )

    return {
      siteName: resolveSiteName(settings.siteName),
      introPage,
      people: peopleResult.docs as unknown as Record<string, unknown>[],
    }
  },
  ['about-dataset-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.pages, CACHE_TAGS.people, CACHE_TAGS.layout],
  },
)

const loadCachedDataset = cache(async (): Promise<CachedAboutDataset> => getCachedAboutDataset())

export async function loadAboutPageData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<AboutPageData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_ABOUT_DATA
  }

  try {
    const dataset = await loadCachedDataset()
    const team = buildAboutTeamResult({
      people: dataset.people,
      searchParams,
      pageSize: ABOUT_TEAM_PAGE_SIZE,
    })

    return {
      siteName: dataset.siteName,
      introPage: dataset.introPage,
      team,
    }
  } catch {
    return EMPTY_ABOUT_DATA
  }
}
