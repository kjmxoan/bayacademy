import fs from 'node:fs'
import path from 'node:path'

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
  MAX_BRAND_LOGO_FILE_SIZE_BYTES,
  MIN_FAVICON_PX,
  resolveBrandLogoForSurface,
  resolveFaviconMetadata,
  validateBrandAsset,
} from '@/lib/branding'
import { buildSiteLayoutProps } from '@/lib/layout-props'
import { mapSiteSeoSettings } from '@/lib/site-seo'
import {
  applySvgSecurityHeaders,
  isSafeSvgContent,
  sanitizeSvgContent,
  SVG_RESPONSE_SECURITY_HEADERS,
} from '@/lib/svg-sanitizer'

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

    it('rejects malicious SVG payloads (entities, use, style @import, xlink:href, set/animate, ONLOAD, UTF-16 BOM, DOCTYPE/ENTITY, xml-stylesheet, external url)', () => {
      const utf16LeBomSvg = Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
          'utf16le',
        ),
      ])
      const utf16BeBomSvg = Buffer.concat([
        Buffer.from([0xfe, 0xff]),
        Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>',
          'utf16le',
        ).swap16(),
      ])
      const invalidUtf8Svg = Buffer.from([0x3c, 0x73, 0x76, 0x67, 0x80, 0xff, 0x2f, 0x3e])

      const maliciousCases: Array<{ label: string; payload: Buffer | string }> = [
        {
          label: 'javascript scheme via HTML entity on <a>',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><a href="&#x6a;avascript:alert(1)"><rect width="10" height="10"/></a></svg>',
        },
        {
          label: 'javascript scheme via decimal HTML entities inside fill',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="&#106;&#97;&#118;&#97;&#115;&#99;&#114;&#105;&#112;&#116;:alert(1)"/></svg>',
        },
        {
          label: '<use> with external href',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><use href="https://evil.example/sprite.svg#x"/></svg>',
        },
        {
          label: '<style> with @import',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><style>@import url("https://evil.example/x.css");</style><rect width="10" height="10"/></svg>',
        },
        {
          label: 'xlink:href on allowed element',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><linearGradient id="g1" xlink:href="https://evil.example/g.svg#a"/></svg>',
        },
        {
          label: '<set> changing attributeName to href',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"><set attributeName="href" to="javascript:alert(1)"/></rect></svg>',
        },
        {
          label: '<animate> changing attributeName to href',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"><animate attributeName="href" values="javascript:alert(1)"/></rect></svg>',
        },
        {
          label: 'uppercase ONLOAD event handler',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg" ONLOAD="alert(1)"><rect width="10" height="10"/></svg>',
        },
        {
          label: 'inline style attribute',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" style="fill:url(https://evil.example/a)"/></svg>',
        },
        {
          label: 'external url(...) inside presentation attribute',
          payload:
            '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10" fill="url(https://evil.example/grad.svg#g)"/></svg>',
        },
        {
          label: 'UTF-16 LE BOM',
          payload: utf16LeBomSvg,
        },
        {
          label: 'UTF-16 BE BOM',
          payload: utf16BeBomSvg,
        },
        {
          label: 'invalid UTF-8 byte sequence',
          payload: invalidUtf8Svg,
        },
        {
          label: 'DOCTYPE with ENTITY (XXE)',
          payload:
            '<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg"><text>&xxe;</text></svg>',
        },
        {
          label: 'external DOCTYPE declaration',
          payload:
            '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg xmlns="http://www.w3.org/2000/svg"/>',
        },
        {
          label: 'xml-stylesheet processing instruction',
          payload:
            '<?xml-stylesheet type="text/xsl" href="https://evil.example/xss.xsl"?><svg xmlns="http://www.w3.org/2000/svg"/>',
        },
        {
          label: '<script> element',
          payload: '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        },
        {
          label: '<foreignObject> element',
          payload: '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
        },
        {
          label: '<image> element',
          payload: '<svg xmlns="http://www.w3.org/2000/svg"><image width="10" height="10"/></svg>',
        },
        {
          label: 'non-XML text',
          payload: 'not an svg',
        },
      ]

      for (const { label, payload } of maliciousCases) {
        const result = sanitizeSvgContent(payload)
        expect(result.ok, `Expected malicious SVG to be rejected: ${label}`).toBe(false)
        expect(isSafeSvgContent(payload), `Expected isSafeSvgContent=false for: ${label}`).toBe(
          false,
        )
      }
    })

    it('accepts valid vector logo SVG (path, gradient, text) and strips unknown attributes & comments on re-serialization', () => {
      const validLogoSvg = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!-- Exported from Figma -->',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 60" width="240" height="60" data-figma-id="root-1" class="brand-svg">',
        '  <title>BAY Academy</title>',
        '  <defs>',
        '    <linearGradient id="bay-grad" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox" data-extra="drop">',
        '      <stop offset="0%" stop-color="#FF5520"/>',
        '      <stop offset="100%" stop-color="#D94214" stop-opacity="0.95"/>',
        '    </linearGradient>',
        '  </defs>',
        '  <g fill-rule="evenodd" unknown-attr="strip-me">',
        '    <path d="M4 30 L30 6 L56 30 Z" fill="url(#bay-grad)" stroke="#0F172A" stroke-width="2" data-layer="wing"/>',
        '    <text x="68" y="38" font-size="24" font-weight="700" fill="#0F172A">BAY <tspan fill="#FF5520">Academy</tspan></text>',
        '  </g>',
        '</svg>',
      ].join('\n')

      const result = sanitizeSvgContent(validLogoSvg)
      expect(result.ok).toBe(true)
      if (!result.ok) {
        return
      }

      // Preserves valid allowlisted vector markup and internal #id gradient reference
      expect(result.svg).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(result.svg).toContain('viewBox="0 0 240 60"')
      expect(result.svg).toContain('<linearGradient id="bay-grad"')
      expect(result.svg).toContain('fill="url(#bay-grad)"')
      expect(result.svg).toContain('stroke-width="2"')
      expect(result.svg).toContain('<tspan fill="#FF5520">Academy</tspan>')

      // Strips unknown attributes, comments, and XML prologue during re-serialization
      expect(result.svg).not.toContain('data-figma-id')
      expect(result.svg).not.toContain('brand-svg')
      expect(result.svg).not.toContain('data-extra')
      expect(result.svg).not.toContain('unknown-attr')
      expect(result.svg).not.toContain('data-layer')
      expect(result.svg).not.toContain('Exported from Figma')
      expect(result.svg).not.toContain('<?xml')
    })

    it('applies strict sandbox CSP and nosniff headers to SVG responses and configures Caddyfile *.svg matcher', () => {
      const svgHeaders = new Headers({
        'Content-Type': 'image/svg+xml',
        'Content-Security-Policy': "script-src 'none'",
      })
      applySvgSecurityHeaders(svgHeaders)
      expect(svgHeaders.get('content-type')).toBe(SVG_RESPONSE_SECURITY_HEADERS['Content-Type'])
      expect(svgHeaders.get('x-content-type-options')).toBe('nosniff')
      expect(svgHeaders.get('content-security-policy')).toBe(
        "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      )
      expect(svgHeaders.get('content-disposition')).toBe('inline')

      // Non-SVG images are untouched
      const pngHeaders = new Headers({ 'Content-Type': 'image/png' })
      applySvgSecurityHeaders(pngHeaders)
      expect(pngHeaders.get('content-security-policy')).toBeNull()
      expect(pngHeaders.get('content-disposition')).toBeNull()

      // Caddyfile enforces Layer 2 defense-in-depth headers on *.svg paths
      const caddyfile = fs.readFileSync(
        path.resolve(import.meta.dirname, '../../Caddyfile'),
        'utf8',
      )
      expect(caddyfile).toContain('path *.svg')
      expect(caddyfile).toContain('Content-Type image/svg+xml')
      expect(caddyfile).toContain('X-Content-Type-Options nosniff')
      expect(caddyfile).toContain(
        "Content-Security-Policy \"default-src 'none'; style-src 'unsafe-inline'; sandbox\"",
      )
      expect(caddyfile).toContain('Content-Disposition inline')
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
      // UI-01: Both header and footer now use a pure black surface, so both prefer logoOnDark.
      expect(layout.header.logo?.url).toBe('/api/media/file/logo-dark-original.svg')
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
