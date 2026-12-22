import {
  isSafeNavigationUrl,
  type NavContentTarget,
  type NavigationFeatureFlag,
  type NavigationFeatures,
  type NavigationLinkType,
  type NavPageTarget,
  type NavTermTarget,
} from '@/domain/navigation/resolve'
import {
  buildContentPath,
  isUrlCollectionSlug,
  normalizePublicInternalHref,
} from '@/domain/redirects'

export const BAY_WORLD_HOME_LABEL_DEFAULT = 'HOMEPOINT'
export const BAY_WORLD_ZONE_CODE_MAX_LENGTH = 24
export const BAY_WORLD_DISTANCE_MIN_M = 50
export const BAY_WORLD_DISTANCE_MAX_M = 5000
export const BAY_WORLD_DISTANCE_STEP_M = 50
export const BAY_WORLD_HEADING_MIN_DEG = 0
export const BAY_WORLD_HEADING_MAX_DEG = 359

export const BAY_WORLD_MAP_VIEWBOX = {
  width: 400,
  height: 300,
  homeX: 200,
  homeY: 150,
} as const

export const BAY_WORLD_MAP_SCALE = 130 / 1500

export const BAY_WORLD_MAP_LABEL_SIDES = ['right', 'left', 'below'] as const
export type BayWorldMapLabelSide = (typeof BAY_WORLD_MAP_LABEL_SIDES)[number]

export const CARDINAL_DIRECTIONS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
export type CardinalDirection = (typeof CARDINAL_DIRECTIONS)[number]

export interface BayWorldConfig {
  enabled: boolean
  homeLabel: string
}

export const DEFAULT_BAY_WORLD_CONFIG: BayWorldConfig = {
  enabled: false,
  homeLabel: BAY_WORLD_HOME_LABEL_DEFAULT,
}

export interface BayWorldPoint {
  x: number
  y: number
}

export interface BayWorldZone {
  itemId?: string
  zoneCode: string
  label: string
  href: string
  distanceM: number
  headingDeg: number
  cardinal: CardinalDirection
  mapLabelSide: BayWorldMapLabelSide
  point: BayWorldPoint
  isHome: boolean
}

export interface BayWorldNavItemInput {
  id?: string | null
  label?: string | null
  linkType?: NavigationLinkType | null
  visible?: boolean | null
  featureFlag?: NavigationFeatureFlag | null
  url?: string | null
  href?: string | null
  termTarget?: NavTermTarget | Record<string, unknown> | number | string | null
  contentTarget?: NavContentTarget | { relationTo?: unknown; value?: unknown } | null
  pageTarget?: NavPageTarget | Record<string, unknown> | number | string | null
  zoneCode?: string | null
  distanceM?: number | null
  headingDeg?: number | null
  mapLabelSide?: BayWorldMapLabelSide | string | null
}

export interface BayWorldNavigationInput {
  bayWorld?: {
    enabled?: boolean | null
    homeLabel?: string | null
  } | null
  header?: readonly BayWorldNavItemInput[] | null
}

export interface BayWorldValidationIssue {
  path: string
  message: string
}

function roundTo1Decimal(value: number): number {
  const rounded = Math.round(value * 10) / 10
  return rounded === 0 ? 0 : rounded
}

/**
 * Formats distance in meters for compact HUD telemetry chips:
 * - < 1000m -> integer meters (e.g. 0 -> "0m", 450 -> "450m")
 * - >= 1000m -> kilometers with trailing zeros stripped (e.g. 1000 -> "1km", 1200 -> "1.2km", 1250 -> "1.25km")
 */
export function formatDistance(m: number): string {
  if (!Number.isFinite(m) || m <= 0) {
    return '0m'
  }
  const meters = Math.round(m)
  if (meters < 1000) {
    return `${meters}m`
  }
  const km = Number((meters / 1000).toFixed(2))
  return `${km}km`
}

/**
 * Maps any heading angle (degrees, including negative and >= 360) to one of 8 compass sectors
 * rounded to the nearest 45° increment.
 */
