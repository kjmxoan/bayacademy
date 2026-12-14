import { describe, expect, it } from 'vitest'

import {
  AVATAR_WCAG_AA_PALETTE,
  BRAND_FAVICON_ALLOWED_MIME_TYPES,
  BRAND_LOGO_ALLOWED_MIME_TYPES,
  computeFixedLogoDimensions,
  DEFAULT_FAVICON_MIME_TYPE,
  DEFAULT_FAVICON_URL,
  getAvatarColorForUser,
  getUserInitials,
  isSafeSvgContent,
  MAX_BRAND_LOGO_FILE_SIZE_BYTES,
  MIN_FAVICON_PX,
  resolveBrandLogoForSurface,
  resolveFaviconMetadata,
  validateBrandAsset,
} from '@/lib/branding'
import { buildSiteLayoutProps } from '@/lib/layout-props'
import { mapSiteSeoSettings } from '@/lib/site-seo'

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '')
  const channels = [0, 2, 4].map((offset) => {
    const val = Number.parseInt(clean.slice(offset, offset + 2), 16) / 255
    return val <= 0.03928 ? val / 12.92 : ((val + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA)
  const l2 = relativeLuminance(hexB)
  const lighter = Math.max(l1, l2)
  const darker = Math.min(l1, l2)
  return (lighter + 0.05) / (darker + 0.05)
}

describe('UX-03 — Configurable Branding & Gravatar-free User Avatar', () => {
  describe('getUserInitials (Vietnamese diacritics, single word, empty)', () => {
    it('extracts first + last initials preserving Vietnamese diacritics', () => {
      expect(getUserInitials('Nguyễn Văn An')).toBe('NA')
      expect(getUserInitials('Đặng Hoàng Ấn')).toBe('ĐẤ')
      expect(getUserInitials('  Lê   Minh   Đức  ')).toBe('LĐ')
      expect(getUserInitials('Ánh Tuyết')).toBe('ÁT')
    })

    it('handles single-word names cleanly', () => {
      expect(getUserInitials('An')).toBe('AN')
      expect(getUserInitials('Đức')).toBe('ĐỨ')
      expect(getUserInitials('Á')).toBe('Á')
    })

    it('falls back to email local part or "?" when name is empty', () => {
      expect(getUserInitials('', 'admin@bayacademy.com.vn')).toBe('AD')
      expect(getUserInitials('   ', 'b@bayacademy.com.vn')).toBe('B')
      expect(getUserInitials('')).toBe('?')
      expect(getUserInitials('   ')).toBe('?')
      expect(getUserInitials(null, null)).toBe('?')
      expect(getUserInitials(undefined)).toBe('?')
    })
  })

  describe('AVATAR_WCAG_AA_PALETTE & deterministic user color', () => {
    it('ensures every palette color achieves WCAG AA contrast (>= 4.5:1) with foreground text', () => {
      expect(AVATAR_WCAG_AA_PALETTE.length).toBeGreaterThanOrEqual(6)
      for (const swatch of AVATAR_WCAG_AA_PALETTE) {
        expect(contrastRatio(swatch.bg, swatch.fg)).toBeGreaterThanOrEqual(4.5)
      }
    })

    it('picks a deterministic color from the palette by user id', () => {
      const a1 = getAvatarColorForUser(42)
      const a2 = getAvatarColorForUser(42)
      const str = getAvatarColorForUser('42')
      expect(a1).toEqual(a2)
      expect(a1).toEqual(str)
      expect(AVATAR_WCAG_AA_PALETTE).toContainEqual(a1)
      expect(AVATAR_WCAG_AA_PALETTE).toContainEqual(getAvatarColorForUser(null))
    })
  })

  describe('validateBrandAsset & isSafeSvgContent', () => {
    it('validates logo & logoOnDark MIME types (PNG/SVG/WebP), <= 1 MB size, and alt text', () => {
      expect(BRAND_LOGO_ALLOWED_MIME_TYPES).toEqual(['image/png', 'image/svg+xml', 'image/webp'])
      expect(MAX_BRAND_LOGO_FILE_SIZE_BYTES).toBe(1024 * 1024)

      expect(
        validateBrandAsset('logo', {
          mimeType: 'image/png',
          filesize: 120_000,
          width: 320,
          height: 80,
          alt: 'Logo BAY Academy',
        }).valid,
      ).toBe(true)

      expect(
        validateBrandAsset('logoOnDark', {
          mimeType: 'image/svg+xml',
          filesize: 12_000,
          width: 240,
          height: 60,
          alt: 'Logo BAY Academy nền tối',
        }).valid,
      ).toBe(true)

      expect(
        validateBrandAsset('logo', {
          mimeType: 'image/webp',
          filesize: 80_000,
          width: 300,
          height: 80,
          alt: 'Logo WebP',
        }).valid,
      ).toBe(true)

      // Rejects JPEG
      const jpegRes = validateBrandAsset('logo', {
        mimeType: 'image/jpeg',
        filesize: 50_000,
        width: 300,
        height: 80,
        alt: 'Logo JPG',
      })
      expect(jpegRes.valid).toBe(false)

      // Rejects > 1 MB
      const bigRes = validateBrandAsset('logo', {
        mimeType: 'image/png',
        filesize: MAX_BRAND_LOGO_FILE_SIZE_BYTES + 1,
        width: 300,
        height: 80,
        alt: 'Logo nặng',
      })
      expect(bigRes.valid).toBe(false)

      // Rejects blank alt
      const noAltRes = validateBrandAsset('logo', {
        mimeType: 'image/png',
        filesize: 20_000,
        width: 300,
        height: 80,
        alt: '   ',
      })
      expect(noAltRes.valid).toBe(false)
    })

    it('validates favicon must be PNG or SVG, square, >= 512x512 for PNG, <= 1 MB, and have alt', () => {
      expect(BRAND_FAVICON_ALLOWED_MIME_TYPES).toEqual(['image/png', 'image/svg+xml'])
      expect(MIN_FAVICON_PX).toBe(512)

      // Valid square 512x512 PNG
      expect(
        validateBrandAsset('favicon', {
          mimeType: 'image/png',
          filesize: 90_000,
          width: 512,
          height: 512,
          alt: 'Favicon BAY Academy',
        }).valid,
      ).toBe(true)

      // Valid square SVG
      expect(
        validateBrandAsset('favicon', {
          mimeType: 'image/svg+xml',
          filesize: 4_000,
          width: 32,
          height: 32,
          alt: 'Favicon SVG',
        }).valid,
      ).toBe(true)

      // Rejects rectangular PNG
      const nonSquare = validateBrandAsset('favicon', {
        mimeType: 'image/png',
        filesize: 50_000,
        width: 600,
        height: 512,
        alt: 'Favicon chữ nhật',
      })
      expect(nonSquare.valid).toBe(false)

      // Rejects rectangular SVG
      const nonSquareSvg = validateBrandAsset('favicon', {
        mimeType: 'image/svg+xml',
        filesize: 3_000,
        width: 120,
        height: 40,
        alt: 'SVG chữ nhật',
      })
      expect(nonSquareSvg.valid).toBe(false)

      // Rejects small PNG (< 512x512)
      const smallPng = validateBrandAsset('favicon', {
        mimeType: 'image/png',
        filesize: 15_000,
        width: 256,
        height: 256,
        alt: 'Favicon nhỏ',
      })
      expect(smallPng.valid).toBe(false)

      // Rejects WebP favicon (must be PNG or SVG)
      const webpFavicon = validateBrandAsset('favicon', {
        mimeType: 'image/webp',
        filesize: 20_000,
        width: 512,
        height: 512,
        alt: 'Favicon WebP',
      })
      expect(webpFavicon.valid).toBe(false)
    })

    it('accepts clean SVG markup and rejects XSS/script/event-handler SVG payloads', () => {
      expect(
        isSafeSvgContent(
          '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#ff5520"/></svg>',
        ),
      ).toBe(true)
      expect(
        isSafeSvgContent('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      ).toBe(false)
      expect(
        isSafeSvgContent('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
      ).toBe(false)
      expect(
        isSafeSvgContent(
          '<svg xmlns="http://www.w3.org/2000/svg"><a href="javascript:alert(1)">x</a></svg>',
        ),
      ).toBe(false)
      expect(
        isSafeSvgContent('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>'),
      ).toBe(false)
      expect(isSafeSvgContent('not an svg')).toBe(false)
    })
  })

  describe('Logo selection, fixed dimensions, favicon fallback, and layout/SEO mapping', () => {
    const lightLogo = {
      url: '/api/media/file/logo-light.png',
      alt: 'Logo sáng',
      width: 320,
      height: 80,
      mimeType: 'image/png',
    }
    const darkLogo = {
      url: '/api/media/file/logo-dark.png',
      alt: 'Logo tối',
      width: 320,
      height: 80,
      mimeType: 'image/png',
    }
    const customFavicon = {
      url: '/api/media/file/favicon-512.png',
      alt: 'Favicon',
      width: 512,
      height: 512,
      mimeType: 'image/png',
    }

    it('selects logoOnDark on dark surfaces with fallback to logo, and returns null when unconfigured', () => {
      expect(resolveBrandLogoForSurface({ logo: lightLogo, logoOnDark: darkLogo }, 'light')).toBe(
        lightLogo,
      )
      expect(resolveBrandLogoForSurface({ logo: lightLogo, logoOnDark: darkLogo }, 'dark')).toBe(
        darkLogo,
      )
      expect(resolveBrandLogoForSurface({ logo: lightLogo, logoOnDark: null }, 'dark')).toBe(
        lightLogo,
      )
      expect(resolveBrandLogoForSurface({ logo: null, logoOnDark: darkLogo }, 'light')).toBeNull()
      expect(resolveBrandLogoForSurface({ logo: null, logoOnDark: null }, 'dark')).toBeNull()
    })

    it('computes fixed display dimensions preserving aspect ratio without layout shift', () => {
      expect(computeFixedLogoDimensions({ width: 320, height: 80 }, 36, 220)).toEqual({
        width: 144,
        height: 36,
      })
      // Extremely wide logo gets clamped to maxWidth and proportional height
      expect(computeFixedLogoDimensions({ width: 1000, height: 100 }, 36, 180)).toEqual({
        width: 180,
        height: 18,
      })
      // Square icon logo
      expect(computeFixedLogoDimensions({ width: 512, height: 512 }, 36, 220)).toEqual({
        width: 36,
        height: 36,
      })
    })

    it('resolves custom favicon metadata or falls back to /icon.svg', () => {
      expect(resolveFaviconMetadata(customFavicon)).toEqual({
        url: '/api/media/file/favicon-512.png',
        type: 'image/png',
      })
      expect(resolveFaviconMetadata(null)).toEqual({
        url: DEFAULT_FAVICON_URL,
        type: DEFAULT_FAVICON_MIME_TYPE,
      })
    })

    it('maps original uncropped brand assets into layout props and site SEO settings', () => {
      const seo = mapSiteSeoSettings({
        siteName: 'BAY Academy',
        seo: {
          logo: {
            url: '/api/media/file/logo-original.png',
            alt: 'Logo gốc',
            width: 360,
            height: 90,
            mimeType: 'image/png',
            sizes: {
              card: {
                url: '/api/media/file/logo-original-800x600.webp',
                width: 800,
                height: 600,
              },
            },
          },
          logoOnDark: {
            url: '/api/media/file/logo-dark-original.svg',
            alt: 'Logo nền tối',
            width: 300,
            height: 75,
            mimeType: 'image/svg+xml',
          },
          favicon: {
            url: '/api/media/file/favicon-512.png',
            alt: 'Favicon vuông',
            width: 512,
            height: 512,
            mimeType: 'image/png',
          },
        },
      })

      expect(seo.logo?.url).toBe('/api/media/file/logo-original.png')
      expect(seo.logo?.width).toBe(360)
      expect(seo.logoOnDark?.url).toBe('/api/media/file/logo-dark-original.svg')
      expect(seo.favicon?.url).toBe('/api/media/file/favicon-512.png')

      const layout = buildSiteLayoutProps({
        navigation: { header: [], footer: [] },
        settings: {
          siteName: 'BAY Academy',
          logo: seo.logo,
          logoOnDark: seo.logoOnDark,
        },
      })
      expect(layout.header.logo?.url).toBe('/api/media/file/logo-original.png')
      expect(layout.footer.logo?.url).toBe('/api/media/file/logo-dark-original.svg')
    })

    it('configures custom Admin Logo, Icon, Gravatar-free Avatar, and titleSuffix in payload.config.ts', async () => {
      const { default: configPromise } = await import('@/payload.config')
      const config = await configPromise

      expect(config.admin.meta?.titleSuffix).toBe(' – BAY Academy')
      expect(config.admin.avatar).toBeTypeOf('object')
      expect(config.admin.avatar).not.toBe('gravatar')
      expect(config.admin.components?.graphics?.Logo).toBeTruthy()
      expect(config.admin.components?.graphics?.Icon).toBeTruthy()
    })
  })
})
