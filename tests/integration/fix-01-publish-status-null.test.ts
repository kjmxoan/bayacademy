import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadAdminTodayTasks } from '@/lib/admin-dashboard'
import { loadManualRegistrationFormOptions } from '@/lib/registration-manual'
import { getRecentWaitlistOpenedClasses } from '@/lib/waitlist-class'
import { seedStarterContent } from '@/seed/seed'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

// Fixed anchor "now": 2026-12-15 10:00:00 VN (= 2026-12-15T03:00:00.000Z)
// 14-day VN window: [2026-12-15 00:00 VN, 2026-12-30 00:00 VN)
const FIXED_NOW = new Date('2026-12-15T03:00:00.000Z')

describe('FIX-01 — NULL publishStatus handling in Dashboard upcoming classes, manual form, waitlist list & starter seed (integration)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('counts published class with publishStatus=NULL starting in 5 days, while excluding cancelled, hidden, draft, and >14-day classes', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin FIX01' })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Sân bay Hòa Lạc FIX01', slug: 'hoa-lac-fix01', city: 'Hà Nội', active: true },
      overrideAccess: true,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam FIX01',
        slug: 'khoa-flycam-fix01',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      overrideAccess: true,
    })

    // 1. Target class: publishStatus = NULL (omitted), _status = published, starts in +5 days (2026-12-20 VN)
    const nullStatusIn5Days = await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp NULL publishStatus +5 ngày',
        course: course.id,
        location: location.id,
        startDate: '2026-12-20T01:00:00.000Z',
        endDate: '2026-12-22T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        _status: 'published',
      },
      overrideAccess: true,
    })
    expect(nullStatusIn5Days.publishStatus ?? null).toBeNull()

    // 2. Cancelled class starting in +5 days -> MUST NOT be counted
    await payload.create({
      collection: 'classes',
      context: { allowClassCancel: true },
      data: {
        name: 'Lớp Đã Hủy +5 ngày',
        course: course.id,
        location: location.id,
        startDate: '2026-12-20T01:00:00.000Z',
        endDate: '2026-12-22T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        publishStatus: 'cancelled',
        _status: 'published',
      },
      overrideAccess: true,
    })

    // 3. Hidden class starting in +5 days -> MUST NOT be counted
    await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Đang Ẩn +5 ngày',
        course: course.id,
        location: location.id,
        startDate: '2026-12-20T01:00:00.000Z',
        endDate: '2026-12-22T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        publishStatus: 'hidden',
        _status: 'published',
      },
      overrideAccess: true,
    })

    // 4. Draft class (_status = draft, publishStatus = NULL) starting in +5 days -> MUST NOT be counted
    await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Bản Nháp +5 ngày',
        course: course.id,
        location: location.id,
        startDate: '2026-12-20T01:00:00.000Z',
        endDate: '2026-12-22T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        _status: 'draft',
      },
      overrideAccess: true,
    })

    // 5. Published class with publishStatus = NULL outside 14-day window (+20 days = 2027-01-04) -> MUST NOT be counted
    await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Ngoài 14 Ngày (+20 ngày)',
        course: course.id,
        location: location.id,
        startDate: '2027-01-04T01:00:00.000Z',
        endDate: '2027-01-06T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Dashboard counts EXACTLY 1 (only nullStatusIn5Days)
    const todayTasks = await loadAdminTodayTasks(payload, {
      user: admin,
      overdueCount: 0,
      now: FIXED_NOW,
    })

    expect(todayTasks.upcomingClassesCount).toBe(1)
    expect(todayTasks.upcomingClasses.map((c) => c.id)).toEqual([nullStatusIn5Days.id])

    // Adding an explicit publishStatus='published' class inside 14 days (+14 days = 2026-12-29 VN) bumps count to 2
    const explicitPublishedIn14Days = await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Explicit Published +14 ngày',
        course: course.id,
        location: location.id,
        startDate: '2026-12-29T01:00:00.000Z',
        endDate: '2026-12-30T09:00:00.000Z',
        capacity: 10,
        priceVnd: 5_000_000,
        publishStatus: 'published',
        _status: 'published',
      },
      overrideAccess: true,
    })

    const todayTasks2 = await loadAdminTodayTasks(payload, {
      user: admin,
      overdueCount: 0,
      now: FIXED_NOW,
    })

    expect(todayTasks2.upcomingClassesCount).toBe(2)
    expect(todayTasks2.upcomingClasses.map((c) => c.id)).toEqual([
      nullStatusIn5Days.id,
      explicitPublishedIn14Days.id,
    ])
  })

  it('includes publishStatus=NULL classes in manual registration form and recent waitlist-created classes while excluding cancelled/hidden', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin FIX01 Extra' })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'TP.HCM FIX01', slug: 'tphcm-fix01', city: 'TP.HCM', active: true },
      overrideAccess: true,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV FIX01',
        slug: 'khoa-fpv-fix01',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Published class with publishStatus = NULL in the future (2028) so `new Date()` always sees it upcoming
    const nullPublishedClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Manual NULL Status',
        course: course.id,
        location: location.id,
        startDate: '2028-06-15T01:00:00.000Z',
        endDate: '2028-06-17T09:00:00.000Z',
        capacity: 8,
        priceVnd: 6_000_000,
        _status: 'published',
      },
      overrideAccess: true,
    })

    const hiddenClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp Manual Hidden',
        course: course.id,
        location: location.id,
        startDate: '2028-06-15T01:00:00.000Z',
        capacity: 8,
        priceVnd: 6_000_000,
        publishStatus: 'hidden',
        _status: 'published',
      },
      overrideAccess: true,
    })

    const manualOptions = await loadManualRegistrationFormOptions(payload, admin)
    expect(manualOptions).not.toBeNull()
    const manualClassIds = manualOptions!.classes.map((c) => c.id)
    expect(manualClassIds).toContain(nullPublishedClass.id)
    expect(manualClassIds).not.toContain(hiddenClass.id)

    // Waitlist-created class with publishStatus = NULL must appear in getRecentWaitlistOpenedClasses
    const waitlistNullClass = await payload.create({
      collection: 'classes',
      context: { allowWaitlistOrigin: true },
      data: {
        name: 'Lớp Tạo Từ Nhóm Chờ (NULL status)',
        course: course.id,
        location: location.id,
        startDate: '2028-07-01T01:00:00.000Z',
        capacity: 8,
        priceVnd: 6_000_000,
        _status: 'draft',
        waitlistOrigin: {
          month: '2028-07',
          fromUnspecifiedLocation: false,
          createdFromGroupAt: '2026-12-15T03:00:00.000Z',
        },
      },
      overrideAccess: true,
    })
    expect(waitlistNullClass.publishStatus ?? null).toBeNull()

    // Cancelled waitlist-created class must NOT appear
    const waitlistCancelledClass = await payload.create({
      collection: 'classes',
      context: { allowWaitlistOrigin: true, allowClassCancel: true },
      data: {
        name: 'Lớp Tạo Từ Nhóm Chờ (Đã Hủy)',
        course: course.id,
        location: location.id,
        startDate: '2028-07-01T01:00:00.000Z',
        capacity: 8,
        priceVnd: 6_000_000,
        publishStatus: 'cancelled',
        _status: 'published',
        waitlistOrigin: {
          month: '2028-07',
          fromUnspecifiedLocation: false,
          createdFromGroupAt: '2026-12-15T04:00:00.000Z',
        },
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        code: '',
        fullName: 'Học viên Chờ FIX01',
        phone: '0909888777',
        course: course.id,
        preferredLocation: location.id,
        preferredMonth: '2028-07',
        type: 'waitlist',
        status: 'WAITING',
        source: 'web',
        consentConfirmed: true,
        consentAt: '2026-12-10T02:00:00.000Z',
        lastActivityAt: '2026-12-10T02:00:00.000Z',
      },
      overrideAccess: true,
    })

    const recentWaitlistClasses = await getRecentWaitlistOpenedClasses(payload, { user: admin })
    const recentIds = recentWaitlistClasses.map((item) => item.classId)
    expect(recentIds).toContain(waitlistNullClass.id)
    expect(recentIds).not.toContain(waitlistCancelledClass.id)
  })

  it('sets publishStatus="published" explicitly on all starter content classes so new seeded data has no NULL', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin Seed FIX01' })

    await seedStarterContent(payload, { now: FIXED_NOW, disableRevalidate: true })

    const seededClasses = await payload.find({
      collection: 'classes',
      limit: 20,
      depth: 0,
      overrideAccess: true,
    })
    expect(seededClasses.docs.length).toBeGreaterThanOrEqual(5)
    for (const cls of seededClasses.docs) {
      expect(cls.publishStatus).toBe('published')
    }

    // Starter seed creates classes at +5d and +14d from FIXED_NOW -> Dashboard counts 2!
    const todayTasks = await loadAdminTodayTasks(payload, {
      user: admin,
      overdueCount: 0,
      now: FIXED_NOW,
    })
    expect(todayTasks.upcomingClassesCount).toBe(2)
  })
})
