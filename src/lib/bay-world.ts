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

export const BAY_WORLD_PING_EXPAND_S = 2.4
export const BAY_WORLD_PING_CYCLE_S = 3.5
export const BAY_WORLD_PING_MAX_RADIUS = 130
export const BAY_WORLD_MINIMAP_PING_CYCLE_S = 8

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

function roundTo2Decimals(value: number): number {
  const rounded = Math.round(value * 100) / 100
  return rounded === 0 ? 0 : rounded
}

export const BAY_WORLD_GRID_LINES = {
  vertical: [50, 100, 150, 200, 250, 300, 350] as const,
  horizontal: [50, 100, 150, 200, 250] as const,
} as const

export interface BayWorldRangeRing {
  distanceM: number
  radius: number
  label: string
}

export interface BayWorldContourPath {
  id: string
  level: number
  d: string
}

export interface BayWorldContourOptions {
  segments?: number
}

export interface BayWorldPercentPosition {
  leftPct: number
  topPct: number
}

export interface BayWorldShortcutEventLike {
  key: string
  ctrlKey: boolean
  metaKey: boolean
  altKey: boolean
  repeat?: boolean
  target?: EventTarget | null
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

export const BAY_WORLD_RANGE_RINGS: readonly BayWorldRangeRing[] = [500, 1000, 1500].map(
  (distanceM) => ({
    distanceM,
    radius: roundTo1Decimal(distanceM * BAY_WORLD_MAP_SCALE),
    label: formatDistance(distanceM),
  }),
)

/**
 * UI-12: Computes the CSS `--ping-delay` (in seconds) for a point on the 400×300 BAY World
 * radar map so its diamond illuminates exactly as the expanding 2.4s ping wave crosses it:
 *   delay = clamp(radius / 130, 0, 1) × 2.4s
 * Points beyond the 1.5km ring (radius > 130) are clamped to 2.4s.
 */
export function computeRadarPingDelaySec(point: BayWorldPoint): number {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    return 0
  }
  const dx = point.x - BAY_WORLD_MAP_VIEWBOX.homeX
  const dy = point.y - BAY_WORLD_MAP_VIEWBOX.homeY
  const radius = Math.hypot(dx, dy)
  const ratio = Math.min(1, Math.max(0, radius / BAY_WORLD_PING_MAX_RADIUS))
  const delay = ratio * BAY_WORLD_PING_EXPAND_S
  return Number(delay.toFixed(3))
}

/**
 * Formats the CSS custom property value for `--ping-delay` (e.g. `"0s"`, `"1.2s"`, `"2.4s"`).
 */
export function formatRadarPingDelay(point: BayWorldPoint): string {
  return `${computeRadarPingDelaySec(point)}s`
}

/**
 * Converts a point on the 400×300 BAY World viewBox into exact CSS absolute percentages
 * (`leftPct = x / 4`, `topPct = y / 3`).
 */
export function zoneButtonPositionPercent(point: BayWorldPoint): BayWorldPercentPosition {
  const safeX = Number.isFinite(point.x) ? point.x : BAY_WORLD_MAP_VIEWBOX.homeX
  const safeY = Number.isFinite(point.y) ? point.y : BAY_WORLD_MAP_VIEWBOX.homeY
  return {
    leftPct: roundTo2Decimals((safeX / BAY_WORLD_MAP_VIEWBOX.width) * 100),
    topPct: roundTo2Decimals((safeY / BAY_WORLD_MAP_VIEWBOX.height) * 100),
  }
}

interface ContourRidgeSeed {
  id: string
  cx: number
  cy: number
  phase: number
  tilt: number
  levels: ReadonlyArray<{ level: number; rx: number; ry: number; amp1: number; amp2: number }>
}

const DEFAULT_CONTOUR_RIDGES: readonly ContourRidgeSeed[] = [
  {
    id: 'nw-ridge',
    cx: 88,
    cy: 66,
    phase: 0.45,
    tilt: -0.28,
    levels: [
      { level: 3, rx: 32, ry: 21, amp1: 0.12, amp2: 0.06 },
      { level: 2, rx: 58, ry: 38, amp1: 0.14, amp2: 0.07 },
      { level: 1, rx: 88, ry: 58, amp1: 0.15, amp2: 0.08 },
    ],
  },
  {
    id: 'se-ridge',
    cx: 324,
    cy: 236,
    phase: 1.75,
    tilt: 0.34,
    levels: [
      { level: 3, rx: 30, ry: 20, amp1: 0.11, amp2: 0.06 },
      { level: 2, rx: 56, ry: 36, amp1: 0.13, amp2: 0.07 },
      { level: 1, rx: 86, ry: 56, amp1: 0.14, amp2: 0.07 },
    ],
  },
  {
    id: 'ne-knoll',
    cx: 334,
    cy: 56,
    phase: 2.6,
    tilt: -0.2,
    levels: [
      { level: 2, rx: 26, ry: 18, amp1: 0.1, amp2: 0.05 },
      { level: 1, rx: 50, ry: 34, amp1: 0.12, amp2: 0.06 },
    ],
  },
]

function buildClosedSmoothContourPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  amp1: number,
  amp2: number,
  phase: number,
  tilt: number,
  segments: number,
): string {
  const cosTilt = Math.cos(tilt)
  const sinTilt = Math.sin(tilt)
  const pts: Array<{ x: number; y: number }> = []

  for (let i = 0; i < segments; i += 1) {
    const theta = (i / segments) * Math.PI * 2
    const harmonic = 1 + amp1 * Math.sin(2 * theta + phase) + amp2 * Math.cos(3 * theta - phase)
    const lx = rx * harmonic * Math.cos(theta)
    const ly = ry * harmonic * Math.sin(theta)
    const x = cx + lx * cosTilt - ly * sinTilt
    const y = cy + lx * sinTilt + ly * cosTilt
    pts.push({ x: roundTo1Decimal(x), y: roundTo1Decimal(y) })
  }

  const last = pts[pts.length - 1]!
  const first = pts[0]!
  const startMx = roundTo1Decimal((last.x + first.x) / 2)
  const startMy = roundTo1Decimal((last.y + first.y) / 2)

  const parts: string[] = [`M ${startMx} ${startMy}`]
  for (let i = 0; i < pts.length; i += 1) {
    const curr = pts[i]!
    const next = pts[(i + 1) % pts.length]!
    const mx = roundTo1Decimal((curr.x + next.x) / 2)
    const my = roundTo1Decimal((curr.y + next.y) / 2)
    parts.push(`Q ${curr.x} ${curr.y} ${mx} ${my}`)
  }
  parts.push('Z')
  return parts.join(' ')
}

/**
 * Deterministically generates static topographic contour SVG paths for the 400×300 BAY World map.
 * Pure function: zero randomness, same input always yields identical output.
 */
export function generateBayWorldContours(options?: BayWorldContourOptions): BayWorldContourPath[] {
  const rawSegments = options?.segments ?? 36
  const segments = Math.max(12, Math.min(72, Math.round(rawSegments)))
  const contours: BayWorldContourPath[] = []

  for (const ridge of DEFAULT_CONTOUR_RIDGES) {
    for (const ring of ridge.levels) {
      contours.push({
        id: `${ridge.id}-l${ring.level}`,
        level: ring.level,
        d: buildClosedSmoothContourPath(
          ridge.cx,
          ridge.cy,
          ring.rx,
          ring.ry,
          ring.amp1,
          ring.amp2,
          ridge.phase,
          ridge.tilt,
          segments,
        ),
      })
    }
  }

  return contours
}

export const STATIC_BAY_WORLD_CONTOURS: readonly BayWorldContourPath[] = generateBayWorldContours()

const MINIMAP_HIDDEN_PREFIXES = ['/login/', '/register/', '/account/', '/dang-ky/'] as const

/**
 * Returns false on auth pages (/login, /register, /account) and course registration/detail pages
 * (/courses/<slug>/, /dang-ky/) so the floating minimap never competes with forms or CTAs.
 */
export function shouldShowBayWorldMinimap(pathname: string | null | undefined): boolean {
  const normalized = normalizeBayWorldPath(pathname)
  if (!normalized) {
    return true
  }
  for (const prefix of MINIMAP_HIDDEN_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(prefix)) {
      return false
    }
  }
  if (normalized.startsWith('/courses/') && normalized !== '/courses/') {
    return false
  }
  return true
}

function isEditableEventTarget(target: EventTarget | null | undefined): boolean {
  if (!target || typeof target !== 'object') {
    return false
  }
  const el = target as {
    tagName?: unknown
    isContentEditable?: unknown
    getAttribute?: (name: string) => string | null
    closest?: (selector: string) => unknown
  }
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : ''
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true
  }
  if (el.isContentEditable === true) {
    return true
  }
  const attr = typeof el.getAttribute === 'function' ? el.getAttribute('contenteditable') : null
  if (attr !== null && attr.toLowerCase() !== 'false') {
    return true
  }
  if (typeof el.closest === 'function') {
    if (el.closest('[contenteditable]:not([contenteditable="false"])')) {
      return true
    }
  }
  return false
}

