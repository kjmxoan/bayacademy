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

describe('E3-06 / UI-01 — Design tokens & AC-A11Y-01 WCAG AA contrast verification', () => {
  it('matches exact Light & Dark legacy monochrome hex values from docs/07-design-system.md', () => {
    expect(LIGHT_TOKENS).toMatchObject({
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
    })

    expect(DARK_TOKENS).toMatchObject({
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
    })
  })

  it('AC-A11Y-01: verifies every Light & Dark text/background token pair achieves WCAG AA (>= 4.5:1)', () => {
    const pairs: Array<{ label: string; fg: string; bg: string }> = [
      // Light mode pairs
      { label: 'light text on bg', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.bg },
      { label: 'light text on surface', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.surface },
      { label: 'light text on card', fg: LIGHT_TOKENS.text, bg: LIGHT_TOKENS.card },
      { label: 'light muted on bg', fg: LIGHT_TOKENS.muted, bg: LIGHT_TOKENS.bg },
      { label: 'light muted on surface', fg: LIGHT_TOKENS.muted, bg: LIGHT_TOKENS.surface },
      {
        label: 'primary CTA accentOn on accent',
        fg: LIGHT_TOKENS.accentOn,
        bg: LIGHT_TOKENS.accent,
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
      // Dark mode pairs
      { label: 'dark text on bg', fg: DARK_TOKENS.text, bg: DARK_TOKENS.bg },
      { label: 'dark text on surface', fg: DARK_TOKENS.text, bg: DARK_TOKENS.surface },
      { label: 'dark text on chrome', fg: DARK_TOKENS.text, bg: DARK_TOKENS.chrome },
      { label: 'dark muted on bg', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.bg },
      { label: 'dark muted on surface', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.surface },
      { label: 'dark muted on chrome', fg: DARK_TOKENS.muted, bg: DARK_TOKENS.chrome },
      {
        label: 'dark primary CTA accentOn on accent',
        fg: DARK_TOKENS.accentOn,
        bg: DARK_TOKENS.accent,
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

    for (const [varName, hex] of Object.entries(lightCssVars)) {
      expect(css).toContain(`${varName}: ${hex.toLowerCase()};`)
    }

    const darkSectionStart = css.indexOf("[data-theme='dark']")
    expect(darkSectionStart).toBeGreaterThan(-1)
    const darkCss = css.slice(darkSectionStart)

    const darkCssVars: Record<string, string> = {
      '--bg': DARK_TOKENS.bg,
      '--surface': DARK_TOKENS.surface,
      '--card': DARK_TOKENS.card,
      '--border': DARK_TOKENS.border,
      '--text': DARK_TOKENS.text,
      '--muted': DARK_TOKENS.muted,
      '--accent': DARK_TOKENS.accent,
      '--accent-on': DARK_TOKENS.accentOn,
      '--accent-text': DARK_TOKENS.accentText,
      '--accent-soft': DARK_TOKENS.accentSoft,
    }

    for (const [varName, hex] of Object.entries(darkCssVars)) {
      expect(darkCss).toContain(`${varName}: ${hex.toLowerCase()};`)
    }

    // Verify RGB channel tokens exist for Tailwind opacity modifiers (e.g. bg-bg/95, from-bg/90)
    expect(css).toContain('--bg-rgb: 245 245 247;')
    expect(css).toContain('--surface-rgb: 234 234 236;')
    expect(css).toContain('--accent-rgb: 23 23 23;')
    expect(darkCss).toContain('--bg-rgb: 23 23 23;')
    expect(darkCss).toContain('--surface-rgb: 21 21 21;')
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
