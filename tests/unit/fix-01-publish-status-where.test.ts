import { describe, expect, it } from 'vitest'

import { buildUpcomingClassesWhere, UPCOMING_CLASSES_WINDOW_DAYS } from '@/lib/admin-dashboard'
import { CLASS_NOT_CANCELLED_WHERE, CLASS_PUBLISHED_STATUS_WHERE } from '@/lib/class-phase-where'

describe('FIX-01 — SQL-NULL-safe publishStatus predicates', () => {
  it('matches both NULL (exists: false) and published in CLASS_PUBLISHED_STATUS_WHERE', () => {
    expect(CLASS_PUBLISHED_STATUS_WHERE).toEqual({
      or: [{ publishStatus: { exists: false } }, { publishStatus: { equals: 'published' } }],
    })
  })

  it('matches both not_equals cancelled and NULL (exists: false) in CLASS_NOT_CANCELLED_WHERE', () => {
    expect(CLASS_NOT_CANCELLED_WHERE).toEqual({
      or: [{ publishStatus: { not_equals: 'cancelled' } }, { publishStatus: { exists: false } }],
    })
  })

  it('builds Dashboard upcomingWhere with _status=published, NULL-safe publishStatus, and 14-day VN window', () => {
    // 2026-12-15 10:00 VN = 2026-12-15T03:00:00.000Z
    const now = new Date('2026-12-15T03:00:00.000Z')
    const where = buildUpcomingClassesWhere(now, UPCOMING_CLASSES_WINDOW_DAYS)

    expect(where).toEqual({
      and: [
        { _status: { equals: 'published' } },
        {
          or: [{ publishStatus: { exists: false } }, { publishStatus: { equals: 'published' } }],
        },
        { startDate: { greater_than_equal: '2026-12-14T17:00:00.000Z' } },
        { startDate: { less_than: '2026-12-29T17:00:00.000Z' } },
      ],
    })
  })
})
