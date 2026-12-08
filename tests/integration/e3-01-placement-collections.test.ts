import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { seedSampleData } from '@/seed/seed'
import { DEFAULT_SLOT_KEYS } from '@/seed/slots'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds = new Set<number>()

async function cleanupCreatedMedia(): Promise<void> {
  for (const id of Array.from(createdMediaIds)) {
    await payload
      .delete({
        collection: 'media',
        id,
        overrideAccess: true,
      })
      .catch(() => {})
    createdMediaIds.delete(id)
  }
}

describe('E3-01 — Slots & PlacementItems collections, validation, permissions & default seed', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await destroyTestPayload(payload)
  })

  it('enforces docs/05 permissions (admin/editor CRUD, consultant & guest denied) and validates allowedTypes + UTC schedule', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    // Editor can CRUD slots and placement-items
    const slot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.test_courses',
        label: 'Khối thử nghiệm khóa học',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['courses'],
        limit: 4,
        emptyBehavior: 'hide',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(slot.key).toBe('home.test_courses')

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa học thử placement',
        slug: 'khoa-thu-placement',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const post = await payload.create({
      collection: 'posts',
      data: {
        title: 'Bài viết không thuộc allowedTypes',
        slug: 'bai-viet-khong-hop-le',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    // Disallowed content type for slot is rejected
    await expect(
      payload.create({
        collection: 'placement-items',
        data: {
          slot: slot.id,
          content: { relationTo: 'posts', value: post.id },
          order: 1,
          enabled: true,
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Invalid schedule (endAt <= startAt) is rejected
    await expect(
      payload.create({
        collection: 'placement-items',
        data: {
          slot: slot.id,
          content: { relationTo: 'courses', value: course.id },
          order: 1,
          enabled: true,
          startAt: '2026-12-31T23:59:00+07:00',
          endAt: '2026-12-31T23:59:00+07:00',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Valid polymorphic placement item with VN timestamps normalized to UTC ISO
    const item = await payload.create({
      collection: 'placement-items',
      data: {
        slot: slot.id,
        content: { relationTo: 'courses', value: course.id },
        order: 1,
        enabled: true,
        startAt: '2026-12-01T00:00:00+07:00',
        endAt: '2026-12-31T23:59:00+07:00',
        note: 'Chiến dịch tháng 12',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(item.startAt).toBe('2026-11-30T17:00:00.000Z')
    expect(item.endAt).toBe('2026-12-31T16:59:00.000Z')

    // Consultant and guest are denied reading/creating slots and placement-items
    await expect(
      payload.find({ collection: 'slots', user: consultant, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(payload.find({ collection: 'slots', overrideAccess: false })).rejects.toThrow()
    await expect(
      payload.find({ collection: 'placement-items', user: consultant, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.find({ collection: 'placement-items', overrideAccess: false }),
    ).rejects.toThrow()

    // Editor CAN delete placement-item and slot (per docs/05: editor CRUD on slots & placement-items)
    await payload.delete({
      collection: 'placement-items',
      id: item.id,
      user: editor,
      overrideAccess: false,
    })
    await payload.delete({
      collection: 'slots',
      id: slot.id,
      user: editor,
      overrideAccess: false,
    })
  })

  it('seeds all 12 default homepage and course slots idempotently', async () => {
    const first = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    for (const id of first.media.ids) {
      createdMediaIds.add(id)
    }

    const slots = await payload.find({
      collection: 'slots',
      limit: 50,
      overrideAccess: true,
    })

    const keys = slots.docs.map((doc) => doc.key).sort()
    expect(keys).toEqual([...DEFAULT_SLOT_KEYS].sort())
    expect(keys).toHaveLength(12)

    // Running seed twice creates 0 duplicate slots
    const second = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    for (const id of second.media.ids) {
      createdMediaIds.add(id)
    }
    expect(second.slots.created).toBe(0)
    expect(second.slots.reused).toBe(12)
  })
})
