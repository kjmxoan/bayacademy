export const BRAND_LOGO_ALLOWED_MIME_TYPES = ['image/png', 'image/svg+xml', 'image/webp'] as const

export const BRAND_FAVICON_ALLOWED_MIME_TYPES = ['image/png', 'image/svg+xml'] as const

export const MAX_BRAND_LOGO_FILE_SIZE_BYTES = 1024 * 1024 // 1 MB
export const MIN_FAVICON_PX = 512

export const DEFAULT_FAVICON_URL = '/icon.svg'
export const DEFAULT_FAVICON_MIME_TYPE = 'image/svg+xml'

export type BrandAssetKind = 'logo' | 'logoOnDark' | 'favicon'

export interface BrandAssetInfo {
  url: string
  alt: string
  width: number
  height: number
  mimeType?: string | null
}

export interface BrandAssetValidationInput {
  mimeType?: string | null
  filesize?: number | null
  width?: number | null
  height?: number | null
  alt?: string | null
}

export type BrandAssetValidationResult = { valid: true } | { valid: false; message: string }

/**
 * Validates raw SVG markup for brand uploads (Admin-only).
 * Blocks scripts, inline event handlers, javascript:/vbscript:/data:text/html URIs,
 * and dangerous embedded HTML/object containers.
 */
export function isSafeSvgContent(raw: Buffer | string | null | undefined): boolean {
  if (!raw) {
    return false
  }
  const text = Buffer.isBuffer(raw) ? raw.toString('utf8') : raw
  const trimmed = text.trim()
  if (!trimmed || trimmed.length > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
    return false
  }
  if (!/<svg[\s>]/i.test(trimmed) || !/<\/svg\s*>/i.test(trimmed)) {
    return false
  }

  const forbiddenPatterns = [
    /<\s*script\b/i,
    /<\s*foreignobject\b/i,
    /<\s*iframe\b/i,
    /<\s*object\b/i,
    /<\s*embed\b/i,
    /<\s*applet\b/i,
    /\bon[a-z]+\s*=/i,
    /javascript\s*:/i,
    /vbscript\s*:/i,
    /data\s*:\s*text\/html/i,
  ]

  for (const pattern of forbiddenPatterns) {
    if (pattern.test(trimmed)) {
      return false
    }
  }
  return true
}

/**
 * Server-side validation rules for SiteSettings brand assets (`logo`, `logoOnDark`, `favicon`).
 */
export function validateBrandAsset(
  kind: BrandAssetKind,
  media: BrandAssetValidationInput | null | undefined,
): BrandAssetValidationResult {
  if (!media) {
    return { valid: false, message: 'Không tìm thấy tệp ảnh đã chọn trong Thư viện media.' }
  }

  const alt = typeof media.alt === 'string' ? media.alt.trim() : ''
  if (!alt) {
    return {
      valid: false,
      message: 'Ảnh thương hiệu bắt buộc phải có mô tả ảnh (alt).',
    }
  }

  const mimeType = typeof media.mimeType === 'string' ? media.mimeType.trim().toLowerCase() : ''
  const allowedMimes: readonly string[] =
    kind === 'favicon' ? BRAND_FAVICON_ALLOWED_MIME_TYPES : BRAND_LOGO_ALLOWED_MIME_TYPES

  if (!allowedMimes.includes(mimeType)) {
    return {
      valid: false,
      message:
        kind === 'favicon'
          ? 'Favicon chỉ chấp nhận định dạng PNG (image/png) hoặc SVG (image/svg+xml).'
          : 'Logo chỉ chấp nhận định dạng PNG (image/png), SVG (image/svg+xml) hoặc WebP (image/webp).',
    }
  }

  const filesize = typeof media.filesize === 'number' ? media.filesize : null
  if (filesize !== null && filesize > MAX_BRAND_LOGO_FILE_SIZE_BYTES) {
    return {
      valid: false,
      message:
        kind === 'favicon'
          ? 'Dung lượng tệp Favicon tối đa là 1 MB.'
          : 'Dung lượng tệp Logo tối đa là 1 MB.',
    }
  }

  if (kind === 'favicon') {
    const width =
      typeof media.width === 'number' && Number.isFinite(media.width) ? media.width : null
    const height =
      typeof media.height === 'number' && Number.isFinite(media.height) ? media.height : null

    if (mimeType === 'image/svg+xml') {
      if (width !== null && height !== null && width > 0 && height > 0 && width !== height) {
        return {
          valid: false,
          message: `Favicon SVG phải là hình vuông (hiện tại ${width}×${height} px).`,
        }
      }
    } else {
      if (width === null || height === null || width <= 0 || height <= 0) {
        return {
          valid: false,
          message:
            'Không xác định được kích thước ảnh Favicon (yêu cầu ảnh vuông tối thiểu 512×512 px).',
        }
      }
      if (width !== height) {
        return {
          valid: false,
          message: `Favicon phải là ảnh hình vuông (hiện tại ${width}×${height} px).`,
        }
      }
      if (width < MIN_FAVICON_PX || height < MIN_FAVICON_PX) {
        return {
          valid: false,
          message: `Favicon PNG phải có kích thước tối thiểu ${MIN_FAVICON_PX}×${MIN_FAVICON_PX} px (hiện tại ${width}×${height} px).`,
        }
      }
    }
  }

  return { valid: true }
}

/**
 * Extracts the ORIGINAL uncropped image asset from a populated Payload media object
 * so logos/favicons preserve aspect ratio and transparency (never using 4:3 cropped sizes).
 */
