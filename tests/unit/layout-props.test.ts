import { describe, expect, it } from 'vitest'

import { resolveNavigation } from '@/domain/navigation'
import { buildSiteLayoutProps, getClassStatusBadgeSpec } from '@/lib/layout-props'

describe('E3-06 — Navigation resolution -> Layout props mapping', () => {
  it('maps resolved navigation + site-settings into Header, Footer, FloatingContacts, and TrustStrip props', () => {
    const resolvedNav = resolveNavigation(
      {
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            children: [
              {
                label: 'FPV',
                linkType: 'term',
                visible: true,
                termTarget: {
                  id: 1,
                  slug: 'fpv',
                  visible: true,
                  vocabularyKey: 'linh-vuc',
                  vocabularyVisible: true,
                  basePath: '/courses/',
                },
              },
              {
                label: 'Ẩn rồi',
                linkType: 'term',
                visible: true,
                termTarget: {
                  id: 2,
                  slug: 'hidden',
                  visible: false,
                  vocabularyKey: 'linh-vuc',
                  vocabularyVisible: true,
                  basePath: '/courses/',
                },
              },
            ],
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
            title: 'Khóa học',
            visible: true,
            items: [{ label: 'Tất cả khóa học', linkType: 'url', url: '/courses/', visible: true }],
          },
          {
            title: 'Cột rỗng',
            visible: true,
            items: [
              {
                label: 'Trang nháp',
                linkType: 'page',
                visible: true,
                pageTarget: { id: 9, slug: 'draft', status: 'draft' },
              },
            ],
          },
        ],
      },
      { store: false, accounts: false, onlinePayment: false },
    )

    const props = buildSiteLayoutProps({
      navigation: resolvedNav,
      settings: {
        siteName: 'BAY Academy',
        contact: {
          hotline: '0900 123 456',
          email: 'lienhe@bayacademy.com.vn',
          address: 'Hà Nội',
          zaloUrl: 'https://zalo.me/0900123456',
          messengerUrl: 'https://m.me/bayacademy',
          moitNoticeUrl: 'https://online.gov.vn/Home/WebDetails/12345',
          fanpageUrl: 'https://facebook.com/bayacademy',
          youtubeUrl: 'https://youtube.com/@bayacademy',
          tiktokUrl: null,
        },
        trustStats: [
          { value: '1.200+', label: 'học viên tốt nghiệp' },
          { value: '   ', label: 'invalid blank' },
          { value: '3', label: 'sân bay thực hành' },
        ],
      },
    })

    // Header
    expect(props.header.siteName).toBe('BAY Academy')
    expect(props.header.navItems.map((i) => i.label)).toEqual(['Khóa học'])
    expect(props.header.navItems[0]?.children.map((c) => c.label)).toEqual(['FPV'])
    expect(props.header.hotline).toBe('0900 123 456')
    expect(props.header.hotlineHref).toBe('tel:0900123456')
    expect(props.header.ctaLabel).toBe('Đăng ký tư vấn')
    expect(props.header.ctaHref).toBe('https://zalo.me/0900123456')
    expect(props.header.ctaExternal).toBe(true)

    // Footer
    expect(props.footer.columns.map((c) => c.title)).toEqual(['Khóa học'])
    expect(props.footer.contact.email).toBe('lienhe@bayacademy.com.vn')
    expect(props.footer.contact.zaloUrl).toBe('https://zalo.me/0900123456')
    expect(props.footer.moitNoticeUrl).toBe('https://online.gov.vn/Home/WebDetails/12345')
    expect(props.footer.contact.socialLinks.map((s) => s.label)).toEqual([
      'Fanpage',
      'YouTube',
      'Zalo',
    ])

    // Floating contacts visible (Messenger + Zalo)
    expect(props.floating.visible).toBe(true)
    expect(props.floating.messengerUrl).toBe('https://m.me/bayacademy')
    expect(props.floating.zaloUrl).toBe('https://zalo.me/0900123456')

    // TrustStrip filters blank entries
    expect(props.trustStrip.stats).toEqual([
      { value: '1.200+', label: 'học viên tốt nghiệp' },
      { value: '3', label: 'sân bay thực hành' },
    ])
  })

  it('hides FloatingContacts and TrustStrip cleanly when site-settings fields are unconfigured', () => {
    const props = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        contact: {},
        trustStats: [],
      },
    })

    expect(props.floating.visible).toBe(false)
    expect(props.floating.messengerUrl).toBeNull()
    expect(props.floating.zaloUrl).toBeNull()
    expect(props.footer.moitNoticeUrl).toBeNull()
    expect(props.header.hotline).toBeNull()
    expect(props.header.ctaHref).toBe('/courses/')
    expect(props.header.ctaExternal).toBe(false)
    expect(props.trustStrip.stats).toEqual([])
  })

  it('maps class statuses to semantic tone tokens and Vietnamese labels', () => {
    expect(getClassStatusBadgeSpec({ status: 'open', seatsLeft: 6 })).toEqual({
      label: 'Còn 6 chỗ',
      tone: 'success',
    })
    expect(getClassStatusBadgeSpec({ status: 'open' })).toEqual({
      label: 'Còn chỗ',
      tone: 'success',
    })
    expect(getClassStatusBadgeSpec({ status: 'almost_full', seatsLeft: 2 })).toEqual({
      label: 'Còn 2 chỗ',
      tone: 'warning',
    })
    expect(getClassStatusBadgeSpec({ status: 'full' })).toEqual({
      label: 'Đã đủ chỗ',
      tone: 'danger',
    })
    expect(getClassStatusBadgeSpec({ status: 'closed', postponed: true })).toEqual({
      label: 'Tạm hoãn',
      tone: 'orange',
    })
    expect(getClassStatusBadgeSpec({ status: 'closed' })).toEqual({
      label: 'Đóng đăng ký',
      tone: 'danger',
    })
    expect(getClassStatusBadgeSpec({ status: 'waitlist' })).toEqual({
      label: 'Đăng ký sớm',
      tone: 'info',
    })
  })
})
