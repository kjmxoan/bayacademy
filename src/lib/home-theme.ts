export type HomepageSurfaceTone = 'dark' | 'dark-alt' | 'light' | 'light-alt'

export type HomepageSurfaceGroup = 'dark' | 'light'

export type HomepageSectionKind =
  | 'hero'
  | 'trust_strip'
  | 'campaign'
  | 'hot_trend'
  | 'courses'
  | 'explore'
  | 'schedule'
  | 'projects'
  | 'student_stories'
  | 'proof'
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

/**
 * Classifies surface tone into its contrast polarity group:
 * `dark` and `dark-alt` both belong to `'dark'`; `light` and `light-alt` both belong to `'light'`.
 */
export function getHomepageSurfaceGroup(tone: HomepageSurfaceTone): HomepageSurfaceGroup {
  return isDarkHomepageSurface(tone) ? 'dark' : 'light'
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

function resolveToneForGroup(
  kind: HomepageSectionKind,
  group: HomepageSurfaceGroup,
): HomepageSurfaceTone {
  if (group === 'light') {
    return 'light'
  }
  if (kind === 'closing_cta' || kind === 'trust_strip') {
    return 'dark-alt'
  }
  return 'dark'
}

function resolveInitialGroup(kind: HomepageSectionKind): HomepageSurfaceGroup {
  if (kind === 'hero' || kind === 'trust_strip' || kind === 'projects') {
    return 'dark'
  }
  if (kind === 'schedule') {
    return 'light'
  }
  return 'dark'
}

/**
 * Dynamically assigns BAY Return Home surface tones across the currently enabled homepage
 * sections so no two consecutive sections EVER share the same polarity group (`dark`/`dark-alt`
 * count as dark; `light`/`light-alt` count as light).
 *
 * Colors are computed purely from the live enabled section sequence — never fixed by slot
 * position — so toggling any block off/on in Admin immediately preserves strict dark ↔ light
 * alternation across all remaining blocks (including `student_stories` and `closing_cta`).
 */
export function assignHomepageSectionThemes(
  sections: readonly HomepageSectionThemeInput[],
): AssignedHomepageSectionTheme[] {
  if (sections.length === 0) {
    return []
  }

  const assigned: AssignedHomepageSectionTheme[] = []
  let currentGroup = resolveInitialGroup(sections[0]!.kind)

  for (let i = 0; i < sections.length; i += 1) {
    const section = sections[i]!
    if (i > 0) {
      currentGroup = currentGroup === 'dark' ? 'light' : 'dark'
    }
    assigned.push({
      ...section,
      tone: resolveToneForGroup(section.kind, currentGroup),
    })
  }

  return assigned
}
