import type { ClassEnrollmentStatus } from '@/domain/class'
import {
  isSafeNavigationUrl,
  type ResolvedFooterColumn,
  type ResolvedNavigation,
  type ResolvedNavigationItem,
} from '@/domain/navigation/resolve'
import {
  formatAnimatedMetricValue,
  type ParsedAnimatedMetric,
  parseAnimatedMetricValue,
} from '@/lib/animated-metric'
import { type BayWorldConfig, type BayWorldZone, DEFAULT_BAY_WORLD_CONFIG } from '@/lib/bay-world'
import { type BrandAssetInfo, resolveBrandLogoForSurface } from '@/lib/branding'
import {
  buildFooterCompanyProps,
  buildFooterMapProps,
  type FooterCompanyInput,
  type FooterCompanyProps,
  type FooterMapInput,
  type FooterMapProps,
  formatDisplayPhone,
  normalizeMessengerUrl,
  normalizeMoitNoticeUrl,
} from '@/lib/footer-business'
import { resolveSiteName } from '@/lib/seo'

export interface SiteSettingsLayoutInput {
  siteName?: string | null
  logo?: BrandAssetInfo | null
  logoOnDark?: BrandAssetInfo | null
  contact?: {
    hotline?: string | null
    email?: string | null
    address?: string | null
    zaloUrl?: string | null
    fanpageUrl?: string | null
    youtubeUrl?: string | null
    tiktokUrl?: string | null
    messengerUrl?: string | null
    moitNoticeUrl?: string | null
  } | null
  trustStats?: ReadonlyArray<{
    value?: string | null
    label?: string | null
  }> | null
  company?: FooterCompanyInput | null
  map?: FooterMapInput | null
  features?: {
    accounts?: boolean | null
  } | null
}

export type SocialPlatform = 'facebook' | 'youtube' | 'tiktok' | 'zalo'

export interface SocialLinkItem {
  platform: SocialPlatform
  label: string
  ariaLabel: 'Facebook' | 'YouTube' | 'TikTok' | 'Zalo'
  href: string
}

export interface TrustStatItem {
  value: string
  label: string
}

export interface SiteHeaderProps {
  siteName: string
  logo?: BrandAssetInfo | null
  logoOnLight?: BrandAssetInfo | null
  navItems: ResolvedNavigationItem[]
  hotline: string | null
  hotlineHref: string | null
  ctaLabel: string
  ctaHref: string
  ctaExternal: boolean
  accountsEnabled?: boolean
  bayWorld?: BayWorldConfig
  zones?: BayWorldZone[]
}

export interface SiteFooterProps {
  siteName: string
  logo?: BrandAssetInfo | null
  address: string | null
  company: FooterCompanyProps
  map: FooterMapProps | null
  moitNoticeUrl: string | null
  columns: ResolvedFooterColumn[]
  contact: {
    hotline: string | null
    hotlineHref: string | null
    email: string | null
    zaloUrl: string | null
    socialLinks: SocialLinkItem[]
  }
}

export interface FloatingContactsProps {
  messengerUrl: string | null
  zaloUrl: string | null
  visible: boolean
}

export { formatAnimatedMetricValue, type ParsedAnimatedMetric, parseAnimatedMetricValue }

export interface TrustStripProps {
  stats: TrustStatItem[]
}

export interface SiteLayoutProps {
  header: SiteHeaderProps
  footer: SiteFooterProps
  floating: FloatingContactsProps
  trustStrip: TrustStripProps
  bayWorld: BayWorldConfig
  zones: BayWorldZone[]
}

export function buildTelHref(rawPhone: string | null | undefined): string | null {
  if (!rawPhone) {
    return null
  }
  const digits = rawPhone.replace(/[^\d+]/g, '')
  if (digits.length < 8) {
    return null
  }
  return `tel:${digits}`
}

function cleanSafeUrl(raw: string | null | undefined): string | null {
  if (!raw || !isSafeNavigationUrl(raw)) {
    return null
  }
  return raw.trim()
}

/**
 * Pure mapper transforming resolved CMS navigation + site-settings into serializable layout props.
 */
