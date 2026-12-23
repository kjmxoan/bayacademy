import type { Field, SanitizedConfig } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import {
  buildFooterBusinessRegCards,
  isBankVietQrIncomplete,
  normalizeSocialUrl,
  validateLastAmendedDate,
} from '@/lib/footer-business'
import { buildSiteLayoutProps } from '@/lib/layout-props'

const EXPECTED_SITE_SETTINGS_TABS = [
  'Thương hiệu & SEO',
  'Chân trang · Doanh nghiệp',
  'Chân trang · Liên hệ & Mạng xã hội',
  'Chân trang · Vị trí',
  'Số liệu trang chủ',
  'Thanh toán',
  'Vận hành',
] as const

const BASELINE_SITE_SETTINGS_DATA_PATHS = [
  'siteName',
  'seo',
  'seo.logo',
  'seo.logoOnDark',
  'seo.favicon',
  'seo.defaultDescription',
  'seo.defaultOgImage',
  'contact',
  'contact.hotline',
  'contact.email',
  'contact.address',
  'contact.zaloUrl',
  'contact.fanpageUrl',
  'contact.youtubeUrl',
  'contact.tiktokUrl',
  'contact.messengerUrl',
  'contact.moitNoticeUrl',
  'company',
  'company.companyName',
  'company.tagline',
  'company.businessRegNumber',
  'company.firstIssuedDate',
  'company.lastAmendedDate',
  'company.amendmentCount',
  'company.issuingAuthority',
  'map',
  'map.mapEmbedUrl',
  'map.mapTitle',
  'trustStats',
  'trustStats.value',
  'trustStats.label',
  'bank',
  'bank.bankBin',
  'bank.accountNumber',
  'bank.accountName',
  'thresholds',
  'thresholds.waitlistThresholdDefault',
  'thresholds.almostFullSeats',
  'thresholds.alertNewHours',
  'thresholds.alertHeldDays',
  'features',
  'features.store',
  'features.accounts',
  'features.googleLogin',
  'features.onlinePayment',
  'legal',
  'legal.consentText',
  'createdAt',
  'updatedAt',
].sort()

function collectDataFieldPaths(fields: Field[], prefix = ''): string[] {
  const out: string[] = []
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const nextPrefix =
          'name' in tab && typeof tab.name === 'string' && tab.name.length > 0
            ? prefix
              ? `${prefix}.${tab.name}`
              : tab.name
            : prefix
        out.push(...collectDataFieldPaths(tab.fields, nextPrefix))
      }
      continue
    }
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectDataFieldPaths(field.fields, prefix))
      continue
    }
    if (field.type === 'ui') {
      continue
    }
    if (!('name' in field) || !field.name || field.name === 'id') {
      continue
    }
    const path = prefix ? `${prefix}.${field.name}` : field.name
    out.push(path)
    if (field.type === 'group' || field.type === 'array') {
      out.push(...collectDataFieldPaths(field.fields, path))
    }
  }
  return out
}

function hasRowWithFields(fields: Field[], pair: [string, string]): boolean {
  for (const field of fields) {
    if (field.type === 'row') {
      const names = field.fields
        .map((f) => ('name' in f ? f.name : undefined))
        .filter((n): n is string => Boolean(n))
      if (names.includes(pair[0]) && names.includes(pair[1])) {
        return true
      }
    }
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        if (hasRowWithFields(tab.fields, pair)) return true
      }
    }
    if (field.type === 'group' || field.type === 'collapsible' || field.type === 'array') {
      if (hasRowWithFields(field.fields, pair)) return true
    }
  }
  return false
}

