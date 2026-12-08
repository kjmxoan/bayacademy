import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  filterEligibleDrawerSlots,
  formatPlacementScheduleWindow,
  formatVnDateTimeInputValue,
  isPlacementDrawerCollection,
  parseVnDateTimeInputValue,
  PLACEMENT_DRAWER_COLLECTIONS,
  sortPlacementDrawerItems,
  validatePlacementDrawerAddInput,
  validatePlacementDrawerUpdateInput,
} from '@/domain/placement'

function hasSidebarPlacementField(fields: Field[]): boolean {
  return fields.some(
    (field) =>
      field.type === 'ui' &&
      field.name === 'placementDrawer' &&
      field.admin?.position === 'sidebar' &&
      field.label === 'Hiển thị ở đâu',
  )
}

describe('E3-05 — Placement Drawer domain helpers & collection wiring (BR-PLC-05)', () => {
  it('supports the exact 5 content collections for the placement drawer', () => {
    expect(PLACEMENT_DRAWER_COLLECTIONS).toEqual([
      'courses',
      'posts',
      'projects',
      'pages',
      'services',
    ])
    expect(isPlacementDrawerCollection('courses')).toBe(true)
    expect(isPlacementDrawerCollection('services')).toBe(true)
    expect(isPlacementDrawerCollection('users')).toBe(false)
    expect(isPlacementDrawerCollection('classes')).toBe(false)
  })

  it('filters eligible manual/mixed slots by allowedTypes and excludes auto-only slots', () => {
    const slots = [
      {
        id: 1,
        key: 'home.hot_trend',
        label: 'Hot Trend',
        enabled: true,
        mode: 'mixed' as const,
        allowedTypes: ['courses', 'posts', 'projects'] as const,
      },
      {
        id: 2,
        key: 'home.schedule',
        label: 'Lịch khai giảng',
        enabled: true,
        mode: 'auto' as const,
        allowedTypes: ['courses', 'classes'] as const,
      },
      {
        id: 3,
        key: 'home.why_bay',
        label: 'Vì sao chọn BAY',
        enabled: true,
        mode: 'manual' as const,
        allowedTypes: ['pages', 'services'] as const,
      },
    ]

    expect(filterEligibleDrawerSlots(slots, 'courses').map((s) => s.key)).toEqual([
      'home.hot_trend',
    ])
    expect(filterEligibleDrawerSlots(slots, 'services').map((s) => s.key)).toEqual(['home.why_bay'])
    expect(filterEligibleDrawerSlots(slots, 'posts').map((s) => s.key)).toEqual(['home.hot_trend'])
  })

  it('formats VN schedule windows and converts datetime-local inputs in Asia/Ho_Chi_Minh', () => {
    expect(formatPlacementScheduleWindow(null, null)).toBeNull()
    expect(
      formatPlacementScheduleWindow('2026-12-01T00:00:00+07:00', '2026-12-31T23:59:00+07:00'),
    ).toBe('00:00 01/12/2026 → 23:59 31/12/2026')
    expect(formatPlacementScheduleWindow('2026-12-01T00:00:00+07:00', null)).toBe(
      'Từ 00:00 01/12/2026',
    )
    expect(formatPlacementScheduleWindow(null, '2026-12-31T23:59:00+07:00')).toBe(
      'Đến 23:59 31/12/2026',
    )

    // 2026-12-31T16:59:00.000Z === 2026-12-31 23:59 VN
    expect(formatVnDateTimeInputValue('2026-12-31T16:59:00.000Z')).toBe('2026-12-31T23:59')
    expect(parseVnDateTimeInputValue('2026-12-31T23:59')).toBe('2026-12-31T16:59:00.000Z')
    expect(parseVnDateTimeInputValue('')).toBeNull()
  })

  it('validates add and update drawer payloads strictly', () => {
    const validAdd = validatePlacementDrawerAddInput({
      slotId: 3,
      order: 1,
      enabled: true,
      startAt: '2026-12-01T00:00:00+07:00',
      endAt: '2026-12-31T23:59:00+07:00',
      note: 'Chiến dịch Tết',
    })
    expect(validAdd.ok).toBe(true)

    const badOrder = validatePlacementDrawerAddInput({
      slotId: 3,
      order: 1.5,
      enabled: true,
    })
    expect(badOrder.ok).toBe(false)

    const badSchedule = validatePlacementDrawerAddInput({
      slotId: 3,
      order: 0,
      enabled: true,
      startAt: '2026-12-31T23:59:00+07:00',
      endAt: '2026-12-01T00:00:00+07:00',
    })
    expect(badSchedule.ok).toBe(false)

    const validUpdate = validatePlacementDrawerUpdateInput({
      order: -5,
      enabled: false,
    })
    expect(validUpdate.ok).toBe(true)

    const emptyUpdate = validatePlacementDrawerUpdateInput({})
    expect(emptyUpdate.ok).toBe(false)
  })

  it('sorts drawer items predictably by slot label then order ascending', () => {
    const sorted = sortPlacementDrawerItems([
      {
        id: 2,
        slotId: 2,
        slotKey: 'home.hot_trend',
        slotLabel: 'Trang chủ — Hot Trend',
        slotEnabled: true,
        order: 5,
        enabled: true,
        startAt: null,
        endAt: null,
        note: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 1,
        slotId: 1,
        slotKey: 'home.courses',
        slotLabel: 'Trang chủ — Bạn muốn học gì',
        slotEnabled: true,
        order: 2,
        enabled: true,
        startAt: null,
        endAt: null,
        note: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ])
    expect(sorted.map((i) => i.id)).toEqual([1, 2])
  })

  it('registers the sidebar "Hiển thị ở đâu" UI field on Course, Post, Project, Page, and Service in Payload config', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    for (const slug of PLACEMENT_DRAWER_COLLECTIONS) {
      const collection = config.collections.find((c) => c.slug === slug)
      expect(collection, `Collection ${slug} must exist`).toBeDefined()
      expect(
        hasSidebarPlacementField(collection?.fields ?? []),
        `Collection ${slug} must mount placementDrawer in top-level sidebar`,
      ).toBe(true)
    }

    const usersCollection = config.collections.find((c) => c.slug === 'users')
    expect(hasSidebarPlacementField(usersCollection?.fields ?? [])).toBe(false)
  })
})
