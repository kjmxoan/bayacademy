import { describe, expect, it } from 'vitest'

import {
  type PlacementAutoCandidate,
  type PlacementManualItem,
  type PlacementSlotConfig,
  resolveSlot,
} from '@/domain/placement'
import { parseVnDateTime } from '@/lib/time'

const NOW = parseVnDateTime('2026-12-15', '10:00:00')
const STORE_OFF = { store: false }
const STORE_ON = { store: true }

describe('E3-02 — Pure resolveSlot() decision table (BR-PLC-01 → BR-PLC-03, BR-FLG-01)', () => {
  it('AC-PLC-01: sorts manual items by order ascending and tie-breaks newer createdAt first', () => {
    const slot: PlacementSlotConfig = {
      key: 'home.hot_trend',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 6,
    }

    const manualItems: PlacementManualItem<string>[] = [
      {
        id: 'm1',
        contentType: 'courses',
        contentId: 2,
        published: true,
        order: 2,
        createdAt: '2026-12-01T00:00:00.000Z',
        data: 'Order 2',
      },
      {
        id: 'm2',
        contentType: 'courses',
        contentId: 1,
        published: true,
        order: 1,
        createdAt: '2026-12-01T00:00:00.000Z',
        data: 'Order 1 (older)',
      },
      {
        id: 'm3',
        contentType: 'courses',
        contentId: 3,
        published: true,
        order: 3,
        createdAt: '2026-12-01T00:00:00.000Z',
        data: 'Order 3',
      },
      {
        id: 'm4',
        contentType: 'courses',
        contentId: 10,
        published: true,
        order: 1,
        createdAt: '2026-12-05T00:00:00.000Z',
        data: 'Order 1 (newer)',
      },
    ]

    const resolved = resolveSlot({
      slot,
      manualItems,
      now: NOW,
      features: STORE_OFF,
    })

    expect(resolved.map((item) => item.contentId)).toEqual([10, 1, 2, 3])
    expect(resolved.every((item) => item.source === 'manual')).toBe(true)
  })

  it('AC-PLC-02: excludes items whose endAt expired at VN boundary (31/12 23:59 VN vs 01/01 00:00 VN) and future startAt', () => {
    const slot: PlacementSlotConfig = {
      key: 'home.hot_trend',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 5,
    }

    const manualItems: PlacementManualItem<string>[] = [
      {
        id: 'expiring',
        contentType: 'courses',
        contentId: 1,
        published: true,
        order: 1,
        startAt: '2026-12-01T00:00:00+07:00',
        endAt: '2026-12-31T23:59:00+07:00',
        data: 'End-of-year campaign',
      },
      {
        id: 'future',
        contentType: 'courses',
        contentId: 2,
        published: true,
        order: 2,
        startAt: '2027-01-01T00:00:00+07:00',
        data: 'New year campaign',
      },
    ]

    // Before expiry: 31/12/2026 23:58:59 VN -> expiring is active, future not started yet
    const beforeBoundary = resolveSlot({
      slot,
      manualItems,
      now: parseVnDateTime('2026-12-31', '23:58:59'),
      features: STORE_OFF,
    })
    expect(beforeBoundary.map((i) => i.contentId)).toEqual([1])

    // Exact AC-PLC-02 timestamp: 01/01/2027 00:00:00 VN (= 2026-12-31T17:00:00.000Z)
    const afterBoundary = resolveSlot({
      slot,
      manualItems,
      now: '2026-12-31T17:00:00.000Z',
      features: STORE_OFF,
    })
    expect(afterBoundary.map((i) => i.contentId)).toEqual([2])
  })

  it('AC-PLC-03: skips items pointing to draft/unpublished content, disabled items, or disallowed types', () => {
    const slot: PlacementSlotConfig = {
      key: 'home.courses',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 5,
    }

    const manualItems: PlacementManualItem<string>[] = [
      {
        id: 'draft-course',
        contentType: 'courses',
        contentId: 1,
        published: false,
        order: 1,
        data: 'Draft',
      },
      {
        id: 'disabled-item',
        contentType: 'courses',
        contentId: 4,
        published: true,
        enabled: false,
        order: 1,
        data: 'Disabled placement item',
      },
      {
        id: 'disallowed-post',
        contentType: 'posts',
        contentId: 2,
        published: true,
        order: 2,
        data: 'Post in course-only slot',
      },
      {
        id: 'valid-course',
        contentType: 'courses',
        contentId: 3,
        published: true,
        enabled: true,
        order: 3,
        data: 'Published course',
      },
    ]

    const resolved = resolveSlot({
      slot,
      manualItems,
      now: NOW,
      features: STORE_OFF,
    })
    expect(resolved.map((i) => i.contentId)).toEqual([3])
  })

  it('AC-PLC-05: supports placing the same source content at different orders across independent slots', () => {
    const hotTrendSlot: PlacementSlotConfig = {
      key: 'home.hot_trend',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 4,
    }
    const coursesSlot: PlacementSlotConfig = {
      key: 'home.courses',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 4,
    }

    const hotTrendResult = resolveSlot({
      slot: hotTrendSlot,
      manualItems: [
        { contentType: 'courses', contentId: 100, published: true, order: 1, data: 'FPV' },
        { contentType: 'courses', contentId: 200, published: true, order: 2, data: 'Flycam' },
      ],
      now: NOW,
      features: STORE_OFF,
    })

    const coursesResult = resolveSlot({
      slot: coursesSlot,
      manualItems: [
        { contentType: 'courses', contentId: 200, published: true, order: 1, data: 'Flycam' },
        { contentType: 'courses', contentId: 300, published: true, order: 2, data: 'UAV' },
        { contentType: 'courses', contentId: 100, published: true, order: 3, data: 'FPV' },
      ],
      now: NOW,
      features: STORE_OFF,
    })

    expect(hotTrendResult[0]?.contentId).toBe(100)
    expect(coursesResult[2]?.contentId).toBe(100)
  })

  it('AC-PLC-06: hides product items when features.store is false and reveals them when true', () => {
    const slot: PlacementSlotConfig = {
      key: 'home.hot_trend',
      enabled: true,
      mode: 'manual',
      allowedTypes: ['courses', 'products'],
      limit: 6,
    }

    const manualItems: PlacementManualItem<string>[] = [
      { contentType: 'courses', contentId: 1, published: true, order: 1, data: 'Course' },
      { contentType: 'products', contentId: 50, published: true, order: 2, data: 'DJI Avata 2' },
    ]

    const storeOff = resolveSlot({ slot, manualItems, now: NOW, features: STORE_OFF })
    expect(storeOff.map((i) => `${i.contentType}:${i.contentId}`)).toEqual(['courses:1'])

    const storeOn = resolveSlot({ slot, manualItems, now: NOW, features: STORE_ON })
    expect(storeOn.map((i) => `${i.contentType}:${i.contentId}`)).toEqual([
      'courses:1',
      'products:50',
    ])
  })

  it('AC-PLC-08: mixed mode puts manual first, fills remaining from auto up to limit without duplicates', () => {
    const slot: PlacementSlotConfig = {
      key: 'home.courses',
      enabled: true,
      mode: 'mixed',
      allowedTypes: ['courses'],
      limit: 4,
    }

    const manualItems: PlacementManualItem<string>[] = [
      { contentType: 'courses', contentId: 2, published: true, order: 1, data: 'Manual Course 2' },
    ]
    const autoCandidates: PlacementAutoCandidate<string>[] = [
      { contentType: 'courses', contentId: 2, published: true, data: 'Duplicate Course 2' },
      { contentType: 'courses', contentId: 1, published: true, data: 'Auto 1' },
      { contentType: 'courses', contentId: 99, published: false, data: 'Auto Draft' },
      { contentType: 'courses', contentId: 3, published: true, data: 'Auto 3' },
      { contentType: 'courses', contentId: 4, published: true, data: 'Auto 4' },
      { contentType: 'courses', contentId: 5, published: true, data: 'Auto 5 (beyond limit)' },
    ]

    const resolved = resolveSlot({
      slot,
      manualItems,
      autoCandidates,
      now: NOW,
      features: STORE_OFF,
    })

    expect(resolved.map((i) => ({ id: i.contentId, source: i.source }))).toEqual([
      { id: 2, source: 'manual' },
      { id: 1, source: 'auto' },
      { id: 3, source: 'auto' },
      { id: 4, source: 'auto' },
    ])
  })

  it('returns empty array when slot is disabled, empty, or in auto mode with no valid candidates (BR-PLC-03)', () => {
    const disabledSlot: PlacementSlotConfig = {
      key: 'home.hot_trend',
      enabled: false,
      mode: 'manual',
      allowedTypes: ['courses'],
      limit: 4,
    }
    expect(
      resolveSlot({
        slot: disabledSlot,
        manualItems: [
          { contentType: 'courses', contentId: 1, published: true, order: 1, data: 'A' },
        ],
        now: NOW,
        features: STORE_OFF,
      }),
    ).toEqual([])

    const autoSlot: PlacementSlotConfig = {
      key: 'home.schedule',
      enabled: true,
      mode: 'auto',
      allowedTypes: ['classes'],
      limit: 2,
    }
    const autoResolved = resolveSlot({
      slot: autoSlot,
      manualItems: [
        {
          contentType: 'classes',
          contentId: 99,
          published: true,
          order: 1,
          data: 'Ignored manual',
        },
      ],
      autoCandidates: [
        { contentType: 'classes', contentId: 10, published: true, data: 'Class 1' },
        { contentType: 'classes', contentId: 20, published: true, data: 'Class 2' },
        { contentType: 'classes', contentId: 30, published: true, data: 'Class 3' },
      ],
      now: NOW,
      features: STORE_OFF,
    })
    expect(autoResolved.map((i) => i.contentId)).toEqual([10, 20])
  })
})
