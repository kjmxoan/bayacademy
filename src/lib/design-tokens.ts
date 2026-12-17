/**
 * Single source of truth for BAY Academy legacy monochrome color tokens (UI-01 / docs/07-design-system.md).
 * All components must read CSS variables / Tailwind token classes — never hard-code hex values.
 */
export const LIGHT_TOKENS = {
  bg: '#F5F5F7',
  surface: '#EAEAEC',
  card: '#FFFFFF',
  border: '#DCDCDE',
  borderStrong: '#BEBEC3',
  text: '#1C1C1E',
  muted: '#626268',
  accent: '#171717',
  accentOn: '#FFFFFF',
  accentText: '#1C1C1E',
  accentSoft: '#EAEAEC',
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
  bg: '#171717',
  surface: '#151515',
  chrome: '#000000',
  card: '#1F1F1F',
  border: '#2E2E30',
  text: '#FFFFFF',
  muted: '#A8A8AE',
  accent: '#FFFFFF',
  accentOn: '#171717',
  accentText: '#FFFFFF',
  accentSoft: '#262629',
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
