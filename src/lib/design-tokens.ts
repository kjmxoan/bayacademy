/**
 * Single source of truth for BAY Return Home color tokens (UI-01 / docs/07-design-system.md).
 * All components must read CSS variables / Tailwind token classes — never hard-code hex values.
 */
export const LIGHT_TOKENS = {
  bg: '#FFFFFF',
  surface: '#E9E9E9',
  card: '#FFFFFF',
  border: '#D4D4D4',
  borderStrong: '#111111',
  text: '#111111',
  muted: '#525252',
  accent: '#FF4800',
  accentHover: '#E04000',
  accentOn: '#000000',
  // Orange on white is ~3.40:1 (< 4.5:1 AA), so small accent text on light surfaces stays deep black (#111111).
  accentText: '#111111',
  accentSoft: '#FFE5DA',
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
  bg: '#000000',
  surface: '#0D0D0D',
  chrome: '#000000',
  card: '#111111',
  border: 'rgba(255, 255, 255, 0.14)',
  borderStrong: 'rgba(255, 255, 255, 0.5)',
  text: '#FFFFFF',
  muted: '#A3A3A3',
  accent: '#FF4800',
  accentHover: '#E04000',
  accentOn: '#000000',
  accentText: '#FF7A45',
  accentSoft: '#29150D',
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
