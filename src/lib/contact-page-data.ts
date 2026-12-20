import { unstable_cache } from 'next/cache'
import { getPayload } from 'payload'

import type { ContactCompanyInfoProps } from '@/components/contact/ContactPageClient'
import { resolveInitialContactTab } from '@/domain/contact/constants'
import { isSafeNavigationUrl } from '@/domain/navigation/resolve'

export { resolveInitialContactTab }
import { CACHE_TAGS, HOME_REVALIDATE_SECONDS } from '@/lib/cache'
import {
  buildFooterCompanyProps,
  buildFooterMapProps,
  formatDisplayPhone,
} from '@/lib/footer-business'
import { buildTelHref } from '@/lib/layout-props'
import {
  mapSiteSeoSettings,
  type SiteSeoSettings,
  type SiteSettingsSeoSource,
} from '@/lib/site-seo'
import config from '@/payload.config'

export interface ContactPageData {
  siteSeo: SiteSeoSettings
  companyInfo: ContactCompanyInfoProps
}

async function fetchContactPageDataFromDb(): Promise<ContactPageData> {
  const payload = await getPayload({ config })
  const settings = await payload.findGlobal({
    slug: 'site-settings',
    depth: 1,
    overrideAccess: true,
  })

  const siteSeo = mapSiteSeoSettings(settings as unknown as SiteSettingsSeoSource)
  const company = buildFooterCompanyProps(settings.company)
  const map = buildFooterMapProps(settings.map)
  const contact = settings.contact ?? {}
  const hotline = formatDisplayPhone(contact.hotline)
  const hotlineHref = buildTelHref(contact.hotline)
  const email =
    typeof contact.email === 'string' && contact.email.trim() ? contact.email.trim() : null
  const address =
    typeof contact.address === 'string' && contact.address.trim() ? contact.address.trim() : null
  const rawZalo = typeof contact.zaloUrl === 'string' ? contact.zaloUrl.trim() : ''
  const zaloUrl = rawZalo && isSafeNavigationUrl(rawZalo) ? rawZalo : null

  return {
    siteSeo,
    companyInfo: {
      siteName: siteSeo.siteName,
      companyName: company.companyName,
      address,
      hotline,
      hotlineHref,
      email,
      zaloUrl,
      map,
    },
  }
}

const getCachedContactPageData = unstable_cache(
  fetchContactPageDataFromDb,
  ['contact-page-data-v1'],
  {
    revalidate: HOME_REVALIDATE_SECONDS,
    tags: [CACHE_TAGS.layout],
  },
)

export async function loadContactPageData(): Promise<ContactPageData> {
  if (!process.env.DATABASE_URI?.trim()) {
    const fallbackSeo = mapSiteSeoSettings(null)
    return {
      siteSeo: fallbackSeo,
      companyInfo: {
        siteName: fallbackSeo.siteName,
        companyName: null,
        address: null,
        hotline: null,
        hotlineHref: null,
        email: null,
        zaloUrl: null,
        map: null,
      },
    }
  }

  try {
    if (process.env.NODE_ENV === 'test') {
      return await fetchContactPageDataFromDb()
    }
    return await getCachedContactPageData()
  } catch {
    const fallbackSeo = mapSiteSeoSettings(null)
    return {
      siteSeo: fallbackSeo,
      companyInfo: {
        siteName: fallbackSeo.siteName,
        companyName: null,
        address: null,
        hotline: null,
        hotlineHref: null,
        email: null,
        zaloUrl: null,
        map: null,
      },
    }
  }
}