describe('UX-12 — Social URL normalization & company date validation', () => {
  it('prepends https:// when protocol is missing and allows http/https only', () => {
    expect(normalizeSocialUrl('')).toEqual({ ok: true, value: '' })
    expect(normalizeSocialUrl('   ')).toEqual({ ok: true, value: '' })
    expect(normalizeSocialUrl(null)).toEqual({ ok: true, value: null })
    expect(normalizeSocialUrl(undefined)).toEqual({ ok: true, value: undefined })

    expect(normalizeSocialUrl('zalo.me/0900000000')).toEqual({
      ok: true,
      value: 'https://zalo.me/0900000000',
    })
    expect(normalizeSocialUrl('facebook.com/bayacademy.vn')).toEqual({
      ok: true,
      value: 'https://facebook.com/bayacademy.vn',
    })
    expect(normalizeSocialUrl('  www.youtube.com/@bayacademy  ')).toEqual({
      ok: true,
      value: 'https://www.youtube.com/@bayacademy',
    })
    expect(normalizeSocialUrl('https://tiktok.com/@bayacademy')).toEqual({
      ok: true,
      value: 'https://tiktok.com/@bayacademy',
    })
    expect(normalizeSocialUrl('http://example.com/page')).toEqual({
      ok: true,
      value: 'http://example.com/page',
    })

    for (const bad of [
      'javascript:alert(1)',
      'JAVASCRIPT:void(0)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://files.example.com/a',
      'mailto:test@example.com',
      '//evil.example.com/path',
      'not a valid url',
      'localhost',
    ]) {
      const res = normalizeSocialUrl(bad)
      expect(res.ok, `Expected rejection for "${bad}"`).toBe(false)
    }
  })

  it('rejects lastAmendedDate in the future or before firstIssuedDate using Vietnam calendar dates', () => {
    const fixedNow = new Date('2026-12-16T05:00:00.000Z') // 2026-12-16 12:00 VN

    expect(
      validateLastAmendedDate({
        lastAmendedDate: null,
        firstIssuedDate: '2020-05-15T05:00:00.000Z',
        now: fixedNow,
      }),
    ).toBe(true)

    expect(
      validateLastAmendedDate({
        lastAmendedDate: '2026-12-16T02:00:00.000Z',
        firstIssuedDate: '2020-05-15T05:00:00.000Z',
        now: fixedNow,
      }),
    ).toBe(true)

    expect(
      validateLastAmendedDate({
        lastAmendedDate: '2020-05-15T05:00:00.000Z',
        firstIssuedDate: '2020-05-15T05:00:00.000Z',
        now: fixedNow,
      }),
    ).toBe(true)

    // Future date in Vietnam timezone
    const futureResult = validateLastAmendedDate({
      lastAmendedDate: '2026-12-17T02:00:00.000Z',
      firstIssuedDate: '2020-05-15T05:00:00.000Z',
      now: fixedNow,
    })
    expect(typeof futureResult).toBe('string')
    expect(String(futureResult)).toContain('tương lai')

    // Before firstIssuedDate
    const beforeFirstResult = validateLastAmendedDate({
      lastAmendedDate: '2020-05-14T05:00:00.000Z',
      firstIssuedDate: '2020-05-15T05:00:00.000Z',
      now: fixedNow,
    })
    expect(typeof beforeFirstResult).toBe('string')
    expect(String(beforeFirstResult)).toContain('ngày cấp lần đầu')
  })
})

describe('UX-12 — Footer 4-block card model & visibility rules', () => {
  it('merges ĐKKD info into at most 2 cards and hides empty cards/blocks', () => {
    const fullCards = buildFooterBusinessRegCards({
      businessRegNumber: '0109876543',
      firstIssuedDate: '2020-05-14T18:00:00.000Z', // 15/05/2020 VN
      lastAmendedDate: '2025-11-20T05:00:00.000Z', // 20/11/2025 VN
      amendmentCount: 3,
      issuingAuthority: 'Sở Kế hoạch và Đầu tư TP. Hà Nội',
    })

    expect(fullCards).toEqual([
      {
        key: 'registration',
        label: 'Giấy chứng nhận ĐKKD',
        value: '0109876543',
        detail: 'Cấp lần đầu 15/05/2020 · Thay đổi lần 3 20/11/2025',
      },
      {
        key: 'authority',
        label: 'Cơ quan cấp',
        value: 'Sở Kế hoạch và Đầu tư TP. Hà Nội',
        detail: null,
      },
    ])

    // Partial: only registration number
    expect(
      buildFooterBusinessRegCards({
        businessRegNumber: '0109876543',
      }),
    ).toEqual([
      {
        key: 'registration',
        label: 'Giấy chứng nhận ĐKKD',
        value: '0109876543',
        detail: null,
      },
    ])

    // Partial: only authority
    expect(
      buildFooterBusinessRegCards({
        issuingAuthority: 'Sở KH&ĐT TP.HCM',
      }),
    ).toEqual([
      {
        key: 'authority',
        label: 'Cơ quan cấp',
        value: 'Sở KH&ĐT TP.HCM',
        detail: null,
      },
    ])

    // Blank -> empty array
    expect(buildFooterBusinessRegCards(null)).toEqual([])
    expect(buildFooterBusinessRegCards({})).toEqual([])
  })

  it('maps circular social links with exact platform & ariaLabel and hides missing platforms + detects incomplete bank config', () => {
    const props = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        contact: {
          address: 'Hà Nội',
          hotline: '0900 123 456',
          email: 'lienhe@bayacademy.com.vn',
          fanpageUrl: 'https://facebook.com/bay',
          youtubeUrl: 'https://youtube.com/@bay',
          tiktokUrl: null,
          zaloUrl: 'https://zalo.me/0900123456',
        },
        map: {
          mapEmbedUrl: '',
        },
      },
    })

    expect(props.footer.map).toBeNull()
    expect(props.footer.contact.socialLinks).toEqual([
      {
        platform: 'facebook',
        label: 'Fanpage',
        ariaLabel: 'Facebook',
        href: 'https://facebook.com/bay',
      },
      {
        platform: 'youtube',
        label: 'YouTube',
        ariaLabel: 'YouTube',
        href: 'https://youtube.com/@bay',
      },
      {
        platform: 'zalo',
        label: 'Zalo',
        ariaLabel: 'Zalo',
        href: 'https://zalo.me/0900123456',
      },
    ])

    expect(isBankVietQrIncomplete(null)).toBe(true)
    expect(
      isBankVietQrIncomplete({ bankBin: '970436', accountNumber: '12345', accountName: '' }),
    ).toBe(true)
    expect(
      isBankVietQrIncomplete({
        bankBin: '970436',
        accountNumber: '12345678',
        accountName: 'BAY ACADEMY',
      }),
    ).toBe(false)
  })
})

