import { unstable_cache } from 'next/cache'
import { getPayload, type Payload } from 'payload'
import { cache } from 'react'

import { isSafeNavigationUrl } from '@/domain/navigation'
import { extractOriginalBrandAsset } from '@/lib/branding'
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import { extractMediaAsset } from '@/lib/media-asset'
import {
  buildDefaultSeoDescription,
  DEFAULT_SITE_DESCRIPTION,
  DEFAULT_SITE_NAME,
  resolveSiteName,
  type SiteSeoSettings,
} from '@/lib/seo'
import config from '@/payload.config'

export type { SiteSeoContactInfo, SiteSeoImage, SiteSeoSettings } from '@/lib/seo'

export interface SiteSettingsSeoSource {
  siteName?: string | null
  seo?: {
    logo?: unknown
    logoOnDark?: unknown
    favicon?: unknown
    defaultDescription?: string | null
    defaultOgImage?: unknown
  } | null
  contact?: {
    hotline?: string | null
    email?: string | null
    address?: string | null
    zaloUrl?: string | null
    fanpageUrl?: string | null
    youtubeUrl?: string | null
    tiktokUrl?: string | null
  } | null
}

const FALLBACK_SITE_SEO_SETTINGS: SiteSeoSettings = {
  siteName: DEFAULT_SITE_NAME,
  defaultDescription: DEFAULT_SITE_DESCRIPTION,
  defaultOgImage: null,
  logo: null,
  logoOnDark: null,
  favicon: null,
  contact: {
    hotline: null,
    email: null,
    address: null,
    sameAs: [],
  },
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function extractSafeHttpUrls(rawUrls: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of rawUrls) {
    const cleaned = cleanString(raw)
    if (!cleaned || !isSafeNavigationUrl(cleaned)) {
      continue
    }
    if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
      continue
    }
    if (!seen.has(cleaned)) {
      seen.add(cleaned)
      out.push(cleaned)
    }
  }
  return out
}

export function mapSiteSeoSettings(raw: SiteSettingsSeoSource | null | undefined): SiteSeoSettings {
  if (!raw) {
    return FALLBACK_SITE_SEO_SETTINGS
  }

  const siteName = resolveSiteName(raw.siteName)
  const defaultDescription =
    buildDefaultSeoDescription(raw.seo?.defaultDescription) || DEFAULT_SITE_DESCRIPTION
  const defaultOgImage = extractMediaAsset(raw.seo?.defaultOgImage, 'hero')
  const logo = extractOriginalBrandAsset(raw.seo?.logo)
  const logoOnDark = extractOriginalBrandAsset(raw.seo?.logoOnDark)
  const favicon = extractOriginalBrandAsset(raw.seo?.favicon)
  const contact = raw.contact ?? {}

  return {
    siteName,
    defaultDescription,
    defaultOgImage,
    logo,
    logoOnDark,
    favicon,
    contact: {
      hotline: cleanString(contact.hotline),
      email: cleanString(contact.email),
      address: cleanString(contact.address),
      sameAs: extractSafeHttpUrls([
        contact.fanpageUrl,
        contact.youtubeUrl,
        contact.tiktokUrl,
        contact.zaloUrl,
      ]),
    },
  }
}

export async function fetchSiteSeoSettingsFromPayload(payload: Payload): Promise<SiteSeoSettings> {
  const settings = await payload.findGlobal({
    slug: 'site-settings',
    depth: 1,
    overrideAccess: true,
  })
  return mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
}

const getCachedSiteSeoSettings = unstable_cache(
  async (): Promise<SiteSeoSettings> => {
    const payload = await getPayload({ config })
    return fetchSiteSeoSettingsFromPayload(payload)
  },
  ['site-seo-settings-v2'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.layout, CACHE_TAGS.home],
  },
)

/**
 * Loads cached `site-settings` SEO & Organization configuration (siteName, logo, defaultDescription,
 * defaultOgImage, contact/social URLs). Deduplicated per request via React `cache()` and invalidated
 * immediately when an admin saves `site-settings` or updates referenced media.
 */
export const loadSiteSeoSettings = cache(async (): Promise<SiteSeoSettings> => {
  if (!process.env.DATABASE_URI?.trim()) {
    return FALLBACK_SITE_SEO_SETTINGS
  }

  try {
    return await getCachedSiteSeoSettings()
  } catch {
    return FALLBACK_SITE_SEO_SETTINGS
  }
})
