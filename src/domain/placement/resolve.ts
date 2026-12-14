import { type DateInput, isExpired, toDate } from '@/lib/time'

export type PlacementContentType =
  | 'courses'
  | 'classes'
  | 'posts'
  | 'projects'
  | 'student-stories'
  | 'services'
  | 'testimonials'
  | 'people'
  | 'pages'
  | 'products'

export type PlacementSlotMode = 'manual' | 'auto' | 'mixed'

export interface PlacementFeatureFlags {
  store: boolean
}

export interface PlacementSlotConfig {
  key: string
  enabled: boolean
  mode: PlacementSlotMode
  allowedTypes: readonly PlacementContentType[]
  limit: number
}

export interface PlacementBackgroundVideoAsset {
  url: string
  alt: string
  width?: number | null
  height?: number | null
  durationSeconds?: number | null
}

export interface PlacementManualItem<TData = unknown> {
  id?: number | string
  contentType: PlacementContentType
  contentId: number | string
  published: boolean
  enabled?: boolean
  order: number
  startAt?: DateInput | null
  endAt?: DateInput | null
  createdAt?: DateInput | null
  backgroundVideo?: PlacementBackgroundVideoAsset | null
  backgroundVideoMobile?: PlacementBackgroundVideoAsset | null
  data: TData
}

export interface PlacementAutoCandidate<TData = unknown> {
  contentType: PlacementContentType
  contentId: number | string
  published: boolean
  data: TData
}

export interface ResolvedPlacementItem<TData = unknown> {
  source: 'manual' | 'auto'
  placementItemId?: number | string
  contentType: PlacementContentType
  contentId: number | string
  backgroundVideo?: PlacementBackgroundVideoAsset | null
  backgroundVideoMobile?: PlacementBackgroundVideoAsset | null
  data: TData
}

export interface ResolveSlotInput<TData = unknown> {
  slot: PlacementSlotConfig
  manualItems?: readonly PlacementManualItem<TData>[]
  autoCandidates?: readonly PlacementAutoCandidate<TData>[]
  now: DateInput
  features: PlacementFeatureFlags
}

function makeContentKey(contentType: PlacementContentType, contentId: number | string): string {
  return `${contentType}:${String(contentId)}`
}

function isWithinScheduleWindow(params: {
  startAt?: DateInput | null
  endAt?: DateInput | null
  now: DateInput
}): boolean {
  const nowMs = toDate(params.now).getTime()

  if (params.startAt !== null && params.startAt !== undefined) {
    if (nowMs < toDate(params.startAt).getTime()) {
      return false
    }
  }

  if (isExpired(params.endAt, params.now)) {
    return false
  }

  return true
}

/**
 * BR-PLC-01 & BR-FLG-01: Validates whether a candidate item is eligible for `slot`.
 */
export function isPlacementCandidateEligible(params: {
  contentType: PlacementContentType
  published: boolean
  enabled?: boolean
  allowedTypes: readonly PlacementContentType[]
  features: PlacementFeatureFlags
  startAt?: DateInput | null
  endAt?: DateInput | null
  now: DateInput
}): boolean {
  if (params.enabled === false) {
    return false
  }
  if (!params.published) {
    return false
  }
  if (!params.allowedTypes.includes(params.contentType)) {
    return false
  }
  if (params.contentType === 'products' && params.features.store !== true) {
    return false
  }
  return isWithinScheduleWindow({
    startAt: params.startAt,
    endAt: params.endAt,
    now: params.now,
  })
}

function compareManualItems<TData>(
  a: PlacementManualItem<TData>,
  b: PlacementManualItem<TData>,
): number {
  const orderDiff = a.order - b.order
  if (orderDiff !== 0) {
    return orderDiff
  }
  const aTime = a.createdAt ? toDate(a.createdAt).getTime() : 0
  const bTime = b.createdAt ? toDate(b.createdAt).getTime() : 0
  return bTime - aTime
}

/**
 * Pure BR-PLC-01, BR-PLC-02, BR-PLC-03, BR-FLG-01 slot resolver:
 * - Returns `[]` immediately when slot is disabled or limit <= 0
 * - Filters items by published state, schedule window (absolute UTC), allowedTypes, and features.store
 * - `manual`: sorted by `order` asc, tie-broken by newer `createdAt` desc
 * - `auto`: takes valid auto candidates in incoming auto-rule order
 * - `mixed`: manual items first, filled by auto candidates without duplicates
 * - Truncates result to `slot.limit`
 */
export function resolveSlot<TData = unknown>(
  input: ResolveSlotInput<TData>,
): ResolvedPlacementItem<TData>[] {
  const { slot, manualItems = [], autoCandidates = [], now, features } = input

  if (!slot.enabled || !Number.isFinite(slot.limit) || slot.limit <= 0) {
    return []
  }

  const limit = Math.trunc(slot.limit)
  const seenKeys = new Set<string>()
  const resolved: ResolvedPlacementItem<TData>[] = []

  if (slot.mode === 'manual' || slot.mode === 'mixed') {
    const validManual = manualItems
      .filter((item) =>
        isPlacementCandidateEligible({
          contentType: item.contentType,
          published: item.published,
          enabled: item.enabled,
          allowedTypes: slot.allowedTypes,
          features,
          startAt: item.startAt,
          endAt: item.endAt,
          now,
        }),
      )
      .sort(compareManualItems)

    for (const item of validManual) {
      if (resolved.length >= limit) {
        break
      }
      const key = makeContentKey(item.contentType, item.contentId)
      if (seenKeys.has(key)) {
        continue
      }
      seenKeys.add(key)
      resolved.push({
        source: 'manual',
        ...(item.id !== undefined ? { placementItemId: item.id } : {}),
        contentType: item.contentType,
        contentId: item.contentId,
        ...(item.backgroundVideo ? { backgroundVideo: item.backgroundVideo } : {}),
        ...(item.backgroundVideoMobile
          ? { backgroundVideoMobile: item.backgroundVideoMobile }
          : {}),
        data: item.data,
      })
    }
  }

  if ((slot.mode === 'auto' || slot.mode === 'mixed') && resolved.length < limit) {
    for (const candidate of autoCandidates) {
      if (resolved.length >= limit) {
        break
      }
      if (
        !isPlacementCandidateEligible({
          contentType: candidate.contentType,
          published: candidate.published,
          allowedTypes: slot.allowedTypes,
          features,
          now,
        })
      ) {
        continue
      }
      const key = makeContentKey(candidate.contentType, candidate.contentId)
      if (seenKeys.has(key)) {
        continue
      }
      seenKeys.add(key)
      resolved.push({
        source: 'auto',
        contentType: candidate.contentType,
        contentId: candidate.contentId,
        data: candidate.data,
      })
    }
  }

  return resolved
}
