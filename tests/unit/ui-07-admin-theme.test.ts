import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  computeContrastRatio,
  DARK_TOKENS,
  LIGHT_TOKENS,
  WCAG_AA_NORMAL_TEXT_RATIO,
} from '@/lib/design-tokens'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const CUSTOM_SCSS_PATH = path.join(ROOT_DIR, 'src/app/(payload)/custom.scss')
const ADMIN_COMPONENTS_DIR = path.join(ROOT_DIR, 'src/components/admin')

const WCAG_AA_UI_COMPONENT_RATIO = 3.0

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

function stripCssComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '')
}

function extractThemeBlock(css: string, startMarker: string, endMarker: string): string {
  const startIdx = css.indexOf(startMarker)
  expect(startIdx, `Expected marker "${startMarker}" in custom.scss`).toBeGreaterThan(-1)
  const endIdx = css.indexOf(endMarker, startIdx)
  expect(endIdx, `Expected marker "${endMarker}" after "${startMarker}"`).toBeGreaterThan(startIdx)
  return css.slice(startIdx, endIdx)
}

function readCssVarValue(block: string, varName: string): string {
  const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = block.match(new RegExp(`${escaped}\\s*:\\s*([^;]+);`, 'i'))
  expect(match, `Expected CSS variable ${varName} to be defined`).not.toBeNull()
  return match![1]!.trim().toLowerCase()
}

