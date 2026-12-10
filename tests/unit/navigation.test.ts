import { describe, expect, it } from 'vitest'

import {
  type NavigationFeatures,
  type RawNavigationData,
  resolveNavigation,
} from '@/domain/navigation'

const DEFAULT_FEATURES: NavigationFeatures = {
  store: false,
  accounts: false,
  onlinePayment: false,
}

describe('E2-03 — Pure resolveNavigation() (BR-NAV-01, BR-NAV-02)', () => {
  it('AC-NAV-01: hides menu items pointing to draft/unpublished content, hidden terms, or hidden vocabularies', () => {
    const raw: RawNavigationData = {
      header: [
        {
          label: 'Khóa FPV (published)',
          linkType: 'content',
          visible: true,
          contentTarget: {
            relationTo: 'courses',
            id: 1,
            slug: 'fpv-ready-to-fly',
            status: 'published',
          },
        },
        {
          label: 'Khóa đang nháp',
          linkType: 'content',
          visible: true,
          contentTarget: {
            relationTo: 'courses',
            id: 2,
            slug: 'khoa-nhap',
            status: 'draft',
          },
        },
        {
          label: 'Nhóm Flycam (visible)',
          linkType: 'term',
          visible: true,
          termTarget: {
            id: 10,
            slug: 'flycam',
            visible: true,
            vocabularyKey: 'linh-vuc',
            vocabularyVisible: true,
            basePath: '/courses/',
          },
          children: [
            {
              label: 'Cinematic (visible)',
              linkType: 'term',
              visible: true,
              termTarget: {
                id: 11,
                slug: 'flycam-cinematic',
                visible: true,
                vocabularyKey: 'linh-vuc',
                vocabularyVisible: true,
                basePath: '/courses/',
              },
            },
            {
              label: 'Nhóm con bị ẩn',
              linkType: 'term',
              visible: true,
              termTarget: {
                id: 12,
                slug: 'an-roi',
                visible: false,
                vocabularyKey: 'linh-vuc',
                vocabularyVisible: true,
                basePath: '/courses/',
              },
            },
          ],
        },
        {
          label: 'Thuộc bộ phân loại ẩn',
          linkType: 'term',
          visible: true,
          termTarget: {
            id: 13,
            slug: 'noi-bo',
            visible: true,
            vocabularyKey: 'noi-bo',
            vocabularyVisible: false,
            basePath: '/courses/',
          },
        },
        {
          label: 'Trang giới thiệu (draft)',
          linkType: 'page',
          visible: true,
          pageTarget: { id: 20, slug: 'gioi-thieu', status: 'draft' },
        },
      ],
      footer: [],
    }

    const resolved = resolveNavigation(raw, DEFAULT_FEATURES)

    expect(resolved.header.map((i) => i.label)).toEqual([
      'Khóa FPV (published)',
      'Nhóm Flycam (visible)',
    ])
    expect(resolved.header[0]?.href).toBe('/courses/fpv-ready-to-fly/')
    expect(resolved.header[1]?.href).toBe('/courses/?linh-vuc=flycam')
    expect(resolved.header[1]?.children).toHaveLength(1)
    expect(resolved.header[1]?.children[0]?.href).toBe('/courses/?linh-vuc=flycam-cinematic')
  })

  it('AC-NAV-02: hides items with featureFlag when disabled and shows them when enabled', () => {
    const raw: RawNavigationData = {
      header: [
        {
          label: 'Khóa học',
          linkType: 'url',
          url: '/courses/',
          visible: true,
        },
        {
          label: 'BAY Store',
          linkType: 'url',
          url: '/store/',
          visible: true,
          featureFlag: 'store',
        },
      ],
      footer: [
        {
          title: 'Học viện',
          visible: true,
          items: [
            {
              label: 'Chính sách bảo mật',
              linkType: 'page',
              visible: true,
              pageTarget: { id: 1, slug: 'chinh-sach-bao-mat', status: 'published' },
            },
          ],
        },
        {
          title: 'BAY Store',
          visible: true,
          featureFlag: 'store',
          items: [
            {
              label: 'Thiết bị DJI',
              linkType: 'url',
              url: '/store/',
              visible: true,
            },
          ],
        },
      ],
    }

    const withStoreOff = resolveNavigation(raw, { ...DEFAULT_FEATURES, store: false })
    expect(withStoreOff.header.map((i) => i.label)).toEqual(['Khóa học'])
    expect(withStoreOff.footer.map((c) => c.title)).toEqual(['Học viện'])

    const withStoreOn = resolveNavigation(raw, { ...DEFAULT_FEATURES, store: true })
    expect(withStoreOn.header.map((i) => i.label)).toEqual(['Khóa học', 'BAY Store'])
    expect(withStoreOn.footer.map((c) => c.title)).toEqual(['Học viện', 'BAY Store'])
  })

  it('enforces max 2 levels, rejects unsafe URLs, hides visible=false items and empty footer columns', () => {
    const raw: RawNavigationData = {
      header: [
        {
          label: 'Mục bị tắt visible',
          linkType: 'url',
          url: '/courses/',
          visible: false,
        },
        {
          label: 'URL nguy hiểm',
          linkType: 'url',
          url: 'javascript:alert(1)',
          visible: true,
        },
        {
          label: 'Dự án',
          linkType: 'url',
          url: '/projects/',
          visible: true,
          children: [
            {
              label: 'Cấp 2 hợp lệ',
              linkType: 'url',
              url: 'https://bayacademy.com.vn/projects/',
              openInNewTab: true,
              visible: true,
              children: [
                {
                  label: 'Cấp 3 phải bị cắt',
                  linkType: 'url',
                  url: '/level-3/',
                  visible: true,
                },
              ],
            },
          ],
        },
      ],
      footer: [
        {
          title: 'Cột rỗng vì mọi mục hỏng',
          visible: true,
          items: [
            {
              label: 'Trang nháp',
              linkType: 'page',
              visible: true,
              pageTarget: { id: 99, slug: 'nhap', status: 'draft' },
            },
          ],
        },
      ],
    }

    const resolved = resolveNavigation(raw, DEFAULT_FEATURES)
    expect(resolved.header).toHaveLength(1)
    expect(resolved.header[0]?.children).toHaveLength(1)
    expect(resolved.header[0]?.children[0]?.openInNewTab).toBe(true)
    expect(resolved.header[0]?.children[0]?.children).toEqual([])
    expect(resolved.footer).toEqual([])
  })

  it('normalizes internal custom public URLs to trailing slash without altering external or excluded links', () => {
    const raw: RawNavigationData = {
      header: [
        { label: 'Khóa học', linkType: 'url', url: '/courses', visible: true },
        { label: 'Dự án FPV', linkType: 'url', url: '/projects?loai-job=fpv', visible: true },
        { label: 'Giới thiệu', linkType: 'url', url: '/p/gioi-thieu#doi-ngu', visible: true },
        {
          label: 'Facebook',
          linkType: 'url',
          url: 'https://facebook.com/bayacademy',
          visible: true,
        },
        { label: 'Sitemap', linkType: 'url', url: '/sitemap.xml', visible: true },
      ],
      footer: [],
    }

    const resolved = resolveNavigation(raw, DEFAULT_FEATURES)
    expect(resolved.header.map((i) => i.href)).toEqual([
      '/courses/',
      '/projects/?loai-job=fpv',
      '/p/gioi-thieu/#doi-ngu',
      'https://facebook.com/bayacademy',
      '/sitemap.xml',
    ])
  })
})
