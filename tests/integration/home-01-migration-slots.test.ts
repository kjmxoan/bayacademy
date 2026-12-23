import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  reorderHomepageBlocks,
  updateHomepageCampaignConfig,
  updateHomepageExploreItems,
  updateHomepageProofConfig,
} from '@/lib/homepage-editor'
import { ensureHome01Slots } from '@/migrations/20261223_031350_add_home_01_blocks_slots'
import { seedSampleData } from '@/seed/seed'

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

describe('HOME-01 — Migration idempotency (3 disabled slots), Slots validation & Homepage editor mutations', () => {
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

  it('inserts home.campaign, home.explore (empty tiles), and home.proof all disabled=false without duplicates or overwriting existing slots when re-run', async () => {
    const db = (payload.db as unknown as { drizzle: Parameters<typeof ensureHome01Slots>[0] })
      .drizzle

    // Pre-existing unrelated slot must remain completely untouched
    const existingHero = await payload.create({
      collection: 'slots',
      data: {
        key: 'home.hero',
        label: 'Hero giữ nguyên',
        enabled: true,
        mode: 'manual',
        allowedTypes: ['courses'],
        limit: 1,
        emptyBehavior: 'hide',
        title: 'Tiêu đề Hero gốc',
      },
      overrideAccess: true,
    })

    // First migration insert run
    await ensureHome01Slots(db)

    const afterFirst = await payload.find({
      collection: 'slots',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })

    const byKeyFirst = new Map(afterFirst.docs.map((s) => [s.key, s]))
    expect(byKeyFirst.get('home.hero')?.title).toBe('Tiêu đề Hero gốc')
    expect(byKeyFirst.get('home.hero')?.enabled).toBe(true)

    for (const key of ['home.campaign', 'home.explore', 'home.proof'] as const) {
      const slot = byKeyFirst.get(key)
      expect(slot, `Expected slot ${key} to be created`).toBeDefined()
      expect(slot?.enabled).toBe(false)
    }
    expect(byKeyFirst.get('home.campaign')?.title).toBe('Chứng chỉ điều khiển UAV')
    expect(byKeyFirst.get('home.explore')?.title).toBe('Khám phá thế giới UAV cùng BAY')
    expect(byKeyFirst.get('home.explore')?.exploreItems ?? []).toHaveLength(0)
    expect(byKeyFirst.get('home.proof')?.title).toBe('Bay thật. Người thật.')

    // Admin customizes `home.campaign`
    await payload.update({
      collection: 'slots',
      id: byKeyFirst.get('home.campaign')!.id,
      data: {
        enabled: true,
        title: 'Chiến dịch tùy chỉnh bởi Admin',
      },
      overrideAccess: true,
    })

    // Re-running migration insert MUST NOT create duplicates or overwrite admin edits
    await ensureHome01Slots(db)

    const afterSecond = await payload.find({
      collection: 'slots',
      limit: 50,
      depth: 0,
      overrideAccess: true,
    })
    expect(afterSecond.docs).toHaveLength(4) // home.hero + 3 HOME-01 slots
    const byKeySecond = new Map(afterSecond.docs.map((s) => [s.key, s]))
    expect(byKeySecond.get('home.campaign')?.enabled).toBe(true)
    expect(byKeySecond.get('home.campaign')?.title).toBe('Chiến dịch tùy chỉnh bởi Admin')
    expect(byKeySecond.get('home.hero')?.id).toBe(existingHero.id)
  })

  it('enforces consent/publish validation on home.proof, max limits, RBAC, and block displayOrder reordering', async () => {
    const seed = await seedSampleData(payload, { now: new Date('2026-12-10T03:00:00.000Z') })
    for (const id of seed.media.ids) {
      createdMediaIds.add(id)
    }

    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const slotsRes = await payload.find({
      collection: 'slots',
      where: { key: { in: ['home.campaign', 'home.explore', 'home.proof'] } },
      limit: 10,
      depth: 0,
      overrideAccess: true,
    })
    const slotByKey = new Map(slotsRes.docs.map((s) => [s.key, s]))
    const campaignSlot = slotByKey.get('home.campaign')!
    const exploreSlot = slotByKey.get('home.explore')!
    const proofSlot = slotByKey.get('home.proof')!

    // UAT seed populated 4 explore items, 2 campaign courses, and story+person while keeping enabled=false
    expect(campaignSlot.enabled).toBe(false)
    expect(exploreSlot.enabled).toBe(false)
    expect(proofSlot.enabled).toBe(false)
    expect(exploreSlot.exploreItems).toHaveLength(4)

    // Create a draft student story WITHOUT consentConfirmed
    const draftStory = await payload.create({
      collection: 'student-stories',
      data: {
        title: 'Câu chuyện chưa đồng ý',
        slug: 'cau-chuyen-chua-dong-y',
        studentName: 'Học viên Nháp',
        course: seed.courses.ids[0]!,
        outcomeHeadline: 'Kết quả nháp',
        consentConfirmed: false,
        _status: 'draft',
      },
      user: admin,
      overrideAccess: false,
    })

    // Selecting draft/unconsented story on home.proof MUST be rejected
    await expect(
      updateHomepageProofConfig(payload, {
        user: editor,
        slotId: proofSlot.id,
        title: 'Bay thật. Người thật.',
        storyId: draftStory.id,
        personId: seed.people.ids[0]!,
      }),
    ).rejects.toThrow(/đồng ý hiển thị/i)

    // Selecting > 2 courses on home.campaign MUST be rejected
    await expect(
      updateHomepageCampaignConfig(payload, {
        user: editor,
        slotId: campaignSlot.id,
        courseIds: seed.courses.ids.slice(0, 3),
      }),
    ).rejects.toThrow(/tối đa 2 khóa/i)

    // External URL in home.explore MUST be rejected
    await expect(
      updateHomepageExploreItems(payload, {
        user: editor,
        slotId: exploreSlot.id,
        items: [
          {
            imageId: seed.media.ids[0]!,
            title: 'Link ngoài',
            description: 'Mô tả',
            href: 'https://evil.example/',
          },
        ],
      }),
    ).rejects.toThrow(/đường dẫn nội bộ/i)

    // Consultant MUST be denied reordering & editing
    await expect(
      reorderHomepageBlocks(payload, {
        user: consultant,
        orderedSlotKeys: ['home.explore', 'home.campaign', 'home.proof'],
      }),
    ).rejects.toThrow(/quyền/i)

    // Editor CAN reorder blocks and displayOrder persists cleanly
    await reorderHomepageBlocks(payload, {
      user: editor,
      orderedSlotKeys: ['home.proof', 'home.explore', 'home.campaign'],
    })

    const reordered = await payload.find({
      collection: 'slots',
      where: { key: { in: ['home.campaign', 'home.explore', 'home.proof'] } },
      limit: 10,
      depth: 0,
      overrideAccess: true,
    })
    const orderMap = new Map(reordered.docs.map((s) => [s.key, s.displayOrder]))
    expect(orderMap.get('home.proof')).toBe(3)
    expect(orderMap.get('home.explore')).toBe(4)
    expect(orderMap.get('home.campaign')).toBe(5)
  })
})