describe('UI-07 — Admin theme BAY Return Home tokens, Payload CSS vars & WCAG AA contrast', () => {
  const rawScss = fs.readFileSync(CUSTOM_SCSS_PATH, 'utf8')
  const cleanScss = stripCssComments(rawScss)

  it('defines BAY Return Home Light & Dark token blocks mapped onto Payload CSS variables', () => {
    const lightBlock = extractThemeBlock(
      rawScss,
      '/* BAY-ADMIN-TOKENS:LIGHT:START */',
      '/* BAY-ADMIN-TOKENS:LIGHT:END */',
    )
    const darkBlock = extractThemeBlock(
      rawScss,
      '/* BAY-ADMIN-TOKENS:DARK:START */',
      '/* BAY-ADMIN-TOKENS:DARK:END */',
    )

    // Light mode mappings directly matching src/lib/design-tokens.ts
    expect(readCssVarValue(lightBlock, '--theme-bg')).toBe(LIGHT_TOKENS.surface.toLowerCase())
    expect(readCssVarValue(lightBlock, '--theme-elevation-0')).toBe(LIGHT_TOKENS.bg.toLowerCase())
    expect(readCssVarValue(lightBlock, '--theme-elevation-100')).toBe(
      LIGHT_TOKENS.surface.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-elevation-150')).toBe(
      LIGHT_TOKENS.border.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-text')).toBe(LIGHT_TOKENS.text.toLowerCase())
    expect(readCssVarValue(lightBlock, '--theme-elevation-650')).toBe(
      LIGHT_TOKENS.muted.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-input-bg')).toBe(LIGHT_TOKENS.bg.toLowerCase())
    expect(readCssVarValue(lightBlock, '--theme-success-50')).toBe(
      LIGHT_TOKENS.successBg.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-success-700')).toBe(
      LIGHT_TOKENS.success.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-warning-50')).toBe(
      LIGHT_TOKENS.warningBg.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-error-50')).toBe(
      LIGHT_TOKENS.dangerBg.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--theme-error-600')).toBe(LIGHT_TOKENS.danger.toLowerCase())

    expect(readCssVarValue(lightBlock, '--bay-accent')).toBe(LIGHT_TOKENS.accent.toLowerCase())
    expect(readCssVarValue(lightBlock, '--bay-accent-hover')).toBe(
      LIGHT_TOKENS.accentHover.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--bay-accent-on')).toBe(LIGHT_TOKENS.accentOn.toLowerCase())
    expect(readCssVarValue(lightBlock, '--bay-accent-text')).toBe(
      LIGHT_TOKENS.accentText.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--bay-accent-soft')).toBe(
      LIGHT_TOKENS.accentSoft.toLowerCase(),
    )
    expect(readCssVarValue(lightBlock, '--bay-chrome')).toBe(DARK_TOKENS.chrome.toLowerCase())
    expect(readCssVarValue(lightBlock, '--accessibility-outline')).toContain(
      'var(--bay-focus-ring)',
    )

    // Dark mode mappings directly matching src/lib/design-tokens.ts
    expect(readCssVarValue(darkBlock, '--theme-bg')).toBe(DARK_TOKENS.bg.toLowerCase())
    expect(readCssVarValue(darkBlock, '--theme-elevation-0')).toBe(DARK_TOKENS.bg.toLowerCase())
    expect(readCssVarValue(darkBlock, '--theme-elevation-50')).toBe(
      DARK_TOKENS.surface.toLowerCase(),
    )
    expect(readCssVarValue(darkBlock, '--theme-elevation-100')).toBe(DARK_TOKENS.card.toLowerCase())
    expect(readCssVarValue(darkBlock, '--theme-text')).toBe(DARK_TOKENS.text.toLowerCase())
    expect(readCssVarValue(darkBlock, '--theme-elevation-650')).toBe(
      DARK_TOKENS.muted.toLowerCase(),
    )
    expect(readCssVarValue(darkBlock, '--bay-accent')).toBe(DARK_TOKENS.accent.toLowerCase())
    expect(readCssVarValue(darkBlock, '--bay-accent-hover')).toBe(
      DARK_TOKENS.accentHover.toLowerCase(),
    )
    expect(readCssVarValue(darkBlock, '--bay-accent-on')).toBe(DARK_TOKENS.accentOn.toLowerCase())
    expect(readCssVarValue(darkBlock, '--bay-accent-text')).toBe(
      DARK_TOKENS.accentText.toLowerCase(),
    )
    expect(readCssVarValue(darkBlock, '--bay-accent-soft')).toBe(
      DARK_TOKENS.accentSoft.toLowerCase(),
    )
  })

  it('verifies WCAG AA contrast (>= 4.5:1 text, >= 3.0:1 focus ring) for primary buttons, text, and status badges in BOTH Light and Dark modes', () => {
    const lightBlock = extractThemeBlock(
      rawScss,
      '/* BAY-ADMIN-TOKENS:LIGHT:START */',
      '/* BAY-ADMIN-TOKENS:LIGHT:END */',
    )
    const darkBlock = extractThemeBlock(
      rawScss,
      '/* BAY-ADMIN-TOKENS:DARK:START */',
      '/* BAY-ADMIN-TOKENS:DARK:END */',
    )

    const textPairs: Array<{ label: string; fg: string; bg: string }> = [
      // Primary orange button: black text on #FF4800 / #E04000 (NEVER white on orange)
      {
        label: 'light primary button text on accent',
        fg: readCssVarValue(lightBlock, '--bay-accent-on'),
        bg: readCssVarValue(lightBlock, '--bay-accent'),
      },
      {
        label: 'light primary button text on accent hover',
        fg: readCssVarValue(lightBlock, '--bay-accent-on'),
        bg: readCssVarValue(lightBlock, '--bay-accent-hover'),
      },
      {
        label: 'dark primary button text on accent',
        fg: readCssVarValue(darkBlock, '--bay-accent-on'),
        bg: readCssVarValue(darkBlock, '--bay-accent'),
      },
      {
        label: 'dark primary button text on accent hover',
        fg: readCssVarValue(darkBlock, '--bay-accent-on'),
        bg: readCssVarValue(darkBlock, '--bay-accent-hover'),
      },
      // Light text & surfaces
      {
        label: 'light primary text on canvas',
        fg: readCssVarValue(lightBlock, '--theme-text'),
        bg: readCssVarValue(lightBlock, '--theme-bg'),
      },
      {
        label: 'light primary text on card',
        fg: readCssVarValue(lightBlock, '--theme-text'),
        bg: readCssVarValue(lightBlock, '--theme-elevation-0'),
      },
      {
        label: 'light muted text on canvas',
        fg: readCssVarValue(lightBlock, '--theme-elevation-650'),
        bg: readCssVarValue(lightBlock, '--theme-bg'),
      },
      {
        label: 'light muted text on card',
        fg: readCssVarValue(lightBlock, '--theme-elevation-650'),
        bg: readCssVarValue(lightBlock, '--theme-elevation-0'),
      },
      {
        label: 'light accent text on accent soft',
        fg: readCssVarValue(lightBlock, '--bay-accent-text'),
        bg: readCssVarValue(lightBlock, '--bay-accent-soft'),
      },
      // Light status badges
      {
        label: 'light success badge',
        fg: readCssVarValue(lightBlock, '--bay-success-text'),
        bg: readCssVarValue(lightBlock, '--bay-success-bg'),
      },
      {
        label: 'light warning badge',
        fg: readCssVarValue(lightBlock, '--bay-warning-text'),
        bg: readCssVarValue(lightBlock, '--bay-warning-bg'),
      },
      {
        label: 'light danger badge',
        fg: readCssVarValue(lightBlock, '--bay-danger-text'),
        bg: readCssVarValue(lightBlock, '--bay-danger-bg'),
      },
      {
        label: 'light info badge',
        fg: readCssVarValue(lightBlock, '--bay-info-text'),
        bg: readCssVarValue(lightBlock, '--bay-info-bg'),
      },
      {
        label: 'light purple badge',
        fg: readCssVarValue(lightBlock, '--bay-purple-text'),
        bg: readCssVarValue(lightBlock, '--bay-purple-bg'),
      },
      // Dark text & surfaces
      {
        label: 'dark primary text on #000 bg',
        fg: readCssVarValue(darkBlock, '--theme-text'),
        bg: readCssVarValue(darkBlock, '--theme-bg'),
      },
      {
        label: 'dark primary text on #111 card',
        fg: readCssVarValue(darkBlock, '--theme-text'),
        bg: readCssVarValue(darkBlock, '--theme-elevation-100'),
      },
      {
        label: 'dark muted text on #000 bg',
        fg: readCssVarValue(darkBlock, '--theme-elevation-650'),
        bg: readCssVarValue(darkBlock, '--theme-bg'),
      },
      {
        label: 'dark muted text on #111 card',
        fg: readCssVarValue(darkBlock, '--theme-elevation-650'),
        bg: readCssVarValue(darkBlock, '--theme-elevation-100'),
      },
      {
        label: 'dark accent text on #111 card',
        fg: readCssVarValue(darkBlock, '--bay-accent-text'),
        bg: readCssVarValue(darkBlock, '--theme-elevation-100'),
      },
      {
        label: 'dark accent text on accent soft',
        fg: readCssVarValue(darkBlock, '--bay-accent-text'),
        bg: readCssVarValue(darkBlock, '--bay-accent-soft'),
      },
      // Dark status badges
      {
        label: 'dark success badge',
        fg: readCssVarValue(darkBlock, '--bay-success-text'),
        bg: readCssVarValue(darkBlock, '--bay-success-bg'),
      },
      {
        label: 'dark warning badge',
        fg: readCssVarValue(darkBlock, '--bay-warning-text'),
        bg: readCssVarValue(darkBlock, '--bay-warning-bg'),
      },
      {
        label: 'dark danger badge',
        fg: readCssVarValue(darkBlock, '--bay-danger-text'),
        bg: readCssVarValue(darkBlock, '--bay-danger-bg'),
      },
      {
        label: 'dark info badge',
        fg: readCssVarValue(darkBlock, '--bay-info-text'),
        bg: readCssVarValue(darkBlock, '--bay-info-bg'),
      },
      {
        label: 'dark purple badge',
        fg: readCssVarValue(darkBlock, '--bay-purple-text'),
        bg: readCssVarValue(darkBlock, '--bay-purple-bg'),
      },
    ]

    for (const pair of textPairs) {
      const ratio = computeContrastRatio(pair.fg, pair.bg)
      expect(
        ratio,
        `Expected ${pair.label} (${pair.fg} on ${pair.bg}) >= ${WCAG_AA_NORMAL_TEXT_RATIO}:1, got ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)
    }

    // Focus ring contrast (>= 3.0:1 WCAG AA non-text UI component)
    const lightFocus = readCssVarValue(lightBlock, '--bay-focus-ring')
    const darkFocus = readCssVarValue(darkBlock, '--bay-focus-ring')
    expect(computeContrastRatio(lightFocus, LIGHT_TOKENS.surface)).toBeGreaterThanOrEqual(
      WCAG_AA_UI_COMPONENT_RATIO,
    )
    expect(computeContrastRatio(lightFocus, LIGHT_TOKENS.bg)).toBeGreaterThanOrEqual(
      WCAG_AA_UI_COMPONENT_RATIO,
    )
    expect(computeContrastRatio(darkFocus, DARK_TOKENS.bg)).toBeGreaterThanOrEqual(
      WCAG_AA_UI_COMPONENT_RATIO,
    )
    expect(computeContrastRatio(darkFocus, DARK_TOKENS.card)).toBeGreaterThanOrEqual(
      WCAG_AA_UI_COMPONENT_RATIO,
    )
  })

  it('removes legacy navy/orange hardcoded hex literals from custom.scss outside token blocks and eliminates raw color literals in admin TSX', () => {
    const legacyHexes = [
      '#14213d',
      '#1e2f55',
      '#f15a24',
      '#d94a16',
      '#ff5520',
      '#e64512',
      '#0b0d11',
      '#f6f7f9',
      '#f8f9fb',
      '#0f1b2d',
    ]
    const lowerClean = cleanScss.toLowerCase()
    for (const hex of legacyHexes) {
      expect(
        lowerClean,
        `Legacy UX-06/UX-10 color ${hex} must not remain in custom.scss`,
      ).not.toContain(hex)
    }

    // Strip the Light and Dark token definition blocks; no raw hex colors should remain in style rules
    const withoutTokens = cleanScss
      .replace(/:root,\s*\[data-theme='light'\]\s*\{[\s\S]*?\}/g, '')
      .replace(/html\[data-theme='dark'\],\s*\[data-theme='dark'\]\s*\{[\s\S]*?\}/g, '')

    const remainingHexMatches =
      withoutTokens.match(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g) ?? []
    expect(
      remainingHexMatches,
      `Found hardcoded hex literals outside token blocks in custom.scss: ${remainingHexMatches.slice(0, 20).join(', ')}`,
    ).toEqual([])

    // Verify admin TSX components have zero hardcoded rgba(15, 23, ...) or hex color values
    const adminTsxFiles = collectTsxFiles(ADMIN_COMPONENTS_DIR)
    expect(adminTsxFiles.length).toBeGreaterThan(0)
    const tsxViolations: string[] = []
    for (const file of adminTsxFiles) {
      const src = fs.readFileSync(file, 'utf8')
      if (/rgba\(\s*15\s*,\s*23\s*,/i.test(src)) {
        tsxViolations.push(`${path.relative(ROOT_DIR, file)}: hardcoded slate rgba backdrop`)
      }
      if (/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/.test(src)) {
        tsxViolations.push(`${path.relative(ROOT_DIR, file)}: hardcoded hex color`)
      }
    }
    expect(tsxViolations).toEqual([])
  })
})
