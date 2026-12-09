import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { queryRegistrationListWorkspace } from '@/lib/registration-workspace'
import { transitionRegistration } from '@/lib/registration-transition'
import {
  getClassWaitlistCallList,
  getRecentWaitlistOpenedClasses,
  resolveClassCreatePrefillFromSearchParams,
} from '@/lib/waitlist-class'
import { getDashboardWaitlistGroups } from '@/lib/waitlist-dashboard'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E6-03 — Create class from waitlist group, tamper-proof waitlistOrigin, live calling list & past-month reminder (BR-WL-03, AC-WL-04)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function backdateRegistrationCreatedAt(regId: number, isoDate: string) {
    await payload.db.drizzle.execute(
      sql`UPDATE "registrations" SET created_at = ${isoDate}::timestamptz WHERE id = ${regId}`,
    )
  }

  async function seedFixture() {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e6-03@bayacademy.vn',
        name: 'Quản Trị E6-03',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e6-03@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e6-03@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e6-03@bayacademy.vn',
        name: 'Biên Tập E6-03',
        roles: ['editor'],
        active: true,
      }),
    ])

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        thresholds: {
          waitlistThresholdDefault: 5,
          almostFullSeats: 2,
          alertNewHours: 24,
          alertHeldDays: 3,
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const [locHanoi, locHcm] = await Promise.all([
      payload.create({
        collection: 'locations',
        data: { name: 'Hà Nội', slug: 'ha-noi-e6-03', city: 'Hà Nội', active: true },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'locations',
        data: { name: 'TP.HCM', slug: 'tp-hcm-e6-03', city: 'TP.HCM', active: true },
        user: admin,
        overrideAccess: false,
      }),
    ])

    const [courseFpv, courseOther] = await Promise.all([
      payload.create({
        collection: 'courses',
        data: {
          title: 'FPV Cơ bản E6-03',
          slug: 'fpv-co-ban-e6-03',
          acceptsWaitlist: true,
          waitlistThreshold: 3,
          availableLocations: [locHanoi.id, locHcm.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'courses',
        data: {
          title: 'Flycam Khác E6-03',
          slug: 'flycam-khac-e6-03',
          acceptsWaitlist: true,
          availableLocations: [locHanoi.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    return { admin, consultantA, consultantB, editor, locHanoi, locHcm, courseFpv, courseOther }
  }

  it('AC-WL-04: validates prefill on server, prevents client tampering of waitlistOrigin, never auto-mutates WAITING tickets, and returns live sorted calling list with strict RBAC', async () => {
    const { admin, consultantA, consultantB, editor, locHanoi, locHcm, courseFpv, courseOther } =
      await seedFixture()

    const createReg = async (opts: {
      fullName: string
      phone: string
      courseId: number
      locationId?: number | null
      preferredMonth?: string | null
      status?: 'WAITING' | 'CONTACTED' | 'NEW'
      assignedToId?: number | null
      createdAtIso: string
    }) => {
      const reg = await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'waitlist',
          status: opts.status ?? 'WAITING',
          fullName: opts.fullName,
          phone: opts.phone,
          course: opts.courseId,
          ...(opts.locationId ? { preferredLocation: opts.locationId } : {}),
          ...(opts.preferredMonth ? { preferredMonth: opts.preferredMonth } : {}),
          ...(opts.assignedToId ? { assignedTo: opts.assignedToId } : {}),
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      })
      await backdateRegistrationCreatedAt(reg.id, opts.createdAtIso)
      return reg
    }

    // 3 matching WAITING tickets for (courseFpv, locHanoi, 2027-01 OR null), created in non-monotonic order to verify oldest-first sort
    const regMiddle = await createReg({
      fullName: 'Học viên Giữa (Của B)',
      phone: '0911300002',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      assignedToId: consultantB.id,
      createdAtIso: '2026-12-02T03:00:00.000Z',
    })
    const regOldest = await createReg({
      fullName: 'Học viên Chờ Lâu Nhất (Của A)',
      phone: '0911300001',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      assignedToId: consultantA.id,
      createdAtIso: '2026-12-01T03:00:00.000Z',
    })
    const regAnyMonth = await createReg({
      fullName: 'Học viên Bất Kỳ Tháng (Chưa Giao)',
      phone: '0911300003',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: null,
      createdAtIso: '2026-12-03T03:00:00.000Z',
    })

    // Non-matching tickets that MUST be excluded from calling list:
    // - different month (2027-02)
    await createReg({
      fullName: 'Học viên Tháng 2',
      phone: '0911300004',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-02',
      createdAtIso: '2026-12-01T01:00:00.000Z',
    })
    // - different location (TP.HCM)
    await createReg({
      fullName: 'Học viên TP.HCM',
      phone: '0911300005',
      courseId: courseFpv.id,
      locationId: locHcm.id,
      preferredMonth: '2027-01',
      createdAtIso: '2026-12-01T01:00:00.000Z',
    })
    // - different course
    await createReg({
      fullName: 'Học viên Khóa Khác',
      phone: '0911300006',
      courseId: courseOther.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      createdAtIso: '2026-12-01T01:00:00.000Z',
    })
    // - non-WAITING status
    await createReg({
      fullName: 'Học viên Đã Liên Hệ',
      phone: '0911300007',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      status: 'CONTACTED',
      createdAtIso: '2026-12-01T01:00:00.000Z',
    })

    // 1. Server-side prefill validation: non-admin & invalid course return null (no crash)
    expect(
      await resolveClassCreatePrefillFromSearchParams(payload, {
        user: consultantA,
        searchParams: {
          fromWaitlist: '1',
          course: String(courseFpv.id),
          location: String(locHanoi.id),
          month: '2027-01',
        },
      }),
    ).toBeNull()

    expect(
      await resolveClassCreatePrefillFromSearchParams(payload, {
        user: editor,
        searchParams: {
          fromWaitlist: '1',
          course: String(courseFpv.id),
          location: String(locHanoi.id),
          month: '2027-01',
        },
      }),
    ).toBeNull()

    expect(
      await resolveClassCreatePrefillFromSearchParams(payload, {
        user: admin,
        searchParams: {
          fromWaitlist: '1',
          course: '999999',
          location: String(locHanoi.id),
          month: '2027-01',
        },
      }),
    ).toBeNull()

    // Non-existent location is ignored gracefully without failing
    const badLocPrefill = await resolveClassCreatePrefillFromSearchParams(payload, {
      user: admin,
      searchParams: {
        fromWaitlist: '1',
        course: String(courseFpv.id),
        location: '999999',
        month: '2027-01',
      },
    })
    expect(badLocPrefill).not.toBeNull()
    expect(badLocPrefill?.locationId).toBeNull()

    // Valid Admin prefill succeeds and mints server-signed originToken
    const validPrefill = await resolveClassCreatePrefillFromSearchParams(payload, {
      user: admin,
      searchParams: {
        fromWaitlist: '1',
        course: String(courseFpv.id),
        location: String(locHanoi.id),
        month: '2027-01',
      },
    })
    expect(validPrefill).not.toBeNull()
    expect(validPrefill?.courseId).toBe(courseFpv.id)
    expect(validPrefill?.locationId).toBe(locHanoi.id)
    expect(validPrefill?.originMonth).toBe('2027-01')
    expect(validPrefill?.suggestedStartDateIso).toBe('2027-01-01T05:00:00.000Z')
    expect(validPrefill?.originToken.length).toBeGreaterThan(20)

    // 2. Client CANNOT forge waitlistOrigin directly (even as admin with overrideAccess: false)
    const forgedClass = await payload.create({
      collection: 'classes',
      draft: true,
      data: {
        name: 'Lớp Giả Mạo Nguồn',
        course: courseFpv.id,
        location: locHanoi.id,
        startDate: '2027-01-01T05:00:00.000Z',
        capacity: 10,
        priceVnd: 7_500_000,
        waitlistOrigin: {
          month: '2027-01',
          createdFromGroupAt: '2026-12-09T00:00:00.000Z',
        },
        waitlistOriginToken: 'forged.invalid.token',
        _status: 'draft',
      } as never,
      user: admin,
      overrideAccess: false,
    })
    expect(forgedClass.waitlistOrigin?.createdFromGroupAt ?? null).toBeNull()
    expect(forgedClass.waitlistOrigin?.month ?? null).toBeNull()

    // 3. Legitimate creation using server-minted originToken stamps waitlistOrigin on server (draft by default)
    const createdFromWaitlist = await payload.create({
      collection: 'classes',
      draft: true,
      data: {
        course: validPrefill!.courseId,
        location: validPrefill!.locationId!,
        startDate: validPrefill!.suggestedStartDateIso!,
        capacity: 10,
        priceVnd: 7_500_000,
        waitlistOriginToken: validPrefill!.originToken,
        _status: 'draft',
      } as never,
      user: admin,
      overrideAccess: false,
    })

    expect(createdFromWaitlist._status).toBe('draft')
    expect(createdFromWaitlist.waitlistOrigin?.month).toBe('2027-01')
    expect(createdFromWaitlist.waitlistOrigin?.createdFromGroupAt).toBeTruthy()
    const stampedAt = createdFromWaitlist.waitlistOrigin?.createdFromGroupAt

    // Subsequent update attempting to overwrite waitlistOrigin -> preserved immutable
    const updatedClass = await payload.update({
      collection: 'classes',
      id: createdFromWaitlist.id,
      draft: true,
      data: {
        capacity: 12,
        waitlistOrigin: {
          month: '2099-12',
          createdFromGroupAt: '2099-12-01T00:00:00.000Z',
        },
      } as never,
      user: admin,
      overrideAccess: false,
    })
    expect(updatedClass.capacity).toBe(12)
    expect(updatedClass.waitlistOrigin?.month).toBe('2027-01')
    expect(updatedClass.waitlistOrigin?.createdFromGroupAt).toBe(stampedAt)

    // 4. AC-WL-04: ZERO registrations auto-changed to HELD/CONTACTED or assigned to the new class!
    for (const regId of [regOldest.id, regMiddle.id, regAnyMonth.id]) {
      const fresh = await payload.findByID({
        collection: 'registrations',
        id: regId,
        depth: 0,
        overrideAccess: true,
      })
      expect(fresh.status).toBe('WAITING')
      expect(fresh.class ?? null).toBeNull()
    }

    // 5. Calling list on class edit page:
    // - Editor & guest DENIED (null)
    expect(
      await getClassWaitlistCallList(payload, { classId: createdFromWaitlist.id, user: editor }),
    ).toBeNull()
    expect(
      await getClassWaitlistCallList(payload, { classId: createdFromWaitlist.id, user: null }),
    ).toBeNull()

    // - Admin sees ALL 3 matching WAITING members sorted OLDEST first (regOldest -> regMiddle -> regAnyMonth)
    const adminCallList = await getClassWaitlistCallList(payload, {
      classId: createdFromWaitlist.id,
      user: admin,
    })
    expect(adminCallList).not.toBeNull()
    expect(adminCallList?.items.map((item) => item.id)).toEqual([
      regOldest.id,
      regMiddle.id,
      regAnyMonth.id,
    ])
    expect(adminCallList?.items[0]).toMatchObject({
      code: regOldest.code,
      fullName: 'Học viên Chờ Lâu Nhất (Của A)',
      phone: '0911300001',
      assigneeName: 'Tư Vấn A',
      href: `/admin/collections/registrations/${regOldest.id}`,
    })

    // - Consultant A sees ONLY own + unassigned (regOldest & regAnyMonth), NEVER Consultant B's ticket (regMiddle)!
    const consultantCallList = await getClassWaitlistCallList(payload, {
      classId: createdFromWaitlist.id,
      user: consultantA,
    })
    expect(consultantCallList?.items.map((item) => item.id)).toEqual([regOldest.id, regAnyMonth.id])

    // - Dashboard "Lớp mới mở từ nhóm chờ" shows the newly created class with calling list (blocked for editor)
    expect(await getRecentWaitlistOpenedClasses(payload, { user: editor })).toEqual([])
    const adminOpened = await getRecentWaitlistOpenedClasses(payload, { user: admin })
    expect(adminOpened).toHaveLength(1)
    expect(adminOpened[0]?.classId).toBe(createdFromWaitlist.id)
    expect(adminOpened[0]?.items.map((item) => item.id)).toEqual([
      regOldest.id,
      regMiddle.id,
      regAnyMonth.id,
    ])

    // 6. Live refresh: once regOldest transitions WAITING -> CONTACTED, it disappears immediately from calling list!
    await transitionRegistration(payload, {
      registrationId: regOldest.id,
      to: 'CONTACTED',
      reason: 'Đã gọi báo có lớp mới',
      user: consultantA,
    })

    const refreshedAdminList = await getClassWaitlistCallList(payload, {
      classId: createdFromWaitlist.id,
      user: admin,
    })
    expect(refreshedAdminList?.items.map((item) => item.id)).toEqual([regMiddle.id, regAnyMonth.id])
  })

  it('E6-02 #6 fix: hides past-month groups from ready/almost-ready blocks, reports pastMonthCount, and filters month=past in registration list', async () => {
    const { admin, locHanoi, courseFpv } = await seedFixture()
    // Fixed now: 2027-01-01 00:00:00 VN (= 2026-12-31T17:00:00.000Z)
    const nowJan1Vn = new Date('2026-12-31T17:00:00.000Z')

    // 3 WAITING tickets in 2026-12 (PAST as of 2027-01-01 VN, threshold = 3)
    for (let i = 1; i <= 3; i += 1) {
      await payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'waitlist',
          status: 'WAITING',
          fullName: `Khách Quá Hạn ${i}`,
          phone: `091440000${i}`,
          course: courseFpv.id,
          preferredLocation: locHanoi.id,
          preferredMonth: '2026-12',
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      })
    }

    // 1 future ticket in 2027-02
    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'waitlist',
        status: 'WAITING',
        fullName: 'Khách Tháng Tương Lai',
        phone: '0914400099',
        course: courseFpv.id,
        preferredLocation: locHanoi.id,
        preferredMonth: '2027-02',
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    const dashData = await getDashboardWaitlistGroups(payload, { user: admin, now: nowJan1Vn })
    expect(dashData).not.toBeNull()
    expect(dashData?.readyGroups).toHaveLength(0)
    expect(dashData?.almostReadyGroups).toHaveLength(0)
    expect(dashData?.pastMonthCount).toBe(3)
    expect(dashData?.pastMonthListHref).toBe(
      '/admin/collections/registrations?status=WAITING&month=past',
    )

    // Filtered list with month='past' returns ONLY the 3 past-month tickets
    const pastList = await queryRegistrationListWorkspace(payload, {
      user: admin,
      filters: {
        status: 'WAITING',
        preferredMonth: 'past',
      },
      now: nowJan1Vn,
    })
    expect(pastList?.totalDocs).toBe(3)
    expect(pastList?.docs.every((row) => row.phone.startsWith('091440000'))).toBe(true)
  })
})
