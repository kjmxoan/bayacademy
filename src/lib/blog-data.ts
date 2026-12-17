import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import type { ListingCardItem } from '@/components/listing'
import {
  BLOG_PAGE_SIZE,
  type BlogCardProps,
  type BlogDetailProps,
  type BlogPaginationProps,
  type BlogPostSeoMetadataResult,
  buildBlogPagination,
  buildBlogPostSeoMetadata,
  mapBlogCardProps,
  mapBlogDetailProps,
  parseBlogPageParam,
  serializeBlogListCacheKey,
} from '@/lib/blog-props'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { mapPostToCommunityItem } from '@/lib/community-props'
import type { ContentSeoMetaFields } from '@/lib/course-data'
import { buildVideoObjectJsonLdList, extractCmsVideoJsonLdInputs } from '@/lib/jsonld'
import { deserializeFilterQuery } from '@/lib/list-query'
import { extractMediaAsset } from '@/lib/media-asset'
import { DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/seo'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import config from '@/payload.config'
import type { User } from '@/payload-types'

export interface BlogListData {
  siteName: string
  posts: BlogCardProps[]
  totalDocs: number
  pagination: BlogPaginationProps
}

export interface BlogDetailPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  post: BlogDetailProps
  seo: BlogPostSeoMetadataResult
  seoMeta: ContentSeoMetaFields
  videoJsonLdList: Array<Record<string, unknown>>
  relatedItems: ListingCardItem[]
}

const EMPTY_BLOG_LIST: BlogListData = {
  siteName: DEFAULT_SITE_NAME,
  posts: [],
  totalDocs: 0,
  pagination: buildBlogPagination({ currentPage: 1, totalPages: 1 }),
}

const getCachedBlogList = unstable_cache(
  async (serializedQuery: string): Promise<BlogListData> => {
    const requestedPage = parseBlogPageParam(deserializeFilterQuery(serializedQuery).page)
    const payload = await getPayload({ config })

    const [settings, initialResult] = await Promise.all([
      payload.findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      }),
      payload.find({
        collection: 'posts',
        where: { _status: { equals: 'published' } },
        sort: '-publishedAt',
        page: requestedPage,
        limit: BLOG_PAGE_SIZE,
        depth: 2,
        overrideAccess: true,
      }),
    ])

    const totalPages = Math.max(1, initialResult.totalPages || 1)
    const clampedPage = Math.min(requestedPage, totalPages)

    const finalResult =
      clampedPage !== requestedPage
        ? await payload.find({
            collection: 'posts',
            where: { _status: { equals: 'published' } },
            sort: '-publishedAt',
            page: clampedPage,
            limit: BLOG_PAGE_SIZE,
            depth: 2,
            overrideAccess: true,
          })
        : initialResult

    const posts: BlogCardProps[] = []
    for (const rawDoc of finalResult.docs) {
      const card = mapBlogCardProps(rawDoc as unknown as Record<string, unknown>)
      if (card) {
        posts.push(card)
      }
    }

    return {
      siteName: resolveSiteName(settings.siteName),
      posts,
      totalDocs: finalResult.totalDocs,
      pagination: buildBlogPagination({
        currentPage: clampedPage,
        totalPages,
      }),
    }
  },
  ['blog-list-data'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.posts, CACHE_TAGS.people, CACHE_TAGS.taxonomy, CACHE_TAGS.layout],
  },
)

async function fetchBlogDetailFromDb(params: {
  slug: string
  draft: boolean
  user?: User | null
}): Promise<BlogDetailPageData | null> {
  const payload = await getPayload({ config })

  const [settings, postQuery] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    params.draft
      ? payload.find({
          collection: 'posts',
          where: { slug: { equals: params.slug } },
          limit: 1,
          depth: 2,
          draft: true,
          user: params.user ?? undefined,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'posts',
          where: {
            and: [{ slug: { equals: params.slug } }, { _status: { equals: 'published' } }],
          },
          limit: 1,
          depth: 2,
          overrideAccess: true,
        }),
  ])

  const postDoc = postQuery.docs[0]
  if (!postDoc) {
    return null
  }

  const relatedQuery = await payload.find({
    collection: 'posts',
    where: {
      and: [{ _status: { equals: 'published' } }, { id: { not_equals: postDoc.id } }],
    },
    sort: '-publishedAt',
    limit: 3,
    depth: 1,
    overrideAccess: true,
  })

  const relatedItems: ListingCardItem[] = []
  for (const rawRelated of relatedQuery.docs) {
    const card = mapPostToCommunityItem(rawRelated as unknown as Record<string, unknown>)
    if (card) {
      relatedItems.push(card)
    }
  }

  const record = postDoc as unknown as Record<string, unknown>
  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  const rawMeta =
    record.meta && typeof record.meta === 'object' ? (record.meta as Record<string, unknown>) : null
  const metaTitle =
    typeof rawMeta?.title === 'string' && rawMeta.title.trim().length > 0
      ? rawMeta.title.trim()
      : null
  const metaDescription =
    typeof rawMeta?.description === 'string' && rawMeta.description.trim().length > 0
      ? rawMeta.description.trim()
      : null
  const metaImage = extractMediaAsset(rawMeta?.image, 'hero')

  const postDetail = mapBlogDetailProps(record)
  const videoJsonLdList = buildVideoObjectJsonLdList(
    extractCmsVideoJsonLdInputs({
      rawVideos: record.videos,
      fallbackDescription: metaDescription ?? postDetail.excerpt,
      fallbackThumbnailUrl: postDetail.cover?.url ?? null,
      uploadDate:
        (typeof record.publishedAt === 'string' && record.publishedAt) ||
        (typeof record.updatedAt === 'string' && record.updatedAt) ||
        null,
      preferredPosterSize: 'hero',
    }),
  )

  return {
    siteName: siteSeo.siteName,
    siteSeo,
    post: postDetail,
    seo: buildBlogPostSeoMetadata({ post: record }),
    seoMeta: {
      metaTitle,
      metaDescription,
      metaImage,
    },
    videoJsonLdList,
    relatedItems,
  }
}

const getCachedBlogDetail = unstable_cache(
  async (slug: string): Promise<BlogDetailPageData | null> => {
    return fetchBlogDetailFromDb({ slug, draft: false })
  },
  ['blog-detail-data-v3'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.posts, CACHE_TAGS.people, CACHE_TAGS.taxonomy, CACHE_TAGS.layout],
  },
)

export async function loadBlogListData(
  searchParams: Record<string, string | string[] | undefined>,
): Promise<BlogListData> {
  if (!process.env.DATABASE_URI?.trim()) {
    return EMPTY_BLOG_LIST
  }

  const cacheKey = serializeBlogListCacheKey(searchParams)
  try {
    return await getCachedBlogList(cacheKey)
  } catch {
    return EMPTY_BLOG_LIST
  }
}

export async function loadBlogDetailData(
  slug: string,
  options?: { draft?: boolean; user?: User | null },
): Promise<BlogDetailPageData | null> {
  const normalizedSlug = slug.trim()
  if (!process.env.DATABASE_URI?.trim() || !normalizedSlug) {
    return null
  }

  try {
    if (options?.draft && isStaffUser(options.user)) {
      return await fetchBlogDetailFromDb({
        slug: normalizedSlug,
        draft: true,
        user: options.user,
      })
    }
    return await getCachedBlogDetail(normalizedSlug)
  } catch {
    return null
  }
}
