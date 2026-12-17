import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import type { ListingCardItem } from '@/components/listing'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import type { ContentSeoMetaFields } from '@/lib/course-data'
import { buildVideoObjectJsonLdList, extractCmsVideoJsonLdInputs } from '@/lib/jsonld'
import { extractMediaAsset } from '@/lib/media-asset'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import {
  mapRelatedStoryToListingCard,
  mapStudentStoryDetailProps,
  type StudentStoryDetailProps,
} from '@/lib/student-stories-props'
import config from '@/payload.config'
import type { User } from '@/payload-types'

export interface StudentStoryDetailPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  story: StudentStoryDetailProps
  seoMeta: ContentSeoMetaFields
  videoJsonLdList: Array<Record<string, unknown>>
  relatedItems: ListingCardItem[]
}

const PUBLIC_STORY_SELECT = {
  title: true,
  slug: true,
  studentName: true,
  avatar: true,
  course: true,
  outcomeHeadline: true,
  summary: true,
  body: true,
  videos: true,
  gallery: true,
  consentConfirmed: true,
  publishedAt: true,
  updatedAt: true,
  createdAt: true,
  meta: true,
  _status: true,
} as const

async function fetchStudentStoryDetailFromDb(params: {
  slug: string
  draft: boolean
  user?: User | null
}): Promise<StudentStoryDetailPageData | null> {
  const payload = await getPayload({ config })

  const [settings, storyQuery] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    params.draft
      ? payload.find({
          collection: 'student-stories',
          where: { slug: { equals: params.slug } },
          select: PUBLIC_STORY_SELECT,
          limit: 1,
          depth: 2,
          draft: true,
          user: params.user ?? undefined,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'student-stories',
          where: {
            and: [
              { slug: { equals: params.slug } },
              { _status: { equals: 'published' } },
              { consentConfirmed: { equals: true } },
            ],
          },
          select: PUBLIC_STORY_SELECT,
          limit: 1,
          depth: 2,
          overrideAccess: true,
        }),
  ])

  const storyDoc = storyQuery.docs[0]
  if (!storyDoc) {
    return null
  }

  const record = storyDoc as unknown as Record<string, unknown>
  const story = mapStudentStoryDetailProps(record, { allowDraft: params.draft })
  if (!story) {
    return null
  }

  const relatedQuery = await payload.find({
    collection: 'student-stories',
    where: {
      and: [
        { _status: { equals: 'published' } },
        { consentConfirmed: { equals: true } },
        { id: { not_equals: storyDoc.id } },
      ],
    },
    select: PUBLIC_STORY_SELECT,
    sort: '-publishedAt',
    limit: 3,
    depth: 1,
    overrideAccess: true,
  })

  const relatedItems: ListingCardItem[] = []
  for (const rawRelated of relatedQuery.docs) {
    const card = mapRelatedStoryToListingCard(rawRelated as unknown as Record<string, unknown>)
    if (card) {
      relatedItems.push(card)
    }
  }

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

  const videoJsonLdList = buildVideoObjectJsonLdList(
    extractCmsVideoJsonLdInputs({
      rawVideos: record.videos,
      fallbackDescription: metaDescription ?? story.summary ?? story.outcomeHeadline,
      fallbackThumbnailUrl: story.heroImage?.url ?? story.avatar?.url ?? null,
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
    story,
    seoMeta: {
      metaTitle,
      metaDescription,
      metaImage,
    },
    videoJsonLdList,
    relatedItems,
  }
}

const getCachedStudentStoryDetail = unstable_cache(
  async (slug: string): Promise<StudentStoryDetailPageData | null> => {
    return fetchStudentStoryDetailFromDb({ slug, draft: false })
  },
  ['student-story-detail-data-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.studentStories, CACHE_TAGS.courses, CACHE_TAGS.people, CACHE_TAGS.layout],
  },
)

export async function loadStudentStoryDetailData(
  slug: string,
  options?: { draft?: boolean; user?: User | null },
): Promise<StudentStoryDetailPageData | null> {
  const normalizedSlug = slug.trim()
  if (!process.env.DATABASE_URI?.trim() || !normalizedSlug) {
    return null
  }

  try {
    if (options?.draft && isStaffUser(options.user)) {
      return await fetchStudentStoryDetailFromDb({
        slug: normalizedSlug,
        draft: true,
        user: options.user,
      })
    }
    return await getCachedStudentStoryDetail(normalizedSlug)
  } catch {
    return null
  }
}
