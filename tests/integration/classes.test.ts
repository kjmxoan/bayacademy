import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { computeClassStatus } from '@/domain/class'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

async function seedCourseLocationInstructor() {
  const location = await payload.create({
    collection: 'locations',
    data: {
      name: 'Sân bay Hòa Lạc',
      slug: '',
      city: 'Hà Nội',
      active: true,
    },
    overrideAccess: true,
  })

  const instructor = await payload.create({
    collection: 'people',
    data: {
      name: 'Nguyễn Đức Ánh',
      slug: '',
      kind: ['instructor'],
      _status: 'published',
    },
    overrideAccess: true,
  })

  const course = await payload.create({
    collection: 'courses',
    data: {
      title: 'FPV Cinematic Cơ Bản',
      slug: '',
      acceptsWaitlist: true,
      referencePriceVnd: 7500000,
      _status: 'published',
    },
    overrideAccess: true,
  })

  return { course, location, instructor }
}

describe('E1-03 — classes collection (permissions, drafts, UTC dates, validations)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('enforces docs/05 permissions: admin CRUD, editor CRU (cannot delete even draft), consultant R, guest R published only', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })
    const { course, location, instructor } = await seedCourseLocationInstructor()

    // Editor creates a draft class; blank name is auto-suggested in VN timezone
    const draftClass = await payload.create({
      collection: 'classes',
      draft: true,
      data: {
        course: course.id,
        name: '',
        location: location.id,
        // 2027-03-10 00:00:00 VN (+07:00) -> stored as canonical UTC ISO 2027-03-09T17:00:00.000Z
        startDate: '2027-03-10T00:00:00+07:00',
        endDate: '2027-03-12T00:00:00+07:00',
        registrationDeadline: '2027-03-08T00:00:00+07:00',
        scheduleNote: 'Thứ 7–CN, 8:00–11:30',
        instructors: [instructor.id],
        capacity: 10,
        priceVnd: 7500000,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftClass.name).toBe('FPV Cinematic Cơ Bản – Sân bay Hòa Lạc – 03/2027')
    expect(draftClass.startDate).toBe('2027-03-09T17:00:00.000Z')
    expect(draftClass.endDate).toBe('2027-03-11T17:00:00.000Z')
    expect(draftClass.registrationDeadline).toBe('2027-03-07T17:00:00.000Z')
    expect(draftClass._status).toBe('draft')
    expect(draftClass.manuallyClosed).toBe(false)
    expect(draftClass.postponed).toBe(false)

    // Anonymous guest CANNOT see draft class
    const guestBeforePublish = await payload.find({
      collection: 'classes',
      overrideAccess: false,
    })
    expect(guestBeforePublish.totalDocs).toBe(0)

    // Consultant CAN read draft class, CANNOT create/update/delete
    const consultantList = await payload.find({
      collection: 'classes',
      user: consultant,
      overrideAccess: false,
    })
    expect(consultantList.totalDocs).toBe(1)

    for (const deniedActor of [consultant, undefined]) {
      await expect(
        payload.create({
          collection: 'classes',
          data: {
            course: course.id,
            name: 'Blocked class',
            location: location.id,
            startDate: parseVnDateTime('2027-04-01').toISOString(),
            capacity: 8,
            priceVnd: 5000000,
            _status: 'published',
          },
          user: deniedActor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.update({
          collection: 'classes',
          id: draftClass.id,
          data: { scheduleNote: 'Blocked update' },
          user: deniedActor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.delete({
          collection: 'classes',
          id: draftClass.id,
          user: deniedActor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    // Editor CANNOT delete even a draft class (docs/05: classes -> editor CRU only)
    await expect(
      payload.delete({
        collection: 'classes',
        id: draftClass.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor CAN update and publish class
    const publishedClass = await payload.update({
      collection: 'classes',
      id: draftClass.id,
      data: {
        name: 'FPV K01 – Hòa Lạc',
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedClass._status).toBe('published')
    expect(publishedClass.name).toBe('FPV K01 – Hòa Lạc')

    // Anonymous guest now sees published class
    const guestAfterPublish = await payload.find({
      collection: 'classes',
      overrideAccess: false,
    })
    expect(guestAfterPublish.totalDocs).toBe(1)
    expect(guestAfterPublish.docs[0]?.id).toBe(publishedClass.id)

    // Integrates cleanly with SiteSettings.thresholds.almostFullSeats and computeClassStatus
    const settings = await payload.findGlobal({
      slug: 'site-settings',
      overrideAccess: true,
    })
    const status = computeClassStatus(publishedClass, {
      now: parseVnDateTime('2027-03-01', '12:00:00'),
      seatsTaken: 8,
      almostFullSeats: settings.thresholds.almostFullSeats,
    })
    expect(status.publishStatus).toBe('published')
    expect(status.progressStatus).toBe('upcoming')
    expect(status.enrollmentStatus).toBe('almost_full')
    expect(status.seatsLeft).toBe(2)

    // Editor still CANNOT delete published class
    await expect(
      payload.delete({
        collection: 'classes',
        id: publishedClass.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CAN delete class
    const deleted = await payload.delete({
      collection: 'classes',
      id: publishedClass.id,
      user: admin,
      overrideAccess: false,
    })
    expect(deleted.id).toBe(publishedClass.id)
  })

  it('validates endDate >= startDate, capacity >= 1 integer, and non-negative integer priceVnd', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const { course, location } = await seedCourseLocationInstructor()

    // Rejects endDate earlier than startDate on create
    await expect(
      payload.create({
        collection: 'classes',
        data: {
          course: course.id,
          name: 'Lớp lỗi ngày',
          location: location.id,
          startDate: parseVnDateTime('2027-05-10').toISOString(),
          endDate: parseVnDateTime('2027-05-09').toISOString(),
          capacity: 10,
          priceVnd: 5000000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Rejects invalid capacities (0, negative, decimal)
    for (const badCapacity of [0, -3, 5.5]) {
      await expect(
        payload.create({
          collection: 'classes',
          data: {
            course: course.id,
            name: `Lớp sức chứa lỗi ${String(badCapacity)}`,
            location: location.id,
            startDate: parseVnDateTime('2027-05-10').toISOString(),
            capacity: badCapacity,
            priceVnd: 5000000,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    // Rejects negative or decimal priceVnd
    for (const badPrice of [-1, -100000, 1500.5]) {
      await expect(
        payload.create({
          collection: 'classes',
          data: {
            course: course.id,
            name: `Lớp giá lỗi ${String(badPrice)}`,
            location: location.id,
            startDate: parseVnDateTime('2027-05-10').toISOString(),
            capacity: 10,
            priceVnd: badPrice,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    // Allows same-day startDate === endDate and free class (priceVnd = 0)
    const validClass = await payload.create({
      collection: 'classes',
      data: {
        course: course.id,
        name: 'Workshop Bay Thử 1 Ngày',
        location: location.id,
        startDate: parseVnDateTime('2027-05-10').toISOString(),
        endDate: parseVnDateTime('2027-05-10').toISOString(),
        capacity: 1,
        priceVnd: 0,
        postponed: true,
        postponedNote: 'Hoãn sang tuần sau do thời tiết.',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(validClass.capacity).toBe(1)
    expect(validClass.priceVnd).toBe(0)
    expect(validClass.postponed).toBe(true)
    expect(validClass.postponedNote).toBe('Hoãn sang tuần sau do thời tiết.')

    // Rejects moving startDate past existing endDate on partial update
    await expect(
      payload.update({
        collection: 'classes',
        id: validClass.id,
        data: {
          startDate: parseVnDateTime('2027-05-15').toISOString(),
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Rejects setting endDate before existing startDate on partial update
    await expect(
      payload.update({
        collection: 'classes',
        id: validClass.id,
        data: {
          endDate: parseVnDateTime('2027-05-05').toISOString(),
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Allows clearing optional endDate (null) and moving startDate freely
    const updatedClass = await payload.update({
      collection: 'classes',
      id: validClass.id,
      data: {
        startDate: parseVnDateTime('2027-05-15').toISOString(),
        endDate: null,
        manuallyClosed: true,
      },
      user: admin,
      overrideAccess: false,
    })
    expect(updatedClass.endDate).toBeNull()
    expect(updatedClass.manuallyClosed).toBe(true)
  })
})
