import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import * as cacheModule from '@/lib/cache'
import { resolveSlotFromDb } from '@/lib/placement'
import {
  addPlacementForContent,
  listPlacementsForContent,
  removePlacementForContent,
  updatePlacementForContent,
} from '@/lib/placement-drawer'

import { createMedia } from '../factories/media.factory'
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

describe('E3-05 — Placement Drawer service integration tests (BR-PLC-05)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
    vi.restoreAllMocks()
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await destroyTestPayload(payload)
  })

  it('adds, lists, updates order/enabled/schedule, and removes placement-items directly through the placement-items collection', async () => {
    const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập viên' })

    const hotTrendSlot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.hot_trend',
        label: 'Trang chủ — Đang được quan tâm',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['courses', 'posts', 'projects'],
        limit: 6,
        emptyBehavior: 'hide',
      },
      user: editor,
      overrideAccess: false,
    })

    const whyBaySlot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.why_bay',
        label: 'Trang chủ — Vì sao chọn BAY',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['pages', 'services'],
        limit: 4,
        emptyBehavior: 'hide',
      },
      user: editor,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Drawer Test',
        slug: 'khoa-fpv-drawer-test',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })

    const service = await payload.create({
      collection: 'services',
      data: {
        title: 'Dịch vụ xin phép bay Drawer Test',
        slug: 'dich-vu-drawer-test',
        ctaType: 'contact',
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })

    // Initial list for course: empty, availableSlots only includes hotTrendSlot (not whyBaySlot)
    const initialState = await listPlacementsForContent(payload, {
      collectionSlug: 'courses',
      docId: course.id,
      user: editor,
    })
    expect(initialState.canManage).toBe(true)
    expect(initialState.items).toEqual([])
    expect(initialState.availableSlots.map((s) => s.key)).toEqual(['home.hot_trend'])

    const revalidateSpy = vi.spyOn(cacheModule, 'revalidatePublicCache')

    // 1. Add placement via drawer -> writes directly into `placement-items` and triggers revalidation
    const added = await addPlacementForContent(payload, {
      collectionSlug: 'courses',
      docId: course.id,
      slotId: hotTrendSlot.id,
      order: 2,
      enabled: true,
      startAt: '2026-12-01T00:00:00+07:00',
      endAt: '2026-12-31T23:59:00+07:00',
      note: 'Ghim từ drawer',
      user: editor,
    })

    expect(added.slotKey).toBe('home.hot_trend')
    expect(added.order).toBe(2)
    expect(added.enabled).toBe(true)
    expect(added.startAt).toBe('2026-11-30T17:00:00.000Z')
    expect(added.endAt).toBe('2026-12-31T16:59:00.000Z')
    expect(revalidateSpy).toHaveBeenCalledWith('placement-items', expect.any(Object))

    // Verify stored directly in `placement-items` collection (no separate data store)
    const rawInDb = await payload.findByID({
      collection: 'placement-items',
      id: added.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(rawInDb.order).toBe(2)
    expect(rawInDb.enabled).toBe(true)
    expect(rawInDb.content).toEqual({ relationTo: 'courses', value: course.id })

    // Verify slot resolver returns the course when enabled
    const resolvedWhileEnabled = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: '2026-12-15T10:00:00+07:00',
    })
    expect(resolvedWhileEnabled.items.map((i) => i.contentId)).toEqual([course.id])

    // 2. Edit order & toggle enabled=false via drawer -> updates placement-items & hides from slot resolver
    revalidateSpy.mockClear()
    const toggledOff = await updatePlacementForContent(payload, {
      placementItemId: added.id,
      collectionSlug: 'courses',
      docId: course.id,
      order: 1,
      enabled: false,
      user: editor,
    })
    expect(toggledOff.order).toBe(1)
    expect(toggledOff.enabled).toBe(false)
    expect(revalidateSpy).toHaveBeenCalledWith('placement-items', expect.any(Object))

    const resolvedWhileDisabled = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: '2026-12-15T10:00:00+07:00',
    })
    expect(resolvedWhileDisabled.items).toEqual([])

    // Re-enable -> visible again
    await updatePlacementForContent(payload, {
      placementItemId: added.id,
      collectionSlug: 'courses',
      docId: course.id,
      enabled: true,
      user: editor,
    })
    const resolvedReEnabled = await resolveSlotFromDb(payload, 'home.hot_trend', {
      now: '2026-12-15T10:00:00+07:00',
    })
    expect(resolvedReEnabled.items.map((i) => i.contentId)).toEqual([course.id])

    // Service drawer can add to whyBaySlot (and cannot add to hotTrendSlot)
    const serviceAdded = await addPlacementForContent(payload, {
      collectionSlug: 'services',
      docId: service.id,
      slotId: whyBaySlot.id,
      order: 0,
      enabled: true,
      user: editor,
    })
    expect(serviceAdded.slotKey).toBe('home.why_bay')

    await expect(
      addPlacementForContent(payload, {
        collectionSlug: 'services',
        docId: service.id,
        slotId: hotTrendSlot.id,
        order: 0,
        enabled: true,
        user: editor,
      }),
    ).rejects.toThrow()

    // Cross-document tampering is rejected (cannot edit/delete service's item from course drawer)
    await expect(
      updatePlacementForContent(payload, {
        placementItemId: serviceAdded.id,
        collectionSlug: 'courses',
        docId: course.id,
        order: 99,
        user: editor,
      }),
    ).rejects.toThrow()

    await expect(
      removePlacementForContent(payload, {
        placementItemId: serviceAdded.id,
        collectionSlug: 'courses',
        docId: course.id,
        user: editor,
      }),
    ).rejects.toThrow()

    // 3. Remove via drawer -> deletes record in `placement-items` and triggers revalidation
    revalidateSpy.mockClear()
    await removePlacementForContent(payload, {
      placementItemId: added.id,
      collectionSlug: 'courses',
      docId: course.id,
      user: editor,
    })
    expect(revalidateSpy).toHaveBeenCalledWith('placement-items', expect.any(Object))

    const afterRemove = await listPlacementsForContent(payload, {
      collectionSlug: 'courses',
      docId: course.id,
      user: editor,
    })
    expect(afterRemove.items).toEqual([])
  })

  it('enforces permissions: admin & editor manage freely, consultant is read-only, guest & inactive users are denied', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Tư vấn viên' })
    const inactiveEditor = await createUser(payload, {
      roles: ['editor'],
      name: 'Inactive Editor',
      active: false,
    })

    const media = await createMedia(payload, { alt: 'Ảnh bìa dự án kiểm thử drawer' })
    createdMediaIds.add(media.id)

    const slot = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.projects',
        label: 'Trang chủ — Dự án thực tế',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['projects'],
        limit: 3,
        emptyBehavior: 'hide',
      },
      user: admin,
      overrideAccess: false,
    })

    const project = await payload.create({
      collection: 'projects',
      data: {
        title: 'Dự án kiểm thử quyền Drawer',
        slug: 'du-an-quyen-drawer',
        cover: media.id,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const item = await addPlacementForContent(payload, {
      collectionSlug: 'projects',
      docId: project.id,
      slotId: slot.id,
      order: 1,
      enabled: true,
      note: 'Ghi chú nội bộ biên tập',
      user: admin,
    })

    // Consultant can view read-only placement list for content they can read (note omitted, canManage=false)
    const consultantView = await listPlacementsForContent(payload, {
      collectionSlug: 'projects',
      docId: project.id,
      user: consultant,
    })
    expect(consultantView.canManage).toBe(false)
    expect(consultantView.availableSlots).toEqual([])
    expect(consultantView.items).toHaveLength(1)
    expect(consultantView.items[0]).toMatchObject({
      id: item.id,
      slotKey: 'home.projects',
      order: 1,
      enabled: true,
      note: null,
    })

    // Consultant is strictly denied add / update / remove
    await expect(
      addPlacementForContent(payload, {
        collectionSlug: 'projects',
        docId: project.id,
        slotId: slot.id,
        order: 2,
        enabled: true,
        user: consultant,
      }),
    ).rejects.toThrow()

    await expect(
      updatePlacementForContent(payload, {
        placementItemId: item.id,
        collectionSlug: 'projects',
        docId: project.id,
        enabled: false,
        user: consultant,
      }),
    ).rejects.toThrow()

    await expect(
      removePlacementForContent(payload, {
        placementItemId: item.id,
        collectionSlug: 'projects',
        docId: project.id,
        user: consultant,
      }),
    ).rejects.toThrow()

    // Guest (null user) and inactive staff are denied even listing
    await expect(
      listPlacementsForContent(payload, {
        collectionSlug: 'projects',
        docId: project.id,
        user: null,
      }),
    ).rejects.toThrow()

    await expect(
      listPlacementsForContent(payload, {
        collectionSlug: 'projects',
        docId: project.id,
        user: inactiveEditor,
      }),
    ).rejects.toThrow()
  })
})
