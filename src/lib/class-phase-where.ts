import type { Where } from 'payload'

import type { ClassListPhase } from '@/lib/list-query'
import { parseVnDateTime, toVnDateKey } from '@/lib/time'

const DAY_MS = 24 * 60 * 60 * 1000

export type ConcreteClassPhase = Exclude<ClassListPhase, 'all'>

export interface VnDayBoundsUtc {
  startOfTodayVnIso: string
  startOfTomorrowVnIso: string
}

/**
 * SQL-NULL-safe predicate matching classes that are NOT cancelled
 * (aligns with `resolvePublishStatus`, where NULL inherits `_status`).
 */
export const CLASS_NOT_CANCELLED_WHERE: Where = {
  or: [{ publishStatus: { not_equals: 'cancelled' } }, { publishStatus: { exists: false } }],
}

/**
 * SQL-NULL-safe predicate matching classes whose `publishStatus` is published or NULL
 * (aligns with `resolvePublishStatus`, where NULL inherits `_status`).
 * Pair with `{ _status: { equals: 'published' } }`.
 */
export const CLASS_PUBLISHED_STATUS_WHERE: Where = {
  or: [{ publishStatus: { exists: false } }, { publishStatus: { equals: 'published' } }],
}

function combineAnd(clauses: Array<Where | null | undefined>): Where | undefined {
  const valid = clauses.filter((c): c is Where => Boolean(c))
  if (valid.length === 0) {
    return undefined
  }
  if (valid.length === 1) {
    return valid[0]
  }
  return { and: valid }
}

/**
 * Computes exact UTC timestamps for Vietnam calendar day boundaries `[00:00 VN today, 00:00 VN tomorrow)`.
 * Guarantees DB `where` queries match `computeProgressStatus` (BR-CLS-04) down to the second across UTC/VN midnight.
 */
export function computeVnDayBoundsUtc(now: Date): VnDayBoundsUtc {
  const todayKey = toVnDateKey(now)
  const startOfTodayUtc = parseVnDateTime(todayKey, '00:00:00')
  const startOfTomorrowUtc = new Date(startOfTodayUtc.getTime() + DAY_MS)
  return {
    startOfTodayVnIso: startOfTodayUtc.toISOString(),
    startOfTomorrowVnIso: startOfTomorrowUtc.toISOString(),
  }
}

/**
 * Builds a disjoint, complete DB `Where` clause for each of the 4 class phases on VN day boundaries:
 * - `upcoming`: non-cancelled AND (`startDate >= tomorrow 00:00 VN` OR `startDate IS NULL`)
 * - `ongoing`: non-cancelled AND `startDate < tomorrow 00:00 VN` AND (`endDate >= today 00:00 VN` OR (`endDate IS NULL` AND `startDate >= today 00:00 VN`))
 * - `finished`: non-cancelled AND `startDate < tomorrow 00:00 VN` AND ((`endDate IS NOT NULL` AND `endDate < today 00:00 VN`) OR (`endDate IS NULL` AND `startDate < today 00:00 VN`))
 * - `cancelled`: `publishStatus = 'cancelled'`
 */
export function buildClassPhaseWhere(
  phase: ConcreteClassPhase,
  bounds: VnDayBoundsUtc,
  baseWhere?: Where,
): Where {
  let phaseClause: Where

  switch (phase) {
    case 'cancelled': {
      phaseClause = { publishStatus: { equals: 'cancelled' } }
      break
    }
    case 'upcoming': {
      phaseClause = {
        and: [
          CLASS_NOT_CANCELLED_WHERE,
          {
            or: [
              { startDate: { greater_than_equal: bounds.startOfTomorrowVnIso } },
              { startDate: { exists: false } },
            ],
          },
        ],
      }
      break
    }
    case 'ongoing': {
      phaseClause = {
        and: [
          CLASS_NOT_CANCELLED_WHERE,
          { startDate: { exists: true } },
          { startDate: { less_than: bounds.startOfTomorrowVnIso } },
          {
            or: [
              { endDate: { greater_than_equal: bounds.startOfTodayVnIso } },
              {
                and: [
                  { endDate: { exists: false } },
                  { startDate: { greater_than_equal: bounds.startOfTodayVnIso } },
                ],
              },
            ],
          },
        ],
      }
      break
    }
    case 'finished': {
      phaseClause = {
        and: [
          CLASS_NOT_CANCELLED_WHERE,
          { startDate: { exists: true } },
          { startDate: { less_than: bounds.startOfTomorrowVnIso } },
          {
            or: [
              {
                and: [
                  { endDate: { exists: true } },
                  { endDate: { less_than: bounds.startOfTodayVnIso } },
                ],
              },
              {
                and: [
                  { endDate: { exists: false } },
                  { startDate: { less_than: bounds.startOfTodayVnIso } },
                ],
              },
            ],
          },
        ],
      }
      break
    }
  }

  return combineAnd([baseWhere, phaseClause]) ?? phaseClause
}
