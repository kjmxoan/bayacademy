import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  buildServiceSeoMetadata,
  buildStaticPageSeoMetadata,
  type ContentSeoMetadataResult,
  mapServiceDetailProps,
  mapStaticPageDetailProps,
  type ServiceDetailProps,
  type StaticPageDetailProps,
} from '@/lib/content-pages-props'
import { buildCourseContactConfig } from '@/lib/course-props'
import type { ContentSeoMetaFields } from '@/lib/course-data'
import { extractMediaAsset } from '@/lib/media-asset'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import config from '@/payload.config'
import type { User } from '@/payload-types'

export interface StaticPageContactInfo {
  hotline: string | null
  hotlineHref: string | null
  email: string | null
  address: string | null
  zaloUrl: string | null
}

export interface StaticPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  contact: StaticPageContactInfo
  page: StaticPageDetailProps
  seo: ContentSeoMetadataResult
  seoMeta: ContentSeoMetaFields
}

export interface ServiceDetailPageData {
  siteName: string
  siteSeo: SiteSeoSettings
  service: ServiceDetailProps
  seo: ContentSeoMetadataResult
  seoMeta: ContentSeoMetaFields
}

function extractSeoMetaFields(record: Record<string, unknown>): ContentSeoMetaFields {
  const rawMeta =
    record.meta && typeof record.meta === 'object' ? (record.meta as Record<string, unknown>) : null
  return {
    metaTitle:
      typeof rawMeta?.title === 'string' && rawMeta.title.trim().length > 0
        ? rawMeta.title.trim()
        : null,
    metaDescription:
      typeof rawMeta?.description === 'string' && rawMeta.description.trim().length > 0
        ? rawMeta.description.trim()
        : null,
    metaImage: extractMediaAsset(rawMeta?.image, 'hero'),
  }
}

async function fetchStaticPageFromDb(params: {
  slug: string
  draft: boolean
  user?: User | null
}): Promise<StaticPageData | null> {
  const payload = await getPayload({ config })

  const [settings, pageQuery] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    params.draft
      ? payload.find({
          collection: 'pages',
          where: { slug: { equals: params.slug } },
          limit: 1,
          depth: 2,
          draft: true,
          user: params.user ?? undefined,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'pages',
          where: {
            and: [{ slug: { equals: params.slug } }, { _status: { equals: 'published' } }],
          },
          limit: 1,
          depth: 2,
          overrideAccess: true,
        }),
  ])

  const pageDoc = pageQuery.docs[0]
  if (!pageDoc) {
    return null
  }

  const record = pageDoc as unknown as Record<string, unknown>
  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  const courseContact = buildCourseContactConfig(settings.contact)
  const email =
    typeof settings.contact?.email === 'string' && settings.contact.email.trim().length > 0
      ? settings.contact.email.trim()
      : null
  const address =
    typeof settings.contact?.address === 'string' && settings.contact.address.trim().length > 0
      ? settings.contact.address.trim()
      : null

  return {
    siteName: siteSeo.siteName,
    siteSeo,
    contact: {
      hotline: courseContact.hotline,
      hotlineHref: courseContact.hotlineHref,
      email,
      address,
      zaloUrl: courseContact.zaloUrl,
    },
    page: mapStaticPageDetailProps(record),
    seo: buildStaticPageSeoMetadata({ page: record }),
    seoMeta: extractSeoMetaFields(record),
  }
}

const getCachedStaticPage = unstable_cache(
  async (slug: string): Promise<StaticPageData | null> => {
    return fetchStaticPageFromDb({ slug, draft: false })
  },
  ['static-page-detail-data'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.pages, CACHE_TAGS.layout],
  },
)

export async function loadStaticPageData(
  slug: string,
  options?: { draft?: boolean; user?: User | null },
): Promise<StaticPageData | null> {
  const normalizedSlug = slug.trim()
  if (!process.env.DATABASE_URI?.trim() || !normalizedSlug) {
    return null
  }

  try {
    if (options?.draft && isStaffUser(options.user)) {
      return await fetchStaticPageFromDb({
        slug: normalizedSlug,
        draft: true,
        user: options.user,
      })
    }
    return await getCachedStaticPage(normalizedSlug)
  } catch {
    return null
  }
}

async function fetchServiceDetailFromDb(params: {
  slug: string
  draft: boolean
  user?: User | null
}): Promise<ServiceDetailPageData | null> {
  const payload = await getPayload({ config })

  const [settings, serviceQuery] = await Promise.all([
    payload.findGlobal({
      slug: 'site-settings',
      depth: 1,
      overrideAccess: true,
    }),
    params.draft
      ? payload.find({
          collection: 'services',
          where: { slug: { equals: params.slug } },
          limit: 1,
          depth: 2,
          draft: true,
          user: params.user ?? undefined,
          overrideAccess: false,
        })
      : payload.find({
          collection: 'services',
          where: {
            and: [{ slug: { equals: params.slug } }, { _status: { equals: 'published' } }],
          },
          limit: 1,
          depth: 2,
          overrideAccess: true,
        }),
  ])

  const serviceDoc = serviceQuery.docs[0]
  if (!serviceDoc) {
    return null
  }

  const record = serviceDoc as unknown as Record<string, unknown>
  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  return {
    siteName: siteSeo.siteName,
    siteSeo,
    service: mapServiceDetailProps({
      service: record,
      contact: buildCourseContactConfig(settings.contact),
    }),
    seo: buildServiceSeoMetadata({ service: record }),
    seoMeta: extractSeoMetaFields(record),
  }
}

const getCachedServiceDetail = unstable_cache(
  async (slug: string): Promise<ServiceDetailPageData | null> => {
    return fetchServiceDetailFromDb({ slug, draft: false })
  },
  ['service-detail-data'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.services, CACHE_TAGS.taxonomy, CACHE_TAGS.layout],
  },
)

export async function loadServiceDetailData(
  slug: string,
  options?: { draft?: boolean; user?: User | null },
): Promise<ServiceDetailPageData | null> {
  const normalizedSlug = slug.trim()
  if (!process.env.DATABASE_URI?.trim() || !normalizedSlug) {
    return null
  }

  try {
    if (options?.draft && isStaffUser(options.user)) {
      return await fetchServiceDetailFromDb({
        slug: normalizedSlug,
        draft: true,
        user: options.user,
      })
    }
    return await getCachedServiceDetail(normalizedSlug)
  } catch {
    return null
  }
}