export function cardinal(deg: number): CardinalDirection {
  if (!Number.isFinite(deg)) {
    return 'N'
  }
  const normalized = ((deg % 360) + 360) % 360
  const index = Math.round(normalized / 45) % CARDINAL_DIRECTIONS.length
  return CARDINAL_DIRECTIONS[index] ?? 'N'
}

/**
 * Projects polar coordinates (distanceM, headingDeg) onto the 400×300 BAY World radar viewBox
 * with Homepoint at (200, 150) and K = 130/1500, rounded to 1 decimal place.
 */
export function mapPoint(distanceM: number, headingDeg: number): BayWorldPoint {
  const safeDistance = Number.isFinite(distanceM) && distanceM > 0 ? distanceM : 0
  const safeHeading = Number.isFinite(headingDeg) ? headingDeg : 0
  const rad = (safeHeading * Math.PI) / 180
  const x = BAY_WORLD_MAP_VIEWBOX.homeX + safeDistance * BAY_WORLD_MAP_SCALE * Math.sin(rad)
  const y = BAY_WORLD_MAP_VIEWBOX.homeY - safeDistance * BAY_WORLD_MAP_SCALE * Math.cos(rad)
  return {
    x: roundTo1Decimal(x),
    y: roundTo1Decimal(y),
  }
}

export function normalizeZoneCode(raw: unknown): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim().toUpperCase()
  return trimmed.length > 0 ? trimmed : null
}

export function normalizeMapLabelSide(raw: unknown): BayWorldMapLabelSide {
  if (raw === 'left' || raw === 'below' || raw === 'right') {
    return raw
  }
  return 'right'
}

export function extractBayWorldConfig(navigation: unknown): BayWorldConfig {
  if (!navigation || typeof navigation !== 'object') {
    return { ...DEFAULT_BAY_WORLD_CONFIG }
  }
  const rawBayWorld = (navigation as { bayWorld?: unknown }).bayWorld
  if (!rawBayWorld || typeof rawBayWorld !== 'object') {
    return { ...DEFAULT_BAY_WORLD_CONFIG }
  }
  const bw = rawBayWorld as { enabled?: unknown; homeLabel?: unknown }
  const homeLabel =
    typeof bw.homeLabel === 'string' && bw.homeLabel.trim().length > 0
      ? bw.homeLabel.trim()
      : BAY_WORLD_HOME_LABEL_DEFAULT
  return {
    enabled: bw.enabled === true,
    homeLabel,
  }
}

export function normalizeBayWorldPath(raw: string | null | undefined): string | null {
  if (!raw) {
    return null
  }
  const trimmed = raw.trim()
  if (
    !trimmed ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('tel:') ||
    trimmed.startsWith('mailto:') ||
    trimmed.startsWith('#')
  ) {
    return null
  }
  const withoutHash = trimmed.split('#')[0] ?? ''
  const withoutQuery = withoutHash.split('?')[0] ?? ''
  if (!withoutQuery) {
    return null
  }
  const withLeading = withoutQuery.startsWith('/') ? withoutQuery : `/${withoutQuery}`
  if (withLeading === '/') {
    return '/'
  }
  return `${withLeading.replace(/\/+$/, '')}/`
}

function resolveTermBasePath(appliesTo: readonly string[] | null | undefined): string {
  if (!appliesTo || appliesTo.length === 0) {
    return '/courses/'
  }
  if (appliesTo.includes('courses')) {
    return '/courses/'
  }
  if (appliesTo.includes('projects')) {
    return '/projects/'
  }
  if (appliesTo.includes('posts')) {
    return '/blog/'
  }
  if (appliesTo.includes('services')) {
    return '/service/'
  }
  return '/courses/'
}