export function extractOriginalBrandAsset(raw: unknown): BrandAssetInfo | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const media = raw as Record<string, unknown>
  const url = typeof media.url === 'string' ? media.url.trim() : ''
  if (!url) {
    return null
  }
  const alt = typeof media.alt === 'string' ? media.alt.trim() : ''
  const width =
    typeof media.width === 'number' && Number.isFinite(media.width) && media.width > 0
      ? Math.trunc(media.width)
      : 160
  const height =
    typeof media.height === 'number' && Number.isFinite(media.height) && media.height > 0
      ? Math.trunc(media.height)
      : 40
  const mimeType =
    typeof media.mimeType === 'string' && media.mimeType.trim().length > 0
      ? media.mimeType.trim().toLowerCase()
      : null

  return { url, alt, width, height, mimeType }
}

/**
 * Selects the appropriate logo asset for a light or dark surface.
 * Dark surfaces prefer `logoOnDark` and fall back to primary `logo`.
 */
export function resolveBrandLogoForSurface(
  branding: {
    logo?: BrandAssetInfo | null
    logoOnDark?: BrandAssetInfo | null
  },
  surface: 'light' | 'dark',
): BrandAssetInfo | null {
  if (surface === 'dark') {
    return branding.logoOnDark ?? branding.logo ?? null
  }
  return branding.logo ?? null
}

/**
 * Computes fixed integer `width` and `height` for a rendered logo image at `targetHeight`
 * (capped by `maxWidth`) to guarantee zero layout shift (CLS = 0).
 */
export function computeFixedLogoDimensions(
  asset: { width: number; height: number },
  targetHeight: number = 36,
  maxWidth: number = 220,
): { width: number; height: number } {
  const safeW = Number.isFinite(asset.width) && asset.width > 0 ? asset.width : targetHeight * 3
  const safeH = Number.isFinite(asset.height) && asset.height > 0 ? asset.height : targetHeight
  const aspect = safeW / safeH

  let width = Math.round(targetHeight * aspect)
  let height = Math.round(targetHeight)

  if (width > maxWidth) {
    width = Math.round(maxWidth)
    height = Math.max(16, Math.round(width / aspect))
  }

  return {
    width: Math.max(16, width),
    height: Math.max(16, height),
  }
}

export function resolveFaviconMetadata(favicon: BrandAssetInfo | null | undefined): {
  url: string
  type: string
} {
  if (favicon?.url) {
    return {
      url: favicon.url,
      type: favicon.mimeType || 'image/png',
    }
  }
  return {
    url: DEFAULT_FAVICON_URL,
    type: DEFAULT_FAVICON_MIME_TYPE,
  }
}

// ---------------------------------------------------------------------------
// Gravatar-free User Avatar Helpers (Initials + WCAG AA Color Palette)
// ---------------------------------------------------------------------------

export interface AvatarColorSwatch {
  bg: string
  fg: string
}

/**
 * Deterministic palette for Admin user avatars.
 * Every background color achieves >= 5.0:1 contrast ratio against white (#FFFFFF) text (WCAG AA >= 4.5:1).
 */
export const AVATAR_WCAG_AA_PALETTE: readonly AvatarColorSwatch[] = [
  { bg: '#1D4ED8', fg: '#FFFFFF' }, // Royal Blue (6.70:1)
  { bg: '#0F766E', fg: '#FFFFFF' }, // Deep Teal (5.45:1)
  { bg: '#B45309', fg: '#FFFFFF' }, // Deep Amber (5.02:1)
  { bg: '#9F1239', fg: '#FFFFFF' }, // Deep Rose (7.90:1)
  { bg: '#4338CA', fg: '#FFFFFF' }, // Deep Indigo (7.82:1)
  { bg: '#15803D', fg: '#FFFFFF' }, // Forest Green (5.13:1)
  { bg: '#6D28D9', fg: '#FFFFFF' }, // Deep Violet (6.90:1)
  { bg: '#C2410C', fg: '#FFFFFF' }, // Burnt Orange (5.18:1)
] as const

/**
 * Extracts uppercase initials from a Vietnamese full name (preserving diacritics).
 * - Multi-word: first character of first word + first character of last word ("Nguyễn Văn An" -> "NA", "Đặng Hoàng Ấn" -> "ĐẤ")
 * - Single-word: up to 2 characters ("An" -> "AN", "Đức" -> "ĐỨ", "Á" -> "Á")
 * - Empty name: falls back to email local part if provided, otherwise "?"
 */
export function getUserInitials(
  fullName: string | null | undefined,
  email?: string | null,
): string {
  const cleanedName = (fullName ?? '').trim()
  const parts = cleanedName.split(/\s+/).filter((token) => token.length > 0)

  if (parts.length >= 2) {
    const firstChar = Array.from(parts[0]!)[0] ?? ''
    const lastChar = Array.from(parts[parts.length - 1]!)[0] ?? ''
    const combined = `${firstChar}${lastChar}`.toLocaleUpperCase('vi-VN')
    return combined || '?'
  }

  if (parts.length === 1) {
    const chars = Array.from(parts[0]!).slice(0, 2).join('').toLocaleUpperCase('vi-VN')
    return chars || '?'
  }

  const emailLocal = (email ?? '').trim().split('@')[0]?.trim() ?? ''
  if (emailLocal.length > 0) {
    const chars = Array.from(emailLocal).slice(0, 2).join('').toLocaleUpperCase('vi-VN')
    return chars || '?'
  }

  return '?'
}

/**
 * Picks a deterministic WCAG AA avatar color swatch based on the user's immutable ID.
 */
export function getAvatarColorForUser(
  userId: number | string | null | undefined,
): AvatarColorSwatch {
  const key = String(userId ?? '0')
  let hash = 0
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  const index = hash % AVATAR_WCAG_AA_PALETTE.length
  return AVATAR_WCAG_AA_PALETTE[index]!
}
