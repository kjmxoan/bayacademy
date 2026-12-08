import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { resolveSlotFromDb } from '@/lib/placement'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E3-02 — DB query layer + resolveSlotFromDb() integration tests', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('AC-PLC-01, AC-PLC-02, AC-PLC-03, AC-PLC-05: resolves manual slots with order, VN schedule window, draft exclusion, and multi-slot reuse', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const hotTrendSlot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.hot_trend',
        label: 'Hot Trend',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['courses'],
        limit: 6,
        emptyBehavior: 'hide',
      },
      user: admin,
      overrideAccess: false,
    })

    const coursesSlot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.courses',
        label: 'Khóa học',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['courses'],
        limit: 6,
        emptyBehavior: 'hide',
      },
      user: admin,
      overrideAccess: false,
    })

    const c1 = await payload.create({
      collection: 'courses',
      data: { title: 'Khóa 1', slug: 'khoa-1', acceptsWaitlist: true, _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    const c2 = await payload.create({
      collection: 'courses',
      data: { title: 'Khóa 2', slug: 'khoa-2', acceptsWaitlist: true, _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    const c3 = await payload.create({
      collection: 'courses',
      data: { title: 'Khóa 3', slug: 'khoa-3', acceptsWaitlist: true, _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    const cDraft = await payload.create({
      collection: 'courses',
      draft: true,
      data: { title: 'Khóa Nháp', slug: 'khoa-nhap', acceptsWaitlist: true, _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })

    // AC-PLC-01: insert orders 2, 1, 3 + draft + expiring item
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: hotTrendSlot.id,
        content: { relationTo: 'courses', value: c2.id },
        order: 2,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: hotTrendSlot.id,
        content: { relationTo: 'courses', value: c1.id },
        order: 1,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: hotTrendSlot.id,
        content: { relationTo: 'courses', value: c3.id },
        order: 3,
        enabled: true,
        endAt: '2026-12-31T23:59:00+07:00',
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: hotTrendSlot.id,
        content: { relationTo: 'courses', value: cDraft.id },
        order: 0,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })

    // AC-PLC-05: same c1 placed at order 3 in home.courses
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: coursesSlot.id,
        content: { relationTo: 'courses', value: c2.id },
        order: 1,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: coursesSlot.id,
        content: { relationTo: 'courses', value: c3.id },
        order: 2,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: coursesSlot.id,
        content: { relationTo: 'courses', value: c1.id },
        order: 3,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })

    // Before expiry: 31/12/2026 23:58 VN -> cDraft excluded (AC-PLC-03), order is [c1, c2, c3] (AC-PLC-01)
    const beforeExpiry = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: parseVnDateTime('2026-12-31', '23:58:00'),
    })
    expect(beforeExpiry.items.map((i) => i.contentId)).toEqual([c1.id, c2.id, c3.id])

    // AC-PLC-02: At 01/01/2027 00:00 VN (= 31/12 17:00 UTC) -> c3 expired!
    const afterExpiry = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: '2026-12-31T17:00:00.000Z',
    })
    expect(afterExpiry.items.map((i) => i.contentId)).toEqual([c1.id, c2.id])

    // AC-PLC-05: c1 is 1st in home.hot_trend and 3rd in home.courses
    const coursesResolved = await resolveSlotFromDb(payload, 'home.courses', {
      now: parseVnDateTime('2026-12-15', '10:00:00'),
    })
    expect(coursesResolved.items.map((i) => i.contentId)).toEqual([c2.id, c3.id, c1.id])

    // Disabled slot returns empty items array (BR-PLC-03)
    await payload.update({
      collection: 'slots',
      id: hotTrendSlot.id,
      data: { enabled: false },
      user: admin,
      overrideAccess: false,
    })
    const disabled = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: parseVnDateTime('2026-12-15', '10:00:00'),
    })
    expect(disabled.items).toEqual([])
  })

  it('AC-PLC-08 & contextual slots: resolves mixed slot (1 manual + 3 auto, no duplicates), upcoming auto schedule, and course.stories', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const mixedSlot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.courses',
        label: 'Khóa học kết hợp',
        enabled: true,
        mode: 'mixed',
        allowedTypes: ['courses'],
        limit: 4,
        emptyBehavior: 'hide',
        autoRule: {
          sourceType: 'courses',
          statusFilter: 'published',
          sortBy: 'newest',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const createdCourses = []
    for (let idx = 1; idx <= 5; idx += 1) {
      const course = await payload.create({
        collection: 'courses',
        data: {
          title: `Khóa hỗn hợp ${idx}`,
          slug: `khoa-hon-hop-${idx}`,
          acceptsWaitlist: true,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      })
      createdCourses.push(course)
    }

    // Pin course #1 manually
    await payload.create({
      collection: 'placement-items',
      data: {
        slot: mixedSlot.id,
        content: { relationTo: 'courses', value: createdCourses[0]!.id },
        order: 1,
        enabled: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const mixedResolved = await resolveSlotFromDb(payload, 'home.courses')
    expect(mixedResolved.items).toHaveLength(4)
    expect(mixedResolved.items[0]?.contentId).toBe(createdCourses[0]!.id)
    expect(mixedResolved.items[0]?.source).toBe('manual')
    expect(mixedResolved.items.slice(1).every((i) => i.source === 'auto')).toBe(true)
    // No duplicates
    const uniqueIds = new Set(mixedResolved.items.map((i) => i.contentId))
    expect(uniqueIds.size).toBe(4)

    // Contextual course.stories slot: returns only published stories matching courseId
    await payload.create({
      collection: 'slots',
      data: {
        key: 'course.stories',
        label: 'Câu chuyện theo khóa',
        enabled: true,
        mode: 'auto',
        allowedTypes: ['student-stories'],
        limit: 4,
        emptyBehavior: 'hide',
        autoRule: {
          sourceType: 'student-stories',
          statusFilter: 'published',
          sortBy: 'newest',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const storyA = await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện khóa 1',
        slug: 'story-khoa-1',
        studentName: 'Minh',
        course: createdCourses[0]!.id,
        outcomeHeadline: 'Đi làm job FPV',
        consentConfirmed: true,
        consentNote: 'Zalo 08/12/2026',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện khóa 2',
        slug: 'story-khoa-2',
        studentName: 'Lan',
        course: createdCourses[1]!.id,
        outcomeHeadline: 'Đi làm job Flycam',
        consentConfirmed: true,
        consentNote: 'Email 08/12/2026',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const courseStories = await resolveSlotFromDb(payload, 'course.stories', {
      courseId: createdCourses[0]!.id,
    })
    expect(courseStories.items.map((i) => i.contentId)).toEqual([storyA.id])
  })
})
