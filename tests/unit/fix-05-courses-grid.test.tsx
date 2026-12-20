// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CourseGridBlock } from '@/blocks/CourseGridBlock'
import {
  getCourseGridDesktopColumns,
  getCourseGridLayoutSpec,
  getCourseGridTabletColumns,
} from '@/lib/course-grid-layout'
import type { CourseGridGroupProps } from '@/lib/home-props'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: React.ReactNode
    [key: string]: unknown
  }) => React.createElement('a', { href, ...rest }, children),
}))

function makeGroups(count: number): CourseGridGroupProps[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `group-${idx + 1}`,
    title: `Nhóm đào tạo ${idx + 1}`,
    description: idx % 2 === 0 ? `Mô tả ngắn gọn cho nhóm khóa học số ${idx + 1}.` : null,
    href: `/courses/?linh-vuc=nhom-${idx + 1}`,
    priceLabel: `Từ ${(idx + 6) * 1_000_000} ₫`,
    courses: [
      {
        id: `c-${idx + 1}-a`,
        title: `Khóa học bay thực chiến tiêu chuẩn an toàn hàng không cấp độ ${idx + 1}`,
        href: `/courses/khoa-${idx + 1}-a/`,
        status: 'open',
        seatsLeft: 8,
        postponed: false,
      },
      ...(idx % 2 === 0
        ? [
            {
              id: `c-${idx + 1}-b`,
              title: `Khóa nâng cao ${idx + 1}`,
              href: `/courses/khoa-${idx + 1}-b/`,
              status: 'almost_full' as const,
              seatsLeft: 2,
              postponed: false,
            },
          ]
        : []),
    ],
  }))
}

describe('FIX-05 — CourseGridBlock responsive column calculation & card layout', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
  })

  it('computes desktop (>=1024px) columns accurately by group count: 1->1, 2->2, 3->3, 4->2, >=5->3', () => {
    expect(getCourseGridDesktopColumns(0)).toBe(1)
    expect(getCourseGridDesktopColumns(1)).toBe(1)
    expect(getCourseGridDesktopColumns(2)).toBe(2)
    expect(getCourseGridDesktopColumns(3)).toBe(3)
    expect(getCourseGridDesktopColumns(4)).toBe(2)
    expect(getCourseGridDesktopColumns(5)).toBe(3)
    expect(getCourseGridDesktopColumns(6)).toBe(3)
    expect(getCourseGridDesktopColumns(9)).toBe(3)
  })

  it('computes tablet (768-1023px) columns as 2 for multi-group grids and 1 for a single group, and always 1 col on mobile (<768px)', () => {
    expect(getCourseGridTabletColumns(1)).toBe(1)
    expect(getCourseGridTabletColumns(2)).toBe(2)
    expect(getCourseGridTabletColumns(3)).toBe(2)
    expect(getCourseGridTabletColumns(4)).toBe(2)
    expect(getCourseGridTabletColumns(5)).toBe(2)

    const spec1 = getCourseGridLayoutSpec(1)
    expect(spec1.mobileCols).toBe(1)
    expect(spec1.tabletCols).toBe(1)
    expect(spec1.desktopCols).toBe(1)
    expect(spec1.gridClassName).toContain('grid-cols-1')
    expect(spec1.gridClassName).toMatch(/max-w-/)
    expect(spec1.gridClassName).not.toContain('lg:grid-cols-2')
    expect(spec1.gridClassName).not.toContain('lg:grid-cols-3')

    const spec2 = getCourseGridLayoutSpec(2)
    expect(spec2.desktopCols).toBe(2)
    expect(spec2.gridClassName).toContain('grid-cols-1')
    expect(spec2.gridClassName).toContain('md:grid-cols-2')
    expect(spec2.gridClassName).toContain('lg:grid-cols-2')

    const spec3 = getCourseGridLayoutSpec(3)
    expect(spec3.desktopCols).toBe(3)
    expect(spec3.gridClassName).toContain('grid-cols-1')
    expect(spec3.gridClassName).toContain('md:grid-cols-2')
    expect(spec3.gridClassName).toContain('lg:grid-cols-3')

    const spec4 = getCourseGridLayoutSpec(4)
    expect(spec4.desktopCols).toBe(2)
    expect(spec4.gridClassName).toContain('md:grid-cols-2')
    expect(spec4.gridClassName).toContain('lg:grid-cols-2')

    const spec5 = getCourseGridLayoutSpec(5)
    expect(spec5.desktopCols).toBe(3)
    expect(spec5.gridClassName).toContain('md:grid-cols-2')
    expect(spec5.gridClassName).toContain('lg:grid-cols-3')
  })

  it('renders CourseGridBlock with matching column classes, equal-height flex cards, pinned bottom footers, and line-clamp-2 sub-course titles', async () => {
    for (const [count, expectedDesktopCols, expectedLgClass] of [
      [1, '1', 'max-w-2xl'],
      [2, '2', 'lg:grid-cols-2'],
      [3, '3', 'lg:grid-cols-3'],
      [4, '2', 'lg:grid-cols-2'],
      [5, '3', 'lg:grid-cols-3'],
    ] as const) {
      await act(async () => {
        root.render(
          <CourseGridBlock
            slotKey="home.courses"
            eyebrow="Khóa học"
            title="Chương trình đào tạo"
            subtitle="Chọn lộ trình phù hợp."
            groups={makeGroups(count)}
            surfaceTone="dark"
          />,
        )
      })

      const grid = container.querySelector('[data-testid="course-groups-grid"]')
      expect(grid).not.toBeNull()
      expect(grid?.getAttribute('data-grid-cols-desktop')).toBe(expectedDesktopCols)
      expect(grid?.className).toContain(expectedLgClass)
      expect(grid?.className).toContain('items-stretch')

      const cards = Array.from(container.querySelectorAll('[data-testid="course-group-card"]'))
      expect(cards).toHaveLength(count)
      for (const card of cards) {
        expect(card.className).toContain('h-full')
        expect(card.className).toContain('flex-col')
        const footer = card.querySelector('[data-testid="course-group-footer"]')
        expect(footer).not.toBeNull()
        expect(footer?.className).toContain('mt-auto')
      }

      const subTitles = Array.from(
        container.querySelectorAll('[data-testid="course-group-item-title"]'),
      )
      expect(subTitles.length).toBeGreaterThanOrEqual(count)
      for (const titleSpan of subTitles) {
        expect(titleSpan.className).toContain('line-clamp-2')
      }
    }
  })
})
