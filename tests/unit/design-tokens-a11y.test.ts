import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  computeContrastRatio,
  DARK_TOKENS,
  LIGHT_TOKENS,
  WCAG_AA_NORMAL_TEXT_RATIO,
} from '@/lib/design-tokens'

const COMPONENTS_DIR = path.resolve(import.meta.dirname, '../../src/components')
const BLOCKS_DIR = path.resolve(import.meta.dirname, '../../src/blocks')

function collectTsxFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return []
  }
  const files: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(full))
    } else if (entry.name.endsWith('.tsx')) {
      files.push(full)
    }
  }
  return files
}

describe('E3-06 / UI-01 — BAY Return Home design tokens & AC-A11Y-01 WCAG AA contrast verification', () => {
  it('matches exact Light & Dark BAY Return Home tokens from docs/07-design-system.md', () => {
    expect(LIGHT_TOKENS).toMatchObject({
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
      accentText: '#111111',
      accentSoft: '#FFE5DA',
      success: '#047857',
      successBg: '#ECFDF5',
      warning: '#B45309',
      warningBg: '#FFFBEB',
      danger: '#B91C1C',
      dangerBg: '#FEF2F2',
    })

    expect(DARK_TOKENS).toMatchObject({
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
    })
  })

  it('AC-A11Y-01: verifies every Light & Dark text/background token pair achieves WCAG AA (>= 4.5:1) and confirms prohibited orange/white pairs fail AA', () => {
    const pairs: Array<{ label: string; fg: string; bg: string }> = [
      // Light mode pairs (#FFFFFF and #E9E9E9 alternating surfaces)
      { label: 'light text on bg', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.bg },
      { label: 'light text on surface', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.surface },
      { label: 'light text on card', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.card },
      { label: 'light muted on bg', fg: LIGHT_TOKENS.muted, bg: LIGHT_TOKENS.bg },
      { label: 'light muted on surface', fg: LIGHT_TOKENS.muted, bg: LIGHT_TOKENS.surface },
      {
        label: 'primary CTA black text on orange accent',
        fg: LIGHT_TOKENS.accentOn,
        bg: LIGHT_TOKENS.accent,
      },
      {
        label: 'primary CTA black text on orange hover',
        fg: LIGHT_TOKENS.accentOn,
        bg: LIGHT_TOKENS.accentHover,
      },
      {
        label: 'light secondary dark button white text on #111111',
        fg: LIGHT_TOKENS.bg,
        bg: LIGHT_TOKENS.text,
      },
      { label: 'light accentText on bg', fg: LIGHT_TOKENS.accentText, bg: LIGHT_TOKENS.bg },
      {
        label: 'light accentText on surface',
        fg: LIGHT_TOKENS.accentText,
        bg: LIGHT_TOKENS.surface,
      },
      { label: 'light success badge', fg: LIGHT_TOKENS.success, bg: LIGHT_TOKENS.successBg },
      { label: 'light warning badge', fg: LIGHT_TOKENS.warning, bg: LIGHT_TOKENS.warningBg },
      { label: 'light danger badge', fg: LIGHT_TOKENS.danger, bg: LIGHT_TOKENS.dangerBg },
      {
        label: 'light postponed badge',
        fg: LIGHT_TOKENS.accentText,
        bg: LIGHT_TOKENS.accentSoft,
      },
      { label: 'floating Zalo button', fg: LIGHT_TOKENS.zaloOn, bg: LIGHT_TOKENS.zalo },
      // Dark mode pairs (#000000 / #0D0D0D / #111111)
      { label: 'dark text on bg', fg: DARK_TOKENS.text, bg: DARK_TOKENS.bg },
      { label: 'dark text on surface', fg: DARK_TOKENS.text, bg: DARK_TOKENS.surface },
      { label: 'dark text on card', fg: DARK_TOKENS.text, bg: DARK_TOKENS.card },
      { label: 'dark text on chrome', fg: DARK_TOKENS.text, bg: DARK_TOKENS.chrome },
      { label: 'dark muted on bg', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.bg },
      { label: 'dark muted on surface', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.surface },
      { label: 'dark muted on chrome', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.chrome },
      {
        label: 'dark primary CTA black text on orange accent',
        fg: DARK_TOKENS.accentOn,
        bg: DARK_TOKENS.accent,
      },
      {
        label: 'dark primary CTA black text on orange hover',
        fg: DARK_TOKENS.accentOn,
        bg: DARK_TOKENS.accentHover,
      },
      { label: 'dark accentText on bg', fg: DARK_TOKENS.accentText, bg: DARK_TOKENS.bg },
      { label: 'dark accentText on surface', fg: DARK_TOKENS.accentText, bg: DARK_TOKENS.surface },
      {
        label: 'dark postponed badge',
        fg: DARK_TOKENS.accentText,
        bg: DARK_TOKENS.accentSoft,
      },
    ]

    for (const pair of pairs) {
      const ratio = computeContrastRatio(pair.fg, pair.bg)
      expect(
        ratio,
        `Expected ${pair.label} (${pair.fg} on ${pair.bg}) to achieve >= ${WCAG_AA_NORMAL_TEXT_RATIO}:1, got ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)
    }

    // Confirm white text on #FF4800 and small #FF4800 text on white fail WCAG AA (reinforcing prohibition)
    expect(computeContrastRatio('#FFFFFF', LIGHT_TOKENS.accent)).toBeLessThan(
      WCAG_AA_NORMAL_TEXT_RATIO,
    )
    expect(computeContrastRatio(LIGHT_TOKENS.accent, LIGHT_TOKENS.bg)).toBeLessThan(
      WCAG_AA_NORMAL_TEXT_RATIO,
    )
  })

  it('keeps CSS custom properties in src/app/(site)/styles.css synchronized with LIGHT_TOKENS and DARK_TOKENS', () => {
    const cssPath = path.resolve(import.meta.dirname, '../../src/app/(site)/styles.css')
    const css = fs.readFileSync(cssPath, 'utf8').toLowerCase()

    const lightCssVars: Record<string, string> = {
      '--bg': LIGHT_TOKENS.bg,
      '--surface': LIGHT_TOKENS.surface,
      '--card': LIGHT_TOKENS.card,
      '--border': LIGHT_TOKENS.border,
      '--border-strong': LIGHT_TOKENS.borderStrong,
      '--text': LIGHT_TOKENS.text,
      '--muted': LIGHT_TOKENS.muted,
      '--accent': LIGHT_TOKENS.accent,
      '--accent-hover': LIGHT_TOKENS.accentHover,
      '--accent-on': LIGHT_TOKENS.accentOn,
      '--accent-text': LIGHT_TOKENS.accentText,
      '--accent-soft': LIGHT_TOKENS.accentSoft,
      '--success': LIGHT_TOKENS.success,
      '--success-bg': LIGHT_TOKENS.successBg,
      '--warning': LIGHT_TOKENS.warning,
      '--warning-bg': LIGHT_TOKENS.warningBg,
      '--danger': LIGHT_TOKENS.danger,
      '--danger-bg': LIGHT_TOKENS.dangerBg,
      '--zalo': LIGHT_TOKENS.zalo,
      '--zalo-on': LIGHT_TOKENS.zaloOn,
    }

    for (const [varName, value] of Object.entries(lightCssVars)) {
      expect(css).toContain(`${varName}: ${value.toLowerCase()};`)
    }

    const darkSectionStart = css.indexOf("[data-theme='dark']")
    expect(darkSectionStart).toBeGreaterThan(-1)
    const darkCss = css.slice(darkSectionStart)

    const darkCssVars: Record<string, string> = {
      '--bg': DARK_TOKENS.bg,
      '--surface': DARK_TOKENS.surface,
      '--card': DARK_TOKENS.card,
      '--border': DARK_TOKENS.border,
      '--border-strong': DARK_TOKENS.borderStrong,
      '--text': DARK_TOKENS.text,
      '--muted': DARK_TOKENS.muted,
      '--accent': DARK_TOKENS.accent,
      '--accent-hover': DARK_TOKENS.accentHover,
      '--accent-on': DARK_TOKENS.accentOn,
      '--accent-text': DARK_TOKENS.accentText,
      '--accent-soft': DARK_TOKENS.accentSoft,
    }

    for (const [varName, value] of Object.entries(darkCssVars)) {
      expect(darkCss).toContain(`${varName}: ${value.toLowerCase()};`)
    }

    // Verify RGB channel tokens, orange focus ring, 64px header, and reduced-motion rules
    expect(css).toContain('--bg-rgb: 255 255 255;')
    expect(css).toContain('--surface-rgb: 233 233 233;')
    expect(css).toContain('--accent-rgb: 255 72 0;')
    expect(darkCss).toContain('--bg-rgb: 0 0 0;')
    expect(darkCss).toContain('--surface-rgb: 13 13 13;')
    expect(css).toContain('--header-height: 64px;')
    expect(css).toContain('outline: 2px solid var(--accent);')
    expect(css).toContain('outline-offset: 2px;')
    expect(css).toContain('@media (prefers-reduced-motion: reduce)')
    // Ensure Oswald and SF Pro were completely removed
    expect(css).not.toContain('oswald')
    expect(css).not.toContain('sf pro')
  })

  it('enforces zero hardcoded hex color literals in src/components/**/*.tsx and src/blocks/**/*.tsx', () => {
    const componentFiles = [...collectTsxFiles(COMPONENTS_DIR), ...collectTsxFiles(BLOCKS_DIR)]
    expect(componentFiles.length).toBeGreaterThan(0)

    const hexPattern = /#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g
    const violations: Array<{ file: string; matches: string[] }> = []

    for (const file of componentFiles) {
      const source = fs.readFileSync(file, 'utf8')
      const matches = source.match(hexPattern)
      if (matches && matches.length > 0) {
        violations.push({
          file: path.relative(path.resolve(import.meta.dirname, '../../src'), file),
          matches,
        })
      }
    }

    expect(violations).toEqual([])
  })
})