export function buildSiteLayoutProps(params: {
  navigation: ResolvedNavigation
  settings: SiteSettingsLayoutInput
  bayWorld?: BayWorldConfig
  zones?: BayWorldZone[]
}): SiteLayoutProps {
  const siteName = resolveSiteName(params.settings.siteName)
  const contact = params.settings.contact ?? {}

  const hotline = formatDisplayPhone(contact.hotline)
  const hotlineHref = buildTelHref(contact.hotline)
  const email = contact.email?.trim() || null
  const address = contact.address?.trim() || null
  const zaloUrl = cleanSafeUrl(contact.zaloUrl)
  const fanpageUrl = cleanSafeUrl(contact.fanpageUrl)
  const youtubeUrl = cleanSafeUrl(contact.youtubeUrl)
  const tiktokUrl = cleanSafeUrl(contact.tiktokUrl)
  const messengerUrl = normalizeMessengerUrl(contact.messengerUrl)
  const moitNoticeUrl = normalizeMoitNoticeUrl(contact.moitNoticeUrl)

  const socialLinks: SocialLinkItem[] = []
  if (fanpageUrl) {
    socialLinks.push({
      platform: 'facebook',
      label: 'Fanpage',
      ariaLabel: 'Facebook',
      href: fanpageUrl,
    })
  }
  if (youtubeUrl) {
    socialLinks.push({
      platform: 'youtube',
      label: 'YouTube',
      ariaLabel: 'YouTube',
      href: youtubeUrl,
    })
  }
  if (tiktokUrl) {
    socialLinks.push({
      platform: 'tiktok',
      label: 'TikTok',
      ariaLabel: 'TikTok',
      href: tiktokUrl,
    })
  }
  if (zaloUrl) {
    socialLinks.push({
      platform: 'zalo',
      label: 'Zalo',
      ariaLabel: 'Zalo',
      href: zaloUrl,
    })
  }

  let ctaHref = '/courses/'
  let ctaExternal = false
  if (zaloUrl) {
    ctaHref = zaloUrl
    ctaExternal = zaloUrl.startsWith('http://') || zaloUrl.startsWith('https://')
  } else if (hotlineHref) {
    ctaHref = hotlineHref
    ctaExternal = false
  }

  const stats: TrustStatItem[] = []
  for (const item of params.settings.trustStats ?? []) {
    const value = item.value?.trim()
    const label = item.label?.trim()
    if (value && label) {
      stats.push({ value, label })
    }
  }

  const headerLogo = resolveBrandLogoForSurface(
    { logo: params.settings.logo ?? null, logoOnDark: params.settings.logoOnDark ?? null },
    'dark',
  )
  const headerLogoOnLight = resolveBrandLogoForSurface(
    { logo: params.settings.logo ?? null, logoOnDark: params.settings.logoOnDark ?? null },
    'light',
  )
  const footerLogo = resolveBrandLogoForSurface(
    { logo: params.settings.logo ?? null, logoOnDark: params.settings.logoOnDark ?? null },
    'dark',
  )

  const bayWorld: BayWorldConfig = params.bayWorld ?? { ...DEFAULT_BAY_WORLD_CONFIG }
  const zones: BayWorldZone[] = params.zones ?? []

  return {
    header: {
      siteName,
      logo: headerLogo,
      logoOnLight: headerLogoOnLight,
      navItems: params.navigation.header,
      hotline,
      hotlineHref,
      ctaLabel: 'Đăng ký tư vấn',
      ctaHref,
      ctaExternal,
      accountsEnabled: params.settings.features?.accounts === true,
      bayWorld,
      zones,
    },
    footer: {
      siteName,
      logo: footerLogo,
      address,
      company: buildFooterCompanyProps(params.settings.company),
      map: buildFooterMapProps(params.settings.map),
      moitNoticeUrl,
      columns: params.navigation.footer,
      contact: {
        hotline,
        hotlineHref,
        email,
        zaloUrl,
        socialLinks,
      },
    },
    floating: {
      messengerUrl,
      zaloUrl,
      visible: Boolean(messengerUrl || zaloUrl),
    },
    trustStrip: {
      stats,
    },
    bayWorld,
    zones,
  }
}

export type ClassStatusBadgeTone = 'success' | 'warning' | 'danger' | 'orange' | 'info'

export interface ClassStatusBadgeSpec {
  label: string
  tone: ClassStatusBadgeTone
}

/**
 * Pure mapper from class enrollment status (BR-CLS-03/04/05) to semantic badge tone and label.
 */
export function getClassStatusBadgeSpec(params: {
  status: ClassEnrollmentStatus | 'waitlist'
  seatsLeft?: number | null
  postponed?: boolean | null
}): ClassStatusBadgeSpec {
  if (params.postponed) {
    return { label: 'Tạm hoãn', tone: 'orange' }
  }

  switch (params.status) {
    case 'open':
      return {
        label:
          typeof params.seatsLeft === 'number' && params.seatsLeft > 0
            ? `Còn ${params.seatsLeft} chỗ`
            : 'Còn chỗ',
        tone: 'success',
      }
    case 'almost_full':
      return {
        label:
          typeof params.seatsLeft === 'number' && params.seatsLeft > 0
            ? `Còn ${params.seatsLeft} chỗ`
            : 'Sắp đủ chỗ',
        tone: 'warning',
      }
    case 'full':
      return { label: 'Đã đủ chỗ', tone: 'danger' }
    case 'closed':
      return { label: 'Đóng đăng ký', tone: 'danger' }
    case 'waitlist':
      return { label: 'Đăng ký sớm', tone: 'info' }
  }
}
