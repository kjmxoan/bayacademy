export type HomepageSurfaceTone = 'dark' | 'dark-alt' | 'light' | 'light-alt'

export type HomepageSectionKind =
  | 'hero'
  | 'trust_strip'
  | 'hot_trend'
  | 'courses'
  | 'schedule'
  | 'projects'
  | 'student_stories'
  | 'why_bay'
  | 'community'
  | 'closing_cta'

export interface HomepageSectionThemeInput {
  key: string
  kind: HomepageSectionKind
}

export interface AssignedHomepageSectionTheme extends HomepageSectionThemeInput {
  tone: HomepageSurfaceTone
}

export const HOMEPAGE_SURFACE_HEX: Record<HomepageSurfaceTone, string> = {
  dark: '#000000',
  'dark-alt': '#0A0A0A',
  light: '#E9E9E9',
  'light-alt': '#FFFFFF',
}

export function getHomepageSurfaceBgHex(tone: HomepageSurfaceTone): string {
  return HOMEPAGE_SURFACE_HEX[tone]
}

export function isDarkHomepageSurface(tone: HomepageSurfaceTone): boolean {
  return tone === 'dark' || tone === 'dark-alt'
}

export function getHomepageSectionSurfaceClass(tone: HomepageSurfaceTone): string {
  switch (tone) {
    case 'dark':
      return 'bay-section-dark'
    case 'dark-alt':
      return 'bay-section-dark-alt'
    case 'light':
      return 'bay-section-light'
    case 'light-alt':
      return 'bay-section-light-alt'
  }
}

export function getHomepageSectionThemeProps(tone: HomepageSurfaceTone): {
  'data-theme'?: 'dark'
  'data-surface-tone': HomepageSurfaceTone
} {
  return {
    ...(isDarkHomepageSurface(tone) ? { 'data-theme': 'dark' as const } : {}),
    'data-surface-tone': tone,
  }
}

const ALLOWED_TONES_BY_KIND: Record<HomepageSectionKind, readonly HomepageSurfaceTone[]> = {
  hero: ['dark'],
  trust_strip: ['dark-alt'],
  hot_trend: ['light', 'dark', 'dark-alt'],
  courses: ['dark', 'light', 'dark-alt'],
  schedule: ['light', 'light-alt'],
  projects: ['dark', 'dark-alt'],
  student_stories: ['light', 'dark', 'dark-alt'],
  why_bay: ['dark', 'light', 'dark-alt'],
  community: ['dark', 'light', 'dark-alt'],
  closing_cta: ['light'],
}

const NODE_COST: Record<HomepageSurfaceTone, number> = {
  dark: 0,
  light: 0,
  'dark-alt': 2,
  'light-alt': 100,
}

function transitionCost(prev: HomepageSurfaceTone, curr: HomepageSurfaceTone): number {
  if (prev === curr) {
    return Number.POSITIVE_INFINITY
  }
  const prevDark = isDarkHomepageSurface(prev)
  const currDark = isDarkHomepageSurface(curr)
  return prevDark === currDark ? 10 : 0
}

/**
 * Dynamically assigns BAY Return Home alternating surface tones (`#000000`, `#0A0A0A`, `#E9E9E9`,
 * with `#FFFFFF` emergency fallback only when two pinned-light sections become adjacent) across
 * the currently visible homepage sections so no two consecutive sections share a background color.
 */
export function assignHomepageSectionThemes(
  sections: readonly HomepageSectionThemeInput[],
): AssignedHomepageSectionTheme[] {
  if (sections.length === 0) {
    return []
  }

  const dp: Array<Map<HomepageSurfaceTone, { cost: number; prev: HomepageSurfaceTone | null }>> = []

  const first = sections[0]!
  const firstMap = new Map<
    HomepageSurfaceTone,
    { cost: number; prev: HomepageSurfaceTone | null }
  >()
  for (const tone of ALLOWED_TONES_BY_KIND[first.kind]) {
    firstMap.set(tone, { cost: NODE_COST[tone], prev: null })
  }
  dp.push(firstMap)

  for (let i = 1; i < sections.length; i += 1) {
    const section = sections[i]!
    const prevMap = dp[i - 1]!
    const currMap = new Map<
      HomepageSurfaceTone,
      { cost: number; prev: HomepageSurfaceTone | null }
    >()

    for (const currTone of ALLOWED_TONES_BY_KIND[section.kind]) {
      let bestCost = Number.POSITIVE_INFINITY
      let bestPrev: HomepageSurfaceTone | null = null

      for (const [prevTone, prevEntry] of prevMap.entries()) {
        if (!Number.isFinite(prevEntry.cost)) {
          continue
        }
        const candidateCost =
          prevEntry.cost + transitionCost(prevTone, currTone) + NODE_COST[currTone]
        if (candidateCost < bestCost) {
          bestCost = candidateCost
          bestPrev = prevTone
        }
      }

      if (bestPrev !== null) {
        currMap.set(currTone, { cost: bestCost, prev: bestPrev })
      }
    }

    dp.push(currMap)
  }

  const lastMap = dp[dp.length - 1]!
  let bestEndTone: HomepageSurfaceTone | null = null
  let bestEndCost = Number.POSITIVE_INFINITY
  for (const [tone, entry] of lastMap.entries()) {
    if (entry.cost < bestEndCost) {
      bestEndCost = entry.cost
      bestEndTone = tone
    }
  }

  const chosenTones = new Array<HomepageSurfaceTone>(sections.length)
  let cursor = bestEndTone ?? ALLOWED_TONES_BY_KIND[sections[sections.length - 1]!.kind][0]!

  for (let i = sections.length - 1; i >= 0; i -= 1) {
    chosenTones[i] = cursor
    const prevTone = dp[i]?.get(cursor)?.prev ?? null
    if (prevTone) {
      cursor = prevTone
    }
  }

  return sections.map((section, index) => ({
    ...section,
    tone: chosenTones[index]!,
  }))
}