describe('UX-12 — SiteSettings 7 unnamed tabs, rows, hints, role-gating, and zero schema drift', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    const { default: configPromise } = await import('@/payload.config')
    config = await configPromise
  }, 20_000)

  it('organizes SiteSettings into exact 7 unnamed tabs with zero change to data field paths', () => {
    const siteSettings = config.globals.find((g) => g.slug === 'site-settings')
    expect(siteSettings).toBeDefined()

    const actualPaths = collectDataFieldPaths(siteSettings!.fields).sort()
    expect(actualPaths).toEqual(BASELINE_SITE_SETTINGS_DATA_PATHS)

    const tabsField = siteSettings!.fields.find((f) => f.type === 'tabs')
    expect(tabsField).toBeDefined()

    if (tabsField?.type === 'tabs') {
      expect(tabsField.tabs.map((t) => t.label)).toEqual([...EXPECTED_SITE_SETTINGS_TABS])
      for (const tab of tabsField.tabs) {
        expect('name' in tab ? tab.name : undefined).toBeUndefined()
      }

      // Footer tabs each have a hint UI field pointing to /#footer
      for (const footerTabLabel of [
        'Chân trang · Doanh nghiệp',
        'Chân trang · Liên hệ & Mạng xã hội',
        'Chân trang · Vị trí',
      ]) {
        const tab = tabsField.tabs.find((t) => t.label === footerTabLabel)
        expect(tab, `Missing tab ${footerTabLabel}`).toBeDefined()
        const hintField = tab?.fields.find((f) => f.type === 'ui')
        expect(hintField).toBeDefined()
        const custom =
          hintField && 'admin' in hintField
            ? (hintField.admin?.custom as { linkHref?: string; linkLabel?: string } | undefined)
            : undefined
        expect(custom?.linkHref).toBe('/#footer')
        expect(custom?.linkLabel).toBe('Xem trên web')
      }

      // Admin-only tabs Thanh toán & Vận hành hide from non-admins via admin.condition
      const adminUser = { id: 1, roles: ['admin'], active: true }
      const editorUser = { id: 2, roles: ['editor'], active: true }
      const consultantUser = { id: 3, roles: ['consultant'], active: true }

      for (const adminTabLabel of ['Thanh toán', 'Vận hành']) {
        const tab = tabsField.tabs.find((t) => t.label === adminTabLabel)
        const cond = tab?.admin?.condition
        expect(cond, `Tab "${adminTabLabel}" must define admin.condition`).toBeTypeOf('function')
        expect(
          cond?.(
            {},
            {},
            { blockData: {}, operation: 'update', path: [], user: adminUser as never },
          ),
        ).toBe(true)
        expect(
          cond?.(
            {},
            {},
            { blockData: {}, operation: 'update', path: [], user: editorUser as never },
          ),
        ).toBe(false)
        expect(
          cond?.(
            {},
            {},
            { blockData: {}, operation: 'update', path: [], user: consultantUser as never },
          ),
        ).toBe(false)
      }
    }

    // 2-column row pairings
    expect(hasRowWithFields(siteSettings!.fields, ['hotline', 'email'])).toBe(true)
    expect(hasRowWithFields(siteSettings!.fields, ['zaloUrl', 'fanpageUrl'])).toBe(true)
    expect(hasRowWithFields(siteSettings!.fields, ['youtubeUrl', 'tiktokUrl'])).toBe(true)
    expect(hasRowWithFields(siteSettings!.fields, ['messengerUrl', 'moitNoticeUrl'])).toBe(true)
    expect(hasRowWithFields(siteSettings!.fields, ['businessRegNumber', 'amendmentCount'])).toBe(
      true,
    )
    expect(hasRowWithFields(siteSettings!.fields, ['firstIssuedDate', 'lastAmendedDate'])).toBe(
      true,
    )
    expect(hasRowWithFields(siteSettings!.fields, ['bankBin', 'accountNumber'])).toBe(true)
    expect(
      hasRowWithFields(siteSettings!.fields, ['waitlistThresholdDefault', 'almostFullSeats']),
    ).toBe(true)
    expect(hasRowWithFields(siteSettings!.fields, ['alertNewHours', 'alertHeldDays'])).toBe(true)
  })
})