function resolveZoneItemHref(item: BayWorldNavItemInput): string | null {
  const linkType = item.linkType ?? (item.url || item.href ? 'url' : null)
  switch (linkType) {
    case 'term': {
      const target = item.termTarget
      if (!target || typeof target !== 'object') {
        return null
      }
      const term = target as Record<string, unknown>
      const slug = typeof term.slug === 'string' ? term.slug.trim() : ''
      if (!slug || term.visible === false) {
        return null
      }
      if ('vocabularyKey' in term) {
        const vocabKey = typeof term.vocabularyKey === 'string' ? term.vocabularyKey.trim() : ''
        if (!vocabKey || term.vocabularyVisible === false) {
          return null
        }
        const base = (
          typeof term.basePath === 'string' && term.basePath.trim()
            ? term.basePath.trim()
            : '/courses/'
        ).replace(/\/?$/, '/')
        return `${base}?${encodeURIComponent(vocabKey)}=${encodeURIComponent(slug)}`
      }
      const vocab =
        term.vocabulary && typeof term.vocabulary === 'object'
          ? (term.vocabulary as Record<string, unknown>)
          : null
      const vocabKey = typeof vocab?.key === 'string' ? vocab.key.trim() : ''
      if (!vocabKey || vocab?.visible === false) {
        return null
      }
      const base = resolveTermBasePath(
        Array.isArray(vocab?.appliesTo) ? (vocab.appliesTo as string[]) : undefined,
      )
      return `${base}?${encodeURIComponent(vocabKey)}=${encodeURIComponent(slug)}`
    }

    case 'content': {
      const target = item.contentTarget
      if (!target || typeof target !== 'object') {
        return null
      }
      if ('slug' in target && 'relationTo' in target) {
        const t = target as NavContentTarget
        if (t.status !== 'published' || !t.slug?.trim() || !isUrlCollectionSlug(t.relationTo)) {
          return null
        }
        return buildContentPath(t.relationTo, t.slug)
      }
      const poly = target as { relationTo?: unknown; value?: unknown }
      if (
        typeof poly.relationTo === 'string' &&
        isUrlCollectionSlug(poly.relationTo) &&
        poly.value &&
        typeof poly.value === 'object'
      ) {
        const doc = poly.value as Record<string, unknown>
        const slug = typeof doc.slug === 'string' ? doc.slug.trim() : ''
        if (doc._status !== 'published' || !slug) {
          return null
        }
        return buildContentPath(poly.relationTo, slug)
      }
      return null
    }

    case 'page': {
      const target = item.pageTarget
      if (!target || typeof target !== 'object') {
        return null
      }
      const page = target as Record<string, unknown>
      const slug = typeof page.slug === 'string' ? page.slug.trim() : ''
      const status = 'status' in page ? page.status : page._status
      if (status !== 'published' || !slug) {
        return null
      }
      return buildContentPath('pages', slug)
    }

    case 'url': {
      const rawUrl =
        typeof item.url === 'string' ? item.url : typeof item.href === 'string' ? item.href : ''
      if (!isSafeNavigationUrl(rawUrl)) {
        return null
      }
      return normalizePublicInternalHref(rawUrl.trim())
    }

    default:
      return null
  }
}

function isFeatureAllowed(
  flag: NavigationFeatureFlag | null | undefined,
  featureFlags: Partial<NavigationFeatures>,
): boolean {
  if (!flag) {
    return true
  }
  return featureFlags[flag] === true
}

/**
 * Builds the ordered list of active BAY World zones from level-1 visible header menu items
 * that have a `zoneCode` and pass active feature flags.
 * The first entry is ALWAYS HOMEPOINT (`href: "/"`, `distanceM: 0`).
 */
export function buildZones(
  navigation: BayWorldNavigationInput | null | undefined,
  featureFlags?: Partial<NavigationFeatures> | null,
): BayWorldZone[] {
  const config = extractBayWorldConfig(navigation)
  const flags: Partial<NavigationFeatures> = featureFlags ?? {}

  const zones: BayWorldZone[] = [
    {
      zoneCode: config.homeLabel,
      label: config.homeLabel,
      href: '/',
      distanceM: 0,
      headingDeg: 0,
      cardinal: cardinal(0),
      mapLabelSide: 'right',
      point: mapPoint(0, 0),
      isHome: true,
    },
  ]

  const seenCodes = new Set<string>()
  const headerItems = Array.isArray(navigation?.header) ? navigation.header : []

  for (const item of headerItems) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const label = typeof item.label === 'string' ? item.label.trim() : ''
    if (!label || item.visible === false) {
      continue
    }
    if (!isFeatureAllowed(item.featureFlag, flags)) {
      continue
    }
    const zoneCode = normalizeZoneCode(item.zoneCode)
    if (!zoneCode || seenCodes.has(zoneCode)) {
      continue
    }
    if (
      typeof item.distanceM !== 'number' ||
      !Number.isFinite(item.distanceM) ||
      typeof item.headingDeg !== 'number' ||
      !Number.isFinite(item.headingDeg)
    ) {
      continue
    }

    const href = resolveZoneItemHref(item)
    if (!href) {
      continue
    }

    seenCodes.add(zoneCode)
    zones.push({
      ...(typeof item.id === 'string' && item.id.trim().length > 0 ? { itemId: item.id } : {}),
      zoneCode,
      label,
      href,
      distanceM: item.distanceM,
      headingDeg: item.headingDeg,
      cardinal: cardinal(item.headingDeg),
      mapLabelSide: normalizeMapLabelSide(item.mapLabelSide),
      point: mapPoint(item.distanceM, item.headingDeg),
      isHome: false,
    })
  }

  return zones
}