/**
 * Pure guard for the global `M` shortcut to toggle BAY World map:
 * ignores Ctrl/Meta/Alt combos, key repeats, and any text input/textarea/select/contenteditable.
 */
export function shouldTriggerMapShortcut(event: BayWorldShortcutEventLike): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat === true) {
    return false
  }
  if (event.key !== 'm' && event.key !== 'M') {
    return false
  }
  if (isEditableEventTarget(event.target)) {
    return false
  }
  return true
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
 * Formats the Zone Hero telemetry eyebrow line above the page eyebrow,
 * e.g. `"TRAINING ZONE · D 450m · 315° NW"`.
 */
export function formatZoneHeroLabel(
  zone: Pick<BayWorldZone, 'zoneCode' | 'distanceM' | 'headingDeg'>,
): string {
  const safeDeg = Number.isFinite(zone.headingDeg) ? zone.headingDeg : 0
  const normalizedDeg = ((Math.round(safeDeg) % 360) + 360) % 360
  return `${zone.zoneCode} · D ${formatDistance(zone.distanceM)} · ${normalizedDeg}° ${cardinal(normalizedDeg)}`
}

/**
 * Determines whether the current page should render a BAY World Zone Hero:
 * - Requires `enabled === true`.
 * - Matches ONLY non-home zones whose exact normalized `href` equals the current normalized pathname
 *   (so category/listing pages match dynamically from CMS `zones` without hard-coding routes,
 *   while detail pages like `/courses/<slug>/`, homepage `/`, and unmatched routes return `null`).
 */
export function zoneForZoneHero(
  pathname: string | null | undefined,
  zones: readonly BayWorldZone[],
  enabled: boolean,
): BayWorldZone | null {
  if (!enabled || zones.length === 0) {
    return null
  }
  const current = normalizeBayWorldPath(pathname)
  if (!current || current === '/') {
    return null
  }

  for (const zone of zones) {
    if (zone.isHome) {
      continue
    }
    if (zone.href.includes('?')) {
      continue
    }
    const zonePath = normalizeBayWorldPath(zone.href)
    if (zonePath && zonePath === current) {
      return zone
    }
  }

  return null
}

export const HOMEPOINT_TOAST_SESSION_KEY = 'bay_world_homepoint_welcomed'
export const HOMEPOINT_FIRST_VISIT_DELAY_MS = 700
export const HOMEPOINT_FIRST_VISIT_DURATION_MS = 1500
export const HOMEPOINT_RETURNED_DURATION_MS = 1400

export type HomepointToastKind = 'updated' | 'returned'

export interface HomepointToastSpec {
  kind: HomepointToastKind
  title: string
  subtitle: string
  delayMs: number
  durationMs: number
}

export interface HomepointToastDecisionInput {
  enabled: boolean
  pathname: string | null | undefined
  isCleanMode: boolean
  hasSeenSessionToast: boolean
  arrivedViaFlightHome: boolean
}

/**
 * Pure decision gate for the Homepoint HUD toast (NAV-05):
 * - First visit to `/` in a browser session -> `"HOMEPOINT IS UPDATED"` / `"D 0m · GPS 18"` (700ms delay, 1500ms display)
 * - Arriving back at `/` via a BAY World flight from another zone -> `"RETURNED TO HOMEPOINT"` / `"D 0m · Chào mừng bạn trở về"` (1400ms display)
 * - Never shown when disabled, on clean-mode routes, or on non-home routes.
 */
export function resolveHomepointToast(
  input: HomepointToastDecisionInput,
): HomepointToastSpec | null {
  if (!input.enabled || input.isCleanMode) {
    return null
  }
  const normalized = normalizeBayWorldPath(input.pathname)
  if (normalized !== '/') {
    return null
  }
  if (input.arrivedViaFlightHome) {
    return {
      kind: 'returned',
      title: 'RETURNED TO HOMEPOINT',
      subtitle: 'D 0m · Chào mừng bạn trở về',
      delayMs: 0,
      durationMs: HOMEPOINT_RETURNED_DURATION_MS,
    }
  }
  if (!input.hasSeenSessionToast) {
    return {
      kind: 'updated',
      title: 'HOMEPOINT IS UPDATED',
      subtitle: 'D 0m · GPS 18',
      delayMs: HOMEPOINT_FIRST_VISIT_DELAY_MS,
      durationMs: HOMEPOINT_FIRST_VISIT_DURATION_MS,
    }
  }
  return null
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
