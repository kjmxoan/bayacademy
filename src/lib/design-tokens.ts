/**
 * Single source of truth for BAY Academy 2.0 Tech-Aviation Hybrid color tokens (docs/07-design-system.md).
 * All components must read CSS variables / Tailwind token classes — never hard-code hex values.
 */
export const LIGHT_TOKENS = {
  bg: '#FFFFFF',
  surface: '#F6F7F9',
  border: '#E3E6EC',
  text: '#0F1B2D',
  muted: '#5B6475',
  accent: '#FF5520',
  accentOn: '#0B0D11',
  accentText: '#C73E0E',
  accentSoft: '#FFF1EB',
  success: '#047857',
  successBg: '#ECFDF5',
  warning: '#B45309',
  warningBg: '#FFFBEB',
  danger: '#B91C1C',
  dangerBg: '#FEF2F2',
  zalo: '#0068FF',
  zaloOn: '#FFFFFF',
} as const

export const DARK_TOKENS = {
  bg: '#0E1622',
  surface: '#172233',
  border: '#26344A',
  text: '#F5F6F8',
  muted: '#A3ADBF',
  accent: '#FF5520',
  accentOn: '#0B0D11',
  accentText: '#FF8A5C',
  accentSoft: '#2B1B17',
} as const

export const WCAG_AA_NORMAL_TEXT_RATIO = 4.5

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '')
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((ch) => `${ch}${ch}`)
          .join('')
      : clean

  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw new RangeError(`Invalid 6-digit hex color: ${hex}`)
  }

  const r = Number.parseInt(expanded.slice(0, 2), 16)
  const g = Number.parseInt(expanded.slice(2, 4), 16)
  const b = Number.parseInt(expanded.slice(4, 6), 16)
  return [r, g, b]
}

function linearizeChannel(channel255: number): number {
  const srgb = channel255 / 255
  return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4)
}

/**
 * WCAG 2.1 relative luminance (0 = black, 1 = white).
 */
export function computeRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b)
}

/**
 * WCAG 2.1 contrast ratio between two hex colors (range 1..21).
 */
export function computeContrastRatio(foregroundHex: string, backgroundHex: string): number {
  const lumA = computeRelativeLuminance(foregroundHex)
  const lumB = computeRelativeLuminance(backgroundHex)
  const lighter = Math.max(lumA, lumB)
  const darker = Math.min(lumA, lumB)
  return (lighter + 0.05) / (darker + 0.05)
}