/**
 * Matches a pathname against active BAY World zones by longest path prefix:
 * - `"/"` matches HOMEPOINT
 * - `"/courses/fpv-co-ban/"` matches `"/courses/"` (TRAINING ZONE)
 * - Unmatched paths return `null` (never fall back to HOMEPOINT)
 */
export function zoneForPath(
  pathname: string | null | undefined,
  zones: readonly BayWorldZone[],
): BayWorldZone | null {
  const current = normalizeBayWorldPath(pathname)
  if (!current || zones.length === 0) {
    return null
  }

  if (current === '/') {
    const home = zones.find((z) => z.isHome && normalizeBayWorldPath(z.href) === '/')
    if (home) {
      return home
    }
    return zones.find((z) => normalizeBayWorldPath(z.href) === '/') ?? null
  }

  let bestZone: BayWorldZone | null = null
  let bestLen = -1

  for (const zone of zones) {
    if (zone.isHome) {
      continue
    }
    const zonePath = normalizeBayWorldPath(zone.href)
    if (!zonePath || zonePath === '/') {
      continue
    }
    if (current === zonePath || current.startsWith(zonePath)) {
      if (zonePath.length > bestLen) {
        bestLen = zonePath.length
        bestZone = zone
      }
    }
  }

  return bestZone
}

/**
 * Finds the matching non-home BAY World zone for a resolved level-1 header menu item.
 */
export function findZoneForNavItem(
  item: { id?: string; href: string },
  zones: readonly BayWorldZone[],
): BayWorldZone | null {
  if (zones.length === 0) {
    return null
  }
  if (item.id) {
    const byId = zones.find((z) => !z.isHome && z.itemId === item.id)
    if (byId) {
      return byId
    }
  }
  const itemHref = item.href.trim()
  const byExactHref = zones.find((z) => !z.isHome && z.href.trim() === itemHref)
  if (byExactHref) {
    return byExactHref
  }
  const itemPath = normalizeBayWorldPath(itemHref)
  if (!itemPath || itemPath === '/') {
    return null
  }
  return zones.find((z) => !z.isHome && normalizeBayWorldPath(z.href) === itemPath) ?? null
}

function formatZoneNameForSpeech(code: string): string {
  return code
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}

/**
 * Builds the Vietnamese screen-reader `aria-label` for the header distance chip,
 * e.g. `"Khoảng cách từ Homepoint: 450 mét, khu vực Training Zone"`.
 */
export function buildZoneAriaLabel(
  zone: BayWorldZone,
  homeLabel: string = BAY_WORLD_HOME_LABEL_DEFAULT,
): string {
  const homeDisplay = formatZoneNameForSpeech(homeLabel.trim() || BAY_WORLD_HOME_LABEL_DEFAULT)
  const zoneDisplay = formatZoneNameForSpeech(zone.zoneCode)
  const meters = Math.max(0, Math.round(zone.distanceM))
  return `Khoảng cách từ ${homeDisplay}: ${meters} mét, khu vực ${zoneDisplay}`
}

/**
 * Normalizes and validates level-1 header BAY World zone fields in-place for Payload hooks.
 * Rules:
 * - `zoneCode` auto-uppercased, trimmed, max 24 chars, blank -> null
 * - When `zoneCode` is present: `distanceM` (50–5000) and `headingDeg` (0–359) are required
 * - `zoneCode` must be unique across all header items (case-insensitive)
 */
