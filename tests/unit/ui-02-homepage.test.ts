import { describe, expect, it } from 'vitest'

import { computeContrastRatio, WCAG_AA_NORMAL_TEXT_RATIO } from '@/lib/design-tokens'
import {
  assignHomepageSectionThemes,
  getHomepageSurfaceBgHex,
  HOMEPAGE_SURFACE_HEX,
  type HomepageSectionThemeInput,
} from '@/lib/home-theme'

const DEFAULT_HOME_SECTIONS: HomepageSectionThemeInput[] = [
  { key: 'home.hero', kind: 'hero' },
  { key: 'trust-strip', kind: 'trust_strip' },
  { key: 'home.hot_trend', kind: 'hot_trend' },
  { key: 'home.courses', kind: 'courses' },
  { key: 'home.schedule', kind: 'schedule' },
  { key: 'home.projects', kind: 'projects' },
  { key: 'home.student_stories', kind: 'student_stories' },
  { key: 'home.why_bay', kind: 'why_bay' },
  { key: 'home.community', kind: 'community' },
  { key: 'home.closing_cta', kind: 'closing_cta' },
]

describe('UI-02 — Homepage alternating surface theme solver & contrast guarantees', () => {
  it('assigns non-repeating backgrounds across default seeded homepage sections with dark hero, light schedule, dark projects, and #E9E9E9 closing CTA', () => {
    const assigned = assignHomepageSectionThemes(DEFAULT_HOME_SECTIONS)

    expect(assigned).toHaveLength(DEFAULT_HOME_SECTIONS.length)

    const byKey = new Map(assigned.map((entry) => [entry.key, entry]))
    expect(byKey.get('home.hero')?.tone).toBe('dark')
    expect(byKey.get('trust-strip')?.tone).toBe('dark-alt')
    expect(byKey.get('home.schedule')?.tone).toBe('light')
    expect(['dark', 'dark-alt']).toContain(byKey.get('home.projects')?.tone)
    expect(byKey.get('home.closing_cta')?.tone).toBe('light')

    for (let i = 1; i < assigned.length; i += 1) {
      const prevHex = getHomepageSurfaceBgHex(assigned[i - 1]!.tone)
      const currHex = getHomepageSurfaceBgHex(assigned[i]!.tone)
      expect(
        currHex,
        `Adjacent sections ${assigned[i - 1]!.key} (${prevHex}) and ${assigned[i]!.key} (${currHex}) must not share a background`,
      ).not.toBe(prevHex)
    }
  })

  it('guarantees zero adjacent duplicate backgrounds across all 128 enabled/disabled subsets of CMS homepage slots', () => {
    const optionalSlots: HomepageSectionThemeInput[] = [
      { key: 'home.hot_trend', kind: 'hot_trend' },
      { key: 'home.courses', kind: 'courses' },
      { key: 'home.schedule', kind: 'schedule' },
      { key: 'home.projects', kind: 'projects' },
      { key: 'home.student_stories', kind: 'student_stories' },
      { key: 'home.why_bay', kind: 'why_bay' },
      { key: 'home.community', kind: 'community' },
    ]

    const totalMasks = 1 << optionalSlots.length
    for (let mask = 0; mask < totalMasks; mask += 1) {
      const subset: HomepageSectionThemeInput[] = [
        { key: 'home.hero', kind: 'hero' },
        { key: 'trust-strip', kind: 'trust_strip' },
      ]
      for (let bit = 0; bit < optionalSlots.length; bit += 1) {
        if ((mask & (1 << bit)) !== 0) {
          subset.push(optionalSlots[bit]!)
        }
      }
      subset.push({ key: 'home.closing_cta', kind: 'closing_cta' })

      const assigned = assignHomepageSectionThemes(subset)
      expect(assigned).toHaveLength(subset.length)

      // Hero is always #000000 dark; closing CTA is always #E9E9E9 light
      expect(assigned[0]?.tone).toBe('dark')
      expect(assigned[assigned.length - 1]?.tone).toBe('light')

      // Projects (when present) is always dark
      const projectsEntry = assigned.find((entry) => entry.kind === 'projects')
      if (projectsEntry) {
        expect(['dark', 'dark-alt']).toContain(projectsEntry.tone)
      }

      // Schedule (when present) is always light
      const scheduleEntry = assigned.find((entry) => entry.kind === 'schedule')
      if (scheduleEntry) {
        expect(['light', 'light-alt']).toContain(scheduleEntry.tone)
      }

      for (let i = 1; i < assigned.length; i += 1) {
        const prevHex = getHomepageSurfaceBgHex(assigned[i - 1]!.tone)
        const currHex = getHomepageSurfaceBgHex(assigned[i]!.tone)
        expect(
          currHex,
          `Mask ${mask}: adjacent sections ${assigned[i - 1]!.key} and ${assigned[i]!.key} shared ${currHex}`,
        ).not.toBe(prevHex)
      }
    }
  })

  it('verifies UI-02 homepage card, mono label, and schedule pill color pairs achieve WCAG AA (>= 4.5:1)', () => {
    const ui02Pairs: Array<{ label: string; fg: string; bg: string }> = [
      // Dark section & card (#000000 / #0A0A0A)
      {
        label: 'white text on dark-alt #0A0A0A',
        fg: '#FFFFFF',
        bg: HOMEPAGE_SURFACE_HEX['dark-alt'],
      },
      {
        label: 'muted #A3A3A3 on dark-alt #0A0A0A',
        fg: '#A3A3A3',
        bg: HOMEPAGE_SURFACE_HEX['dark-alt'],
      },
      {
        label: 'orange accent label #FF7A45 on dark card #0A0A0A',
        fg: '#FF7A45',
        bg: HOMEPAGE_SURFACE_HEX['dark-alt'],
      },
      {
        label: 'pure orange #FF4800 on dark card #0A0A0A',
        fg: '#FF4800',
        bg: HOMEPAGE_SURFACE_HEX['dark-alt'],
      },
      // Light section #E9E9E9 & white card #FFFFFF
      {
        label: 'black label #111111 on light section #E9E9E9',
        fg: '#111111',
        bg: HOMEPAGE_SURFACE_HEX.light,
      },
      {
        label: 'black label #111111 on white card #FFFFFF',
        fg: '#111111',
        bg: HOMEPAGE_SURFACE_HEX['light-alt'],
      },
      // Schedule pills on white/light surface
      { label: 'schedule almost_full pill (#000 on #FF4800)', fg: '#000000', bg: '#FF4800' },
      { label: 'schedule enrolling pill (#111 on #FFFFFF)', fg: '#111111', bg: '#FFFFFF' },
      { label: 'schedule full pill (#262626 on #E5E5E5)', fg: '#262626', bg: '#E5E5E5' },
    ]

    for (const pair of ui02Pairs) {
      const ratio = computeContrastRatio(pair.fg, pair.bg)
      expect(
        ratio,
        `Expected ${pair.label} (${pair.fg} on ${pair.bg}) >= ${WCAG_AA_NORMAL_TEXT_RATIO}:1, got ${ratio.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(WCAG_AA_NORMAL_TEXT_RATIO)
    }
  })
})
