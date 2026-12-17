import { describe, expect, it } from 'vitest'

import { computeContrastRatio, WCAG_AA_NORMAL_TEXT_RATIO } from '@/lib/design-tokens'
import {
  assignHomepageSectionThemes,
  getHomepageSurfaceGroup,
  HOMEPAGE_SURFACE_HEX,
  type HomepageSectionThemeInput,
} from '@/lib/home-theme'

const DEFAULT_HOME_SECTIONS: HomepageSectionThemeInput[] = [
  { key: 'home.hero', kind: 'hero' },
  { key: 'home.hot_trend', kind: 'hot_trend' },
  { key: 'home.courses', kind: 'courses' },
  { key: 'home.schedule', kind: 'schedule' },
  { key: 'home.projects', kind: 'projects' },
  { key: 'home.student_stories', kind: 'student_stories' },
  { key: 'home.why_bay', kind: 'why_bay' },
  { key: 'home.community', kind: 'community' },
  { key: 'home.closing_cta', kind: 'closing_cta' },
]

describe('UI-02 — Homepage strict dynamic dark/light alternating surface solver & contrast guarantees', () => {
  it('assigns strict dark/light group alternation on default seeded order (Hero dark, Schedule light, Projects dark, StudentStories light, ClosingCta dark-alt)', () => {
    const assigned = assignHomepageSectionThemes(DEFAULT_HOME_SECTIONS)

    expect(assigned).toHaveLength(DEFAULT_HOME_SECTIONS.length)

    const byKey = new Map(assigned.map((entry) => [entry.key, entry]))
    expect(byKey.get('home.hero')?.tone).toBe('dark')
    expect(byKey.get('home.hot_trend')?.tone).toBe('light')
    expect(byKey.get('home.courses')?.tone).toBe('dark')
    expect(byKey.get('home.schedule')?.tone).toBe('light')
    expect(byKey.get('home.projects')?.tone).toBe('dark')
    expect(byKey.get('home.student_stories')?.tone).toBe('light')
    expect(byKey.get('home.why_bay')?.tone).toBe('dark')
    expect(byKey.get('home.community')?.tone).toBe('light')
    expect(byKey.get('home.closing_cta')?.tone).toBe('dark-alt')

    for (let i = 1; i < assigned.length; i += 1) {
      const prevGroup = getHomepageSurfaceGroup(assigned[i - 1]!.tone)
      const currGroup = getHomepageSurfaceGroup(assigned[i]!.tone)
      expect(
        currGroup,
        `Adjacent sections ${assigned[i - 1]!.key} (${assigned[i - 1]!.tone}) and ${assigned[i]!.key} (${assigned[i]!.tone}) must not share the same ${currGroup} group`,
      ).not.toBe(prevGroup)
    }
  })

  it('recomputes strict dark/light alternation dynamically whenever each individual seeded block is disabled one by one', () => {
    const toggleableSeedSlots = [
      'home.hot_trend',
      'home.courses',
      'home.schedule',
      'home.projects',
      'home.student_stories',
      'home.why_bay',
      'home.community',
    ] as const

    for (const disabledKey of toggleableSeedSlots) {
      const remaining = DEFAULT_HOME_SECTIONS.filter((section) => section.key !== disabledKey)
      const assigned = assignHomepageSectionThemes(remaining)

      expect(assigned).toHaveLength(remaining.length)
      expect(getHomepageSurfaceGroup(assigned[0]!.tone)).toBe('dark')

      for (let i = 1; i < assigned.length; i += 1) {
        const prev = assigned[i - 1]!
        const curr = assigned[i]!
        expect(
          getHomepageSurfaceGroup(curr.tone),
          `Disabling ${disabledKey}: adjacent ${prev.key} (${prev.tone}) and ${curr.key} (${curr.tone}) shared surface group`,
        ).not.toBe(getHomepageSurfaceGroup(prev.tone))
      }
    }
  })

  it('guarantees zero adjacent same-group (dark/dark-alt or light/light-alt) sections across all 128 enabled/disabled subsets of CMS homepage slots', () => {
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
      const subset: HomepageSectionThemeInput[] = [{ key: 'home.hero', kind: 'hero' }]
      for (let bit = 0; bit < optionalSlots.length; bit += 1) {
        if ((mask & (1 << bit)) !== 0) {
          subset.push(optionalSlots[bit]!)
        }
      }
      subset.push({ key: 'home.closing_cta', kind: 'closing_cta' })

      const assigned = assignHomepageSectionThemes(subset)
      expect(assigned).toHaveLength(subset.length)
      expect(assigned[0]?.tone).toBe('dark')

      for (let i = 1; i < assigned.length; i += 1) {
        const prev = assigned[i - 1]!
        const curr = assigned[i]!
        expect(
          getHomepageSurfaceGroup(curr.tone),
          `Mask ${mask}: adjacent ${prev.key} (${prev.tone}) and ${curr.key} (${curr.tone}) shared surface group`,
        ).not.toBe(getHomepageSurfaceGroup(prev.tone))
      }
    }
  })

  it('verifies UI-02 homepage card, mono label, light student stories, and schedule pill color pairs achieve WCAG AA (>= 4.5:1)', () => {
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
        label: 'closing CTA orange button black text on dark-alt',
        fg: '#000000',
        bg: '#FF4800',
      },
      // Light section #E9E9E9 & white card #FFFFFF (including StudentStories on light)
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
      {
        label: 'muted #525252 on white card #FFFFFF',
        fg: '#525252',
        bg: HOMEPAGE_SURFACE_HEX['light-alt'],
      },
      // Schedule pills on light & dark surfaces
      { label: 'schedule almost_full pill (#000 on #FF4800)', fg: '#000000', bg: '#FF4800' },
      { label: 'schedule enrolling pill light (#111 on #FFFFFF)', fg: '#111111', bg: '#FFFFFF' },
      { label: 'schedule full pill light (#262626 on #E5E5E5)', fg: '#262626', bg: '#E5E5E5' },
      { label: 'schedule enrolling pill dark (#FFF on #0A0A0A)', fg: '#FFFFFF', bg: '#0A0A0A' },
      { label: 'schedule full pill dark (#E5E5E5 on #262626)', fg: '#E5E5E5', bg: '#262626' },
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
