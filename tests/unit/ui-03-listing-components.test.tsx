// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ListingPage, type ListingCardItem } from '@/components/listing'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const mockPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}))

vi.mock('next/image', () => ({
  default: (props: Record<string, unknown>) => {
    const { fill: _fill, fetchPriority: _fp, ...rest } = props
    return React.createElement('img', rest)
  },
}))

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

const SAMPLE_ITEMS: ListingCardItem[] = [
  {
    id: 'post-1',
    title: 'Luật bay UAV 2026',
    href: '/blog/luat-bay-uav-2026/',
    categoryLabel: 'Kiến thức',
    summary: 'Tổng hợp thủ tục xin phép bay hợp pháp.',
    meta: '08/12/2026',
    image: null,
  },
  {
    id: 'story-1',
    title: 'Anh Minh làm chủ FPV',
    href: '/courses/fpv-cinematic/#cau-chuyen-hoc-vien',
    categoryLabel: 'Con người',
    summary: 'Nhận dự án thương mại sau 6 tuần thực chiến.',
    meta: '10/12/2026',
    image: null,
  },
  {
    id: 'proj-1',
    title: 'Quay Flycam sự kiện Đà Nẵng',
    href: '/projects/flycam-su-kien/',
    categoryLabel: 'Kết nối',
    summary: 'Triển khai 3 tổ bay đồng thời.',
    meta: '09/12/2026',
    image: null,
  },
]

describe('UI-03 — Shared ListingPage component', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    mockPush.mockReset()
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

  it('renders dark hero with data-theme="dark", orange mono eyebrow, Chakra Petch h1, light filter bar GET form, 3-col grid, and pagination preserving q & term', async () => {
    await act(async () => {
      root.render(
        <ListingPage
          eyebrow="Cộng đồng"
          title="Cộng đồng BAY Academy"
          description="Kiến thức bay, câu chuyện học viên và dự án thực chiến."
          filter={{
            action: '/community/',
            query: 'bay',
            term: 'kien-thuc',
            categories: [
              { value: 'kien-thuc', label: 'Kiến thức' },
              { value: 'con-nguoi', label: 'Con người' },
              { value: 'ket-noi', label: 'Kết nối' },
            ],
            categoryAllLabel: 'Tất cả phân loại',
            searchPlaceholder: 'Tìm kiếm bài viết, dự án...',
            hasActiveFilters: true,
            clearHref: '/community/',
            resultCountLabel: '12 mục',
          }}
          items={SAMPLE_ITEMS}
          pagination={{
            currentPage: 2,
            totalPages: 3,
            prevHref: '/community/?term=kien-thuc&q=bay',
            nextHref: '/community/?term=kien-thuc&q=bay&page=3',
          }}
        />,
      )
    })

    // 1. Dark hero section
    const hero = container.querySelector('section[data-testid="listing-hero"]')
    expect(hero?.getAttribute('data-theme')).toBe('dark')
    const eyebrow = hero?.querySelector('[data-testid="listing-eyebrow"]')
    expect(eyebrow?.className).toContain('bay-mono-tag')
    expect(eyebrow?.textContent?.trim()).toBe('Cộng đồng')
    const h1 = hero?.querySelector('h1')
    expect(h1?.textContent?.trim()).toBe('Cộng đồng BAY Academy')

    // 2. Light surface + GET form keeping q and term + orange primary button + clear link
    const contentSection = container.querySelector('section[data-testid="listing-content"]')
    expect(contentSection?.getAttribute('data-surface-tone')).toBe('light')

    const form = container.querySelector<HTMLFormElement>('form[data-testid="listing-filter-form"]')
    expect(form?.getAttribute('method')).toBe('get')
    expect(form?.getAttribute('action')).toBe('/community/')

    const searchInput = form?.querySelector<HTMLInputElement>('input[name="q"]')
    expect(searchInput?.value).toBe('bay')

    const termSelect = form?.querySelector<HTMLSelectElement>('select[name="term"]')
    expect(termSelect?.value).toBe('kien-thuc')

    const submitBtn = form?.querySelector<HTMLButtonElement>('button[type="submit"]')
    expect(submitBtn?.textContent?.trim()).toBe('Tìm kiếm')
    expect(submitBtn?.className).toContain('bay-btn-primary')

    const clearLink = form?.querySelector<HTMLAnchorElement>(
      '[data-testid="listing-clear-filters"]',
    )
    expect(clearLink?.getAttribute('href')).toBe('/community/')
    expect(clearLink?.textContent?.trim()).toBe('Xóa lọc')

    // 3. 3-col desktop / 2-col tablet / 1-col mobile card grid
    const grid = container.querySelector('[data-testid="listing-grid"]')
    expect(grid?.className).toContain('grid-cols-1')
    expect(grid?.className).toContain('md:grid-cols-2')
    expect(grid?.className).toContain('lg:grid-cols-3')
    expect(grid?.querySelectorAll('[data-testid="listing-card"]').length).toBe(3)

    // 4. Pagination preserving q and term
    const pagination = container.querySelector('[data-testid="listing-pagination"]')
    expect(pagination?.textContent).toContain('Trang 2/3')
    const prevLink = pagination?.querySelector<HTMLAnchorElement>(
      '[data-testid="listing-page-prev"]',
    )
    const nextLink = pagination?.querySelector<HTMLAnchorElement>(
      '[data-testid="listing-page-next"]',
    )
    expect(prevLink?.textContent).toContain('← Trước')
    expect(prevLink?.getAttribute('href')).toBe('/community/?term=kien-thuc&q=bay')
    expect(nextLink?.textContent).toContain('Tiếp →')
    expect(nextLink?.getAttribute('href')).toBe('/community/?term=kien-thuc&q=bay&page=3')
  })

  it('renders empty state with message & clear-filter link, and omits category select when categories are not provided', async () => {
    await act(async () => {
      root.render(
        <ListingPage
          eyebrow="Về BAY"
          title="Về BAY Academy"
          description="Đội ngũ giảng viên và chuyên gia."
          filter={{
            action: '/about/',
            query: 'khong-ton-tai',
            hasActiveFilters: true,
            clearHref: '/about/',
          }}
          items={[]}
          emptyTitle="Không tìm thấy kết quả phù hợp."
          emptyDescription="Vui lòng thử từ khóa khác hoặc xóa lọc."
          emptyClearHref="/about/"
        />,
      )
    })

    // No category <select name="term">
    expect(container.querySelector('select[name="term"]')).toBeNull()

    // Empty state visible with clear link
    const emptyState = container.querySelector('[data-testid="listing-empty-state"]')
    expect(emptyState).not.toBeNull()
    expect(emptyState?.textContent).toContain('Không tìm thấy kết quả phù hợp.')
    const clearBtn = emptyState?.querySelector<HTMLAnchorElement>('a')
    expect(clearBtn?.getAttribute('href')).toBe('/about/')
    expect(clearBtn?.textContent?.trim()).toBe('Xóa lọc')
  })
})