export function normalizeAndValidateHeaderZones(
  header: unknown,
  errors: BayWorldValidationIssue[],
): void {
  if (!Array.isArray(header)) {
    return
  }

  const seenZoneCodes = new Map<string, number>()

  for (let index = 0; index < header.length; index += 1) {
    const raw = header[index]
    if (!raw || typeof raw !== 'object') {
      continue
    }
    const item = raw as Record<string, unknown>
    const itemPath = `header.${index}`

    if (typeof item.zoneCode === 'string') {
      const normalized = item.zoneCode.trim().toUpperCase()
      item.zoneCode = normalized.length > 0 ? normalized : null
    } else if (item.zoneCode === undefined) {
      // Leave untouched when omitted
    } else if (item.zoneCode !== null) {
      item.zoneCode = null
    }

    const zoneCode = typeof item.zoneCode === 'string' ? item.zoneCode : null

    if (zoneCode) {
      if (zoneCode.length > BAY_WORLD_ZONE_CODE_MAX_LENGTH) {
        errors.push({
          path: `${itemPath}.zoneCode`,
          message: `Mã khu vực BAY World tối đa ${BAY_WORLD_ZONE_CODE_MAX_LENGTH} ký tự.`,
        })
      } else if (seenZoneCodes.has(zoneCode)) {
        errors.push({
          path: `${itemPath}.zoneCode`,
          message: `Mã khu vực "${zoneCode}" bị trùng với mục menu khác.`,
        })
      } else {
        seenZoneCodes.set(zoneCode, index)
      }

      if (typeof item.distanceM !== 'number' || !Number.isFinite(item.distanceM)) {
        errors.push({
          path: `${itemPath}.distanceM`,
          message: `Vui lòng nhập khoảng cách D (${BAY_WORLD_DISTANCE_MIN_M}–${BAY_WORLD_DISTANCE_MAX_M} m) khi đã đặt mã khu vực.`,
        })
      }
      if (typeof item.headingDeg !== 'number' || !Number.isFinite(item.headingDeg)) {
        errors.push({
          path: `${itemPath}.headingDeg`,
          message: `Vui lòng nhập hướng (${BAY_WORLD_HEADING_MIN_DEG}–${BAY_WORLD_HEADING_MAX_DEG}°) khi đã đặt mã khu vực.`,
        })
      }
    }

    if (item.distanceM !== null && item.distanceM !== undefined && item.distanceM !== '') {
      if (
        typeof item.distanceM !== 'number' ||
        !Number.isFinite(item.distanceM) ||
        item.distanceM < BAY_WORLD_DISTANCE_MIN_M ||
        item.distanceM > BAY_WORLD_DISTANCE_MAX_M
      ) {
        errors.push({
          path: `${itemPath}.distanceM`,
          message: `Khoảng cách D phải nằm trong khoảng ${BAY_WORLD_DISTANCE_MIN_M}–${BAY_WORLD_DISTANCE_MAX_M} m.`,
        })
      }
    }

    if (item.headingDeg !== null && item.headingDeg !== undefined && item.headingDeg !== '') {
      if (
        typeof item.headingDeg !== 'number' ||
        !Number.isFinite(item.headingDeg) ||
        item.headingDeg < BAY_WORLD_HEADING_MIN_DEG ||
        item.headingDeg > BAY_WORLD_HEADING_MAX_DEG
      ) {
        errors.push({
          path: `${itemPath}.headingDeg`,
          message: `Hướng phải nằm trong khoảng ${BAY_WORLD_HEADING_MIN_DEG}–${BAY_WORLD_HEADING_MAX_DEG}°.`,
        })
      }
    }

    if (
      item.mapLabelSide !== null &&
      item.mapLabelSide !== undefined &&
      item.mapLabelSide !== '' &&
      item.mapLabelSide !== 'right' &&
      item.mapLabelSide !== 'left' &&
      item.mapLabelSide !== 'below'
    ) {
      errors.push({
        path: `${itemPath}.mapLabelSide`,
        message: 'Vị trí nhãn bản đồ chỉ chấp nhận: right, left hoặc below.',
      })
    }
  }
}
