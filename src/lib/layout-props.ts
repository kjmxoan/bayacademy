import type { ClassEnrollmentStatus } from '@/domain/class'
import {
  isSafeNavigationUrl,
  type ResolvedFooterColumn,
  type ResolvedNavigation,
  type ResolvedNavigationItem,
} from '@/domain/navigation'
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
  navItems: ResolvedNavigationItem[]
  hotline: string | null
  hotlineHref: string | null
  ctaLabel: string
  ctaHref: string
  ctaExternal: boolean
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

export interface ParsedAnimatedMetric {
  prefix: string
  target: number
  suffix: string
  useGrouping: boolean
  decimals: number
}

export interface TrustStripProps {
  stats: TrustStatItem[]
}

export interface SiteLayoutProps {
  header: SiteHeaderProps
  footer: SiteFooterProps
  floating: FloatingContactsProps
  trustStrip: TrustStripProps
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
  const footerLogo = resolveBrandLogoForSurface(
    { logo: params.settings.logo ?? null, logoOnDark: params.settings.logoOnDark ?? null },
    'dark',
  )

  return {
    header: {
      siteName,
      logo: headerLogo,
      navItems: params.navigation.header,
      hotline,
      hotlineHref,
      ctaLabel: 'Đăng ký tư vấn',
      ctaHref,
      ctaExternal,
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
  }
}

export type ClassStatusBadgeTone = 'success' | 'warning' | 'danger' | 'orange' | 'info'

export interface ClassStatusBadgeSpec {
  label: string
  tone: ClassStatusBadgeTone
}

export function parseAnimatedMetricValue(raw: string): ParsedAnimatedMetric | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  // Matches optional prefix, Vietnamese/ASCII grouped or decimal number, and optional suffix (e.g. "1.200+", "350+", "98%", "Top 1")
  const match = /^([^\d]*?)(\d{1,3}(?:\.\d{3})+|\d+(?:,\d+)?)(.*)$/.exec(trimmed)
  if (!match || !match[2]) {
    return null
  }

  const prefix = match[1] ?? ''
  const numericToken = match[2]
  const suffix = match[3] ?? ''

  const hasDotGrouping = /^\d{1,3}(?:\.\d{3})+$/.test(numericToken)
  const commaParts = numericToken.split(',')
  const hasCommaDecimal = !hasDotGrouping && commaParts.length === 2

  let normalizedNumberStr = numericToken
  let decimals = 0
  if (hasDotGrouping) {
    normalizedNumberStr = numericToken.replace(/\./g, '')
  } else if (hasCommaDecimal) {
    normalizedNumberStr = `${commaParts[0]}.${commaParts[1]}`
    decimals = commaParts[1]?.length ?? 0
  }

  const target = Number(normalizedNumberStr)
  if (!Number.isFinite(target) || target < 0) {
    return null
  }

  return {
    prefix,
    target,
    suffix,
    useGrouping: hasDotGrouping,
    decimals,
  }
}

export function formatAnimatedMetricValue(
  parsed: ParsedAnimatedMetric,
  currentValue: number,
): string {
  const safeValue = Number.isFinite(currentValue) ? Math.max(0, currentValue) : 0
  const formattedNumber =
    parsed.decimals > 0
      ? safeValue.toLocaleString('vi-VN', {
          minimumFractionDigits: parsed.decimals,
          maximumFractionDigits: parsed.decimals,
          useGrouping: parsed.useGrouping,
        })
      : Math.round(safeValue).toLocaleString('vi-VN', {
          useGrouping: parsed.useGrouping,
        })
  return `${parsed.prefix}${formattedNumber}${parsed.suffix}`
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
