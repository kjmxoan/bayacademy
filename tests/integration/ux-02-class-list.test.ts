import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { queryAdminClassList } from '@/lib/class-list'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

// Fixed anchor "now": 2026-12-10 10:00:00 VN (= 2026-12-10T03:00:00.000Z)
// Today VN day: 2026-12-10 ([2026-12-09T17:00:00Z, 2026-12-10T17:00:00Z))
const FIXED_NOW = new Date('2026-12-10T03:00:00.000Z')

describe('UX-02 — Admin ClassListView DB-level filtering, sorting, 25/page pagination & counts (integration)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('paginates 30 classes at 25/page in DB order (upcoming ASC -> ongoing ASC -> finished DESC -> cancelled DESC), computes exact tab counts via payload.count, searches by name, filters by course/location, and enforces RBAC', async () => {
    const [admin, consultant, editor, inactiveAdmin] = await Promise.all([
      createUser(payload, { roles: ['admin'], name: 'Admin ClassList' }),
      createUser(payload, { roles: ['consultant'], name: 'Consultant ClassList' }),
      createUser(payload, { roles: ['editor'], name: 'Editor ClassList' }),
      createUser(payload, { roles: ['admin'], name: 'Inactive Admin', active: false }),
    ])

    const [locHN, locHCM] = await Promise.all([
      payload.create({
        collection: 'locations',
        data: { name: 'Hà Nội CL', slug: 'ha-noi-cl', city: 'Hà Nội', active: true },
        overrideAccess: true,
      }),
      payload.create({
        collection: 'locations',
        data: { name: 'TP.HCM CL', slug: 'tphcm-cl', city: 'TP.HCM', active: true },
        overrideAccess: true,
      }),
    ])

    const [courseA, courseB] = await Promise.all([
      payload.create({
        collection: 'courses',
        data: {
          title: 'Khóa Alpha CL',
          slug: 'alpha-cl',
          acceptsWaitlist: true,
          availableLocations: [locHN.id, locHCM.id],
          _status: 'published',
        },
        overrideAccess: true,
      }),
      payload.create({
        collection: 'courses',
        data: {
          title: 'Khóa Beta CL',
          slug: 'beta-cl',
          acceptsWaitlist: true,
          availableLocations: [locHN.id, locHCM.id],
          _status: 'published',
        },
        overrideAccess: true,
      }),
    ])

    const createCls = async (opts: {
      name: string
      courseId: number
      locationId: number
      startDate: string
      endDate?: string
      publishStatus?: 'draft' | 'published' | 'hidden' | 'cancelled'
      _status?: 'draft' | 'published'
    }) => {
      return payload.create({
        collection: 'classes',
        context: { allowClassCancel: true },
        data: {
          name: opts.name,
          course: opts.courseId,
          location: opts.locationId,
          startDate: opts.startDate,
          ...(opts.endDate ? { endDate: opts.endDate } : {}),
          capacity: 12,
          priceVnd: 6_500_000,
          publishStatus: opts.publishStatus ?? 'published',
          _status: opts._status ?? (opts.publishStatus === 'draft' ? 'draft' : 'published'),
        },
        overrideAccess: true,
      })
    }

    // Create exactly 30 classes spanning all 4 phases + 2 courses + 2 locations + VN midnight edge cases:
    // - 16 upcoming:
    //   - 1st is VN midnight edge: 2026-12-10T17:30:00Z (= 2026-12-11 00:30 VN -> tomorrow VN -> upcoming!)
    //   - 15 more days out (day +2 .. day +16), alternating courseA/courseB & locHN/locHCM, including 2 drafts
    await createCls({
      name: 'CL-UP-01 Đặc biệt MidnightVN',
      courseId: courseA.id,
      locationId: locHN.id,
      startDate: '2026-12-10T17:30:00.000Z',
      endDate: '2026-12-12T10:00:00.000Z',
      publishStatus: 'draft',
      _status: 'draft',
    })

    for (let i = 2; i <= 16; i += 1) {
      const day = 10 + i // Dec 12 .. Dec 26
      await createCls({
        name: `CL-UP-${String(i).padStart(2, '0')} ${i % 2 === 0 ? 'Alpha' : 'Beta'}`,
        courseId: i % 2 === 0 ? courseA.id : courseB.id,
        locationId: i % 3 === 0 ? locHCM.id : locHN.id,
        startDate: `2026-12-${String(day).padStart(2, '0')}T01:00:00.000Z`,
        endDate: `2026-12-${String(day + 1).padStart(2, '0')}T09:00:00.000Z`,
        publishStatus: i === 2 ? 'draft' : 'published',
        _status: i === 2 ? 'draft' : 'published',
      })
    }

    // - 2 ongoing:
    //   - ON-01: started Dec 08, ends Dec 12
    //   - ON-02 (VN midnight edge!): starts 2026-12-10T16:30:00Z (= 2026-12-10 23:30 VN today!), no endDate -> ongoing!
    await createCls({
      name: 'CL-ON-01 Đang học Alpha',
      courseId: courseA.id,
      locationId: locHN.id,
      startDate: '2026-12-08T01:00:00.000Z',
      endDate: '2026-12-12T09:00:00.000Z',
    })
    await createCls({
      name: 'CL-ON-02 ĐêmNayVN Beta',
      courseId: courseB.id,
      locationId: locHCM.id,
      startDate: '2026-12-10T16:30:00.000Z',
    })

    // - 9 finished (Nov 01 .. Nov 09, 2026):
    //   - Note: finished-09 (Nov 09) is MOST RECENT finished, finished-01 (Nov 01) is OLDEST finished
    for (let i = 1; i <= 9; i += 1) {
      await createCls({
        name: `CL-FIN-${String(i).padStart(2, '0')} ${i <= 5 ? 'Alpha' : 'Beta'}`,
        courseId: i <= 5 ? courseA.id : courseB.id,
        locationId: i % 2 === 0 ? locHCM.id : locHN.id,
        startDate: `2026-11-${String(i).padStart(2, '0')}T01:00:00.000Z`,
        endDate: `2026-11-${String(i + 1).padStart(2, '0')}T09:00:00.000Z`,
      })
    }

    // - 3 cancelled (even with future dates, must be in cancelled bucket & at the very end of "all")
    for (let i = 1; i <= 3; i += 1) {
      await createCls({
        name: `CL-CAN-${String(i).padStart(2, '0')} Hủy`,
        courseId: i === 1 ? courseA.id : courseB.id,
        locationId: i === 1 ? locHN.id : locHCM.id,
        startDate: `2027-01-0${i}T01:00:00.000Z`,
        publishStatus: 'cancelled',
        _status: 'published',
      })
    }

    // --- 1. RBAC: inactive / guest denied ---
    expect(await queryAdminClassList(payload, { user: null, now: FIXED_NOW })).toBeNull()
    expect(await queryAdminClassList(payload, { user: inactiveAdmin, now: FIXED_NOW })).toBeNull()

    // --- 2. Page 1 of "all" (25/page) ---
    const page1 = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'all', page: 1 },
      now: FIXED_NOW,
    })
    expect(page1).not.toBeNull()
    expect(page1?.phaseCounts).toEqual({
      all: 30,
      upcoming: 16,
      ongoing: 2,
      finished: 9,
      cancelled: 3,
    })
    expect(page1?.totalDocs).toBe(30)
    expect(page1?.totalPages).toBe(2)
    expect(page1?.page).toBe(1)
    expect(page1?.limit).toBe(25)
    expect(page1?.hasPrevPage).toBe(false)
    expect(page1?.hasNextPage).toBe(true)
    expect(page1?.rows).toHaveLength(25)

    // Verify exact ordering on Page 1: 16 upcoming ASC -> 2 ongoing ASC -> 7 newest finished DESC (FIN-09 down to FIN-03)
    expect(page1?.rows[0]?.name).toBe('CL-UP-01 Đặc biệt MidnightVN')
    expect(page1?.rows[15]?.name).toBe('CL-UP-16 Alpha')
    expect(page1?.rows[16]?.name).toBe('CL-ON-01 Đang học Alpha')
    expect(page1?.rows[17]?.name).toBe('CL-ON-02 ĐêmNayVN Beta')
    expect(page1?.rows[18]?.name).toBe('CL-FIN-09 Beta')
    expect(page1?.rows[24]?.name).toBe('CL-FIN-03 Alpha')

    // --- 3. Page 2 of "all" (remaining 5 classes: FIN-02, FIN-01, CAN-03, CAN-02, CAN-01) ---
    const page2 = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'all', page: 2 },
      now: FIXED_NOW,
    })
    expect(page2).not.toBeNull()
    expect(page2?.page).toBe(2)
    expect(page2?.totalPages).toBe(2)
    expect(page2?.hasPrevPage).toBe(true)
    expect(page2?.hasNextPage).toBe(false)
    expect(page2?.rows.map((r) => r.name)).toEqual([
      'CL-FIN-02 Alpha',
      'CL-FIN-01 Alpha',
      'CL-CAN-03 Hủy',
      'CL-CAN-02 Hủy',
      'CL-CAN-01 Hủy',
    ])

    // Zero duplicate or dropped IDs across Page 1 + Page 2
    const allIds = new Set([
      ...(page1?.rows.map((r) => r.id) ?? []),
      ...(page2?.rows.map((r) => r.id) ?? []),
    ])
    expect(allIds.size).toBe(30)

    // --- 4. Phase tabs filter at DB level ---
    const ongoingRes = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'ongoing', page: 1 },
      now: FIXED_NOW,
    })
    expect(ongoingRes?.totalDocs).toBe(2)
    expect(ongoingRes?.rows.map((r) => r.name)).toEqual([
      'CL-ON-01 Đang học Alpha',
      'CL-ON-02 ĐêmNayVN Beta',
    ])

    const cancelledRes = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'cancelled', page: 1 },
      now: FIXED_NOW,
    })
    expect(cancelledRes?.totalDocs).toBe(3)
    expect(cancelledRes?.rows.map((r) => r.name)).toEqual([
      'CL-CAN-03 Hủy',
      'CL-CAN-02 Hủy',
      'CL-CAN-01 Hủy',
    ])

    // --- 5. Search by class name (case-insensitive) updates both rows & tab counts ---
    const searchRes = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'all', q: 'midnightvn', page: 1 },
      now: FIXED_NOW,
    })
    expect(searchRes?.totalDocs).toBe(1)
    expect(searchRes?.phaseCounts).toEqual({
      all: 1,
      upcoming: 1,
      ongoing: 0,
      finished: 0,
      cancelled: 0,
    })
    expect(searchRes?.rows[0]?.name).toBe('CL-UP-01 Đặc biệt MidnightVN')

    // --- 6. Filter by Course & Location updates rows & tab counts accurately ---
    // Course A has: UP-01 + even UP-02..16 (8) = 9 upcoming; ON-01 = 1 ongoing; FIN-01..05 = 5 finished; CAN-01 = 1 cancelled => 16 total
    const courseARes = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'all', courseId: courseA.id, page: 1 },
      now: FIXED_NOW,
    })
    expect(courseARes?.phaseCounts).toEqual({
      all: 16,
      upcoming: 9,
      ongoing: 1,
      finished: 5,
      cancelled: 1,
    })
    expect(courseARes?.rows).toHaveLength(16)

    // Course A + Location HCM: UP-06, UP-12 (2 upcoming) + FIN-02, FIN-04 (2 finished) = 4 total
    const courseALocHcm = await queryAdminClassList(payload, {
      user: admin,
      filters: { phase: 'all', courseId: courseA.id, locationId: locHCM.id, page: 1 },
      now: FIXED_NOW,
    })
    expect(courseALocHcm?.phaseCounts).toEqual({
      all: 4,
      upcoming: 2,
      ongoing: 0,
      finished: 2,
      cancelled: 0,
    })
    expect(courseALocHcm?.rows.map((r) => r.name)).toEqual([
      'CL-UP-06 Alpha',
      'CL-UP-12 Alpha',
      'CL-FIN-04 Alpha',
      'CL-FIN-02 Alpha',
    ])

    // --- 7. Consultant & Editor also keep exact `overrideAccess: false` read access (staff see all 30) ---
    const [consultantRes, editorRes] = await Promise.all([
      queryAdminClassList(payload, {
        user: consultant,
        filters: { phase: 'all', page: 1 },
        now: FIXED_NOW,
      }),
      queryAdminClassList(payload, {
        user: editor,
        filters: { phase: 'all', page: 1 },
        now: FIXED_NOW,
      }),
    ])
    expect(consultantRes?.totalDocs).toBe(30)
    expect(editorRes?.totalDocs).toBe(30)
  })
})
