import { type BayWorldMapLabelSide, normalizeZoneCode } from '@/lib/bay-world'

export interface BayWorldZonePreset {
  zoneCode: string
  distanceM: number
  headingDeg: number
  mapLabelSide: BayWorldMapLabelSide
  matchLabels: readonly string[]
  matchPaths: readonly string[]
  matchFeatureFlag?: 'store'
}

export const DEFAULT_BAY_WORLD_ZONE_PRESETS: readonly BayWorldZonePreset[] = [
  {
    zoneCode: 'TRAINING ZONE',
    distanceM: 450,
    headingDeg: 315,
    mapLabelSide: 'right',
    matchLabels: ['khóa học', 'khoa hoc'],
    matchPaths: ['/courses', '/courses/'],
  },
  {
    zoneCode: 'MISSION FIELD',
    distanceM: 650,
    headingDeg: 40,
    mapLabelSide: 'right',
    matchLabels: ['dự án thực tế', 'du an thuc te', 'dự án', 'du an'],
    matchPaths: ['/projects', '/projects/'],
  },
  {
    zoneCode: 'PILOT NETWORK',
    distanceM: 800,
    headingDeg: 110,
    mapLabelSide: 'right',
    matchLabels: ['cộng đồng', 'cong dong'],
    matchPaths: ['/community', '/community/', '/blog', '/blog/'],
  },
  {
    zoneCode: 'ORIGIN POINT',
    distanceM: 250,
    headingDeg: 170,
    mapLabelSide: 'right',
    matchLabels: ['giới thiệu', 'gioi thieu', 'về bay', 've bay'],
    matchPaths: ['/about', '/about/', '/p/gioi-thieu', '/p/gioi-thieu/'],
  },
  {
    zoneCode: 'CONTROL TOWER',
    distanceM: 1200,
    headingDeg: 220,
    mapLabelSide: 'right',
    matchLabels: ['liên hệ', 'lien he'],
    matchPaths: ['/contact', '/contact/'],
  },
  {
    zoneCode: 'EQUIPMENT HANGAR',
    distanceM: 1000,
    headingDeg: 270,
    mapLabelSide: 'right',
    matchLabels: ['bay store', 'store', 'cửa hàng'],
    matchPaths: ['/store', '/store/'],
    matchFeatureFlag: 'store',
  },
] as const

interface SeedHeaderItemLike {
  label?: string | null
  url?: string | null
  featureFlag?: string | null
  zoneCode?: string | null
  distanceM?: number | null
  headingDeg?: number | null
  mapLabelSide?: BayWorldMapLabelSide | null
  [key: string]: unknown
}

function findMatchingPreset(item: SeedHeaderItemLike): BayWorldZonePreset | null {
  const normalizedLabel = typeof item.label === 'string' ? item.label.trim().toLowerCase() : ''
  const normalizedUrl =
    typeof item.url === 'string' ? (item.url.trim().split(/[?#]/)[0]?.toLowerCase() ?? '') : ''

  for (const preset of DEFAULT_BAY_WORLD_ZONE_PRESETS) {
    if (normalizedLabel && preset.matchLabels.includes(normalizedLabel)) {
      return preset
    }
    if (normalizedUrl && preset.matchPaths.includes(normalizedUrl)) {
      return preset
    }
    if (preset.matchFeatureFlag && item.featureFlag === preset.matchFeatureFlag) {
      return preset
    }
  }
  return null
}

/**
 * Fills default NAV-01 BAY World zone presets ONLY on header items where zone fields
 * are currently empty. Never overwrites any item where an admin has already entered
 * a `zoneCode`, `distanceM`, or `headingDeg`, and skips presets whose `zoneCode` is
 * already claimed by another menu item.
 */
export function applyDefaultBayWorldZones<T extends SeedHeaderItemLike>(
  header: readonly T[],
): { header: T[]; changed: boolean } {
  const claimedZoneCodes = new Set<string>()
  for (const item of header) {
    const code = normalizeZoneCode(item.zoneCode)
    if (code) {
      claimedZoneCodes.add(code)
    }
  }

  let changed = false
  const nextHeader = header.map((item) => {
    const hasExistingZone =
      normalizeZoneCode(item.zoneCode) !== null ||
      (typeof item.distanceM === 'number' && Number.isFinite(item.distanceM)) ||
      (typeof item.headingDeg === 'number' && Number.isFinite(item.headingDeg))

    if (hasExistingZone) {
      return item
    }

    const preset = findMatchingPreset(item)
    if (!preset || claimedZoneCodes.has(preset.zoneCode)) {
      return item
    }

    claimedZoneCodes.add(preset.zoneCode)
    changed = true
    return {
      ...item,
      zoneCode: preset.zoneCode,
      distanceM: preset.distanceM,
      headingDeg: preset.headingDeg,
      mapLabelSide: item.mapLabelSide ?? preset.mapLabelSide,
    }
  })

  return { header: nextHeader, changed }
}
