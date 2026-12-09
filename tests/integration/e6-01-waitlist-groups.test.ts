import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { UNSPECIFIED_LOCATION_LABEL } from '@/domain/waitlist'
import { queryRegistrationListWorkspace } from '@/lib/registration-workspace'
import { getDashboardWaitlistGroups } from '@/lib/waitlist-dashboard'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E6-01 + E6-02 — Waitlist SQL aggregation, Dashboard ready/almost-ready groups, RBAC & pre-filtered list (BR-WL-01/02, AC-WL-01/02/03/05)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedWaitlistFixture() {
    const [admin, consultantA, consultantB, editor, inactiveAdmin] = await Promise.all([
      createUser(payload, {
        email: 'admin-e6-01@bayacademy.vn',
        name: 'Quản Trị E6-01',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e6-01@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e6-01@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e6-01@bayacademy.vn',
        name: 'Biên Tập E6-01',
        roles: ['editor'],
        active: true,
      }),
      createUser(payload, {
        email: 'inactive-admin-e6-01@bayacademy.vn',
        name: 'Quản Trị Đã Khóa',
        roles: ['admin'],
        active: false,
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
        data: {
          name: 'Hà Nội',
          slug: 'ha-noi-e6-01',
          city: 'Hà Nội',
          active: true,
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'locations',
        data: {
          name: 'TP.HCM',
          slug: 'tp-hcm-e6-01',
          city: 'TP.HCM',
          active: true,
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    const [courseFpv, courseCustomThreshold] = await Promise.all([
      payload.create({
        collection: 'courses',
        data: {
          title: 'FPV Cơ bản',
          slug: 'fpv-co-ban-e6-01',
          acceptsWaitlist: true,
          availableLocations: [locHanoi.id, locHcm.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'courses',
        data: {
          title: 'Dù lượn Nâng cao',
          slug: 'du-luon-nang-cao-e6-01',
          acceptsWaitlist: true,
          waitlistThreshold: 3,
          availableLocations: [locHanoi.id, locHcm.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    return {
      admin,
      consultantA,
      consultantB,
      editor,
      inactiveAdmin,
      locHanoi,
      locHcm,
      courseFpv,
      courseCustomThreshold,
    }
  }

  async function createWaitingReg(params: {
    phone: string
    fullName: string
    courseId: number
    locationId?: number | null
    preferredMonth?: string | null
    status?: 'WAITING' | 'NEW' | 'CONTACTED' | 'HELD' | 'PAID'
    assignedToId?: number | null
  }) {
    return payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'waitlist',
        status: params.status ?? 'WAITING',
        fullName: params.fullName,
        phone: params.phone,
        course: params.courseId,
        ...(params.locationId ? { preferredLocation: params.locationId } : {}),
        ...(params.preferredMonth ? { preferredMonth: params.preferredMonth } : {}),
        ...(params.assignedToId ? { assignedTo: params.assignedToId } : {}),
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })
  }

  it('AC-WL-01, AC-WL-02, AC-WL-05: aggregates WAITING groups accurately, excludes non-WAITING, enforces RBAC & zero PII, and never mutates data', async () => {
    const {
      admin,
      consultantA,
      consultantB,
      editor,
      inactiveAdmin,
      locHanoi,
      locHcm,
      courseFpv,
      courseCustomThreshold,
    } = await seedWaitlistFixture()

    // AC-WL-01: 5 WAITING tickets for FPV Cơ bản, Hà Nội, 2027-01 (5 distinct phones), threshold 5 -> READY
    await createWaitingReg({
      phone: '0911100001',
      fullName: 'Khách Chờ Một',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      assignedToId: consultantA.id,
    })
    await createWaitingReg({
      phone: '0911100002',
      fullName: 'Khách Chờ Hai',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      assignedToId: consultantA.id,
    })
    await createWaitingReg({
      phone: '0911100003',
      fullName: 'Khách Chờ Ba',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      assignedToId: consultantB.id,
    })
    await createWaitingReg({
      phone: '0911100004',
      fullName: 'Khách Chờ Bốn',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
    })
    // 5th ticket is "Bất kỳ tháng" -> still counts into 2027-01 (BR-WL-02 / AC-WL-02)
    await createWaitingReg({
      phone: '0911100005',
      fullName: 'Khách Chờ Bất Kỳ',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: null,
    })

    // Non-WAITING tickets on same group -> MUST NOT inflate count
    await createWaitingReg({
      phone: '0911100006',
      fullName: 'Khách NEW Không Tính',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      status: 'NEW',
    })
    await createWaitingReg({
      phone: '0911100007',
      fullName: 'Khách CONTACTED Không Tính',
      courseId: courseFpv.id,
      locationId: locHanoi.id,
      preferredMonth: '2027-01',
      status: 'CONTACTED',
    })

    // AC-WL-05: Course with waitlistThreshold = 3, 3 WAITING tickets with NO preferredLocation -> READY in "Chưa chọn địa điểm"
    await createWaitingReg({
      phone: '0912200001',
      fullName: 'Khách Dù Lượn 1',
      courseId: courseCustomThreshold.id,
      locationId: null,
      preferredMonth: '2027-02',
    })
    await createWaitingReg({
      phone: '0912200002',
      fullName: 'Khách Dù Lượn 2',
      courseId: courseCustomThreshold.id,
      locationId: null,
      preferredMonth: '2027-02',
    })
    await createWaitingReg({
      phone: '0912200003',
      fullName: 'Khách Dù Lượn 3',
      courseId: courseCustomThreshold.id,
      locationId: null,
      preferredMonth: '2027-02',
    })

    // Almost-ready group: FPV Cơ bản, TP.HCM, 2027-03 -> 3 / 5 (60%)
    await createWaitingReg({
      phone: '0913300001',
      fullName: 'Khách HCM 1',
      courseId: courseFpv.id,
      locationId: locHcm.id,
      preferredMonth: '2027-03',
    })
    await createWaitingReg({
      phone: '0913300002',
      fullName: 'Khách HCM 2',
      courseId: courseFpv.id,
      locationId: locHcm.id,
      preferredMonth: '2027-03',
    })
    await createWaitingReg({
      phone: '0913300003',
      fullName: 'Khách HCM 3',
      courseId: courseFpv.id,
      locationId: locHcm.id,
      preferredMonth: '2027-03',
    })

    // RBAC: Editor, Guest, and Inactive Admin MUST receive null
    expect(await getDashboardWaitlistGroups(payload, { user: editor })).toBeNull()
    expect(await getDashboardWaitlistGroups(payload, { user: null })).toBeNull()
    expect(await getDashboardWaitlistGroups(payload, { user: inactiveAdmin })).toBeNull()

    // Admin & Consultant BOTH receive the aggregated waitlist groups; ONLY Admin receives createClassHref
    const adminData = await getDashboardWaitlistGroups(payload, { user: admin })
    const consultantData = await getDashboardWaitlistGroups(payload, { user: consultantA })

    expect(adminData).not.toBeNull()
    expect(consultantData).not.toBeNull()
    expect(adminData?.isAdmin).toBe(true)
    expect(consultantData?.isAdmin).toBe(false)
    expect(adminData?.readyGroups.every((g) => Boolean(g.createClassHref))).toBe(true)
    expect(consultantData?.readyGroups.every((g) => g.createClassHref === null)).toBe(true)
    expect(
      consultantData?.readyGroups.map((g) => ({ key: g.groupKey, count: g.memberCount })),
    ).toEqual(adminData?.readyGroups.map((g) => ({ key: g.groupKey, count: g.memberCount })))

    expect(adminData?.defaultThreshold).toBe(5)
    expect(adminData?.readyGroups).toHaveLength(2)

    // Sorted by nearest month: 2027-01 before 2027-02
    expect(adminData?.readyGroups[0]).toMatchObject({
      courseId: courseFpv.id,
      courseTitle: 'FPV Cơ bản',
      locationId: locHanoi.id,
      locationName: 'Hà Nội',
      preferredMonth: '2027-01',
      monthLabel: 'Tháng 01/2027',
      memberCount: 5,
      threshold: 5,
      isReady: true,
      listHref: `/admin/collections/registrations?status=WAITING&course=${courseFpv.id}&location=${locHanoi.id}&month=2027-01&includeAnyMonth=1`,
    })

    expect(adminData?.readyGroups[1]).toMatchObject({
      courseId: courseCustomThreshold.id,
      courseTitle: 'Dù lượn Nâng cao',
      locationId: null,
      locationName: UNSPECIFIED_LOCATION_LABEL,
      preferredMonth: '2027-02',
      monthLabel: 'Tháng 02/2027',
      memberCount: 3,
      threshold: 3,
      isReady: true,
      listHref: `/admin/collections/registrations?status=WAITING&course=${courseCustomThreshold.id}&location=none&month=2027-02&includeAnyMonth=1`,
    })

    // Almost-ready group: 3 / 5 = 60%
    expect(adminData?.almostReadyGroups).toHaveLength(1)
    expect(adminData?.almostReadyGroups[0]).toMatchObject({
      courseId: courseFpv.id,
      locationId: locHcm.id,
      locationName: 'TP.HCM',
      preferredMonth: '2027-03',
      monthLabel: 'Tháng 03/2027',
      memberCount: 3,
      threshold: 5,
      isAlmostReady: true,
    })

    // ZERO customer PII in serialized dashboard data
    const serialized = JSON.stringify(adminData)
    expect(serialized).not.toContain('Khách Chờ')
    expect(serialized).not.toContain('0911100001')
    expect(serialized).not.toContain('0912200001')
    expect(serialized).not.toContain('0913300001')

    // Strictly read-only: zero classes created, WAITING tickets unchanged
    const classesCount = await payload.count({ collection: 'classes', overrideAccess: true })
    expect(classesCount.totalDocs).toBe(0)
    const waitingCount = await payload.count({
      collection: 'registrations',
      where: { status: { equals: 'WAITING' } },
      overrideAccess: true,
    })
    expect(waitingCount.totalDocs).toBe(11)

    // Pre-filtered registration list ("Xem danh sách") returns all 5 members (4 specific + 1 any-month) for Admin
    const adminFilteredList = await queryRegistrationListWorkspace(payload, {
      user: admin,
      filters: {
        status: 'WAITING',
        courseId: courseFpv.id,
        preferredLocationId: locHanoi.id,
        preferredMonth: '2027-01',
        includeAnyMonth: true,
      },
    })
    expect(adminFilteredList?.totalDocs).toBe(5)

    // Consultant A opening the same pre-filtered list STILL only sees own + unassigned (excludes Consultant B's ticket!)
    const consultantFilteredList = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: {
        status: 'WAITING',
        courseId: courseFpv.id,
        preferredLocationId: locHanoi.id,
        preferredMonth: '2027-01',
        includeAnyMonth: true,
      },
    })
    expect(consultantFilteredList?.totalDocs).toBe(4)
    expect(consultantFilteredList?.docs.some((d) => d.phone === '0911100003')).toBe(false)

    // Filtering by location='none' finds the 3 unspecified-location tickets
    const noLocationList = await queryRegistrationListWorkspace(payload, {
      user: admin,
      filters: {
        status: 'WAITING',
        courseId: courseCustomThreshold.id,
        preferredLocationId: 'none',
        preferredMonth: '2027-02',
        includeAnyMonth: true,
      },
    })
    expect(noLocationList?.totalDocs).toBe(3)

    // Filtering by month='any' finds ONLY the flexible-month ticket
    const anyMonthList = await queryRegistrationListWorkspace(payload, {
      user: admin,
      filters: {
        status: 'WAITING',
        courseId: courseFpv.id,
        preferredLocationId: locHanoi.id,
        preferredMonth: 'any',
      },
    })
    expect(anyMonthList?.totalDocs).toBe(1)
    expect(anyMonthList?.docs[0]?.phone).toBe('0911100005')
  })

  it('restricts editing course.waitlistThreshold to admin only (editor cannot set or modify it)', async () => {
    const { admin, editor, courseCustomThreshold } = await seedWaitlistFixture()

    // Editor tries to change waitlistThreshold from 3 -> 9 -> field-level access keeps 3 unchanged
    const editorUpdate = await payload.update({
      collection: 'courses',
      id: courseCustomThreshold.id,
      data: {
        summary: 'Biên tập viên cập nhật mô tả khóa học.',
        waitlistThreshold: 9,
      },
      user: editor,
      overrideAccess: false,
    })
    expect(editorUpdate.summary).toBe('Biên tập viên cập nhật mô tả khóa học.')
    expect(editorUpdate.waitlistThreshold).toBe(3)

    // Editor creating a draft course with waitlistThreshold -> field stripped (remains null/undefined)
    const editorDraft = await payload.create({
      collection: 'courses',
      draft: true,
      data: {
        title: 'Khóa Nháp Của Biên Tập',
        slug: 'khoa-nhap-bien-tap-e6',
        acceptsWaitlist: true,
        waitlistThreshold: 2,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(editorDraft.waitlistThreshold ?? null).toBeNull()

    // Admin CAN update waitlistThreshold cleanly
    const adminUpdate = await payload.update({
      collection: 'courses',
      id: courseCustomThreshold.id,
      data: { waitlistThreshold: 4 },
      user: admin,
      overrideAccess: false,
    })
    expect(adminUpdate.waitlistThreshold).toBe(4)
  })
})
