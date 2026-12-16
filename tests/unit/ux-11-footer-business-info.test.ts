import fs from 'node:fs'
import path from 'node:path'

import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import { SiteSettings } from '@/globals/SiteSettings'
import {
  buildFooterBusinessRegRows,
  DEFAULT_FOOTER_MAP_TITLE,
  normalizeGoogleMapsEmbedUrl,
  validateAmendmentCount,
  validateGoogleMapsEmbedUrl,
} from '@/lib/footer-business'
import { buildSiteLayoutProps } from '@/lib/layout-props'

const VALID_MAP_EMBED_URL =
  'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.0968!2d105.78!3d21.0285!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x0%3A0x0!2zMjHCsDAxJzQyLjYiTiAxMDXCsDQ2JzQ4LjAiRQ!5e0!3m2!1svi!2svn!4v1700000000000!5m2!1svi!2svn'

describe('UX-11 — Google Maps embed URL validation & amendmentCount validation', () => {
  it('accepts empty values and valid https://www.google.com/maps/embed?pb=... URLs', () => {
    expect(validateGoogleMapsEmbedUrl(null)).toBe(true)
    expect(validateGoogleMapsEmbedUrl(undefined)).toBe(true)
    expect(validateGoogleMapsEmbedUrl('')).toBe(true)
    expect(validateGoogleMapsEmbedUrl('   ')).toBe(true)
    expect(validateGoogleMapsEmbedUrl(VALID_MAP_EMBED_URL)).toBe(true)
    expect(validateGoogleMapsEmbedUrl(`  ${VALID_MAP_EMBED_URL}  `)).toBe(true)

    expect(normalizeGoogleMapsEmbedUrl(`  ${VALID_MAP_EMBED_URL}  `)).toBe(VALID_MAP_EMBED_URL)
    expect(normalizeGoogleMapsEmbedUrl('')).toBeNull()
  })

  it('rejects http://, foreign domains, javascript:, data:, and missing pb param with Vietnamese errors', () => {
    const invalidCases = [
      'http://www.google.com/maps/embed?pb=!1m18!1m12',
      'https://maps.google.com/maps/embed?pb=!1m18!1m12',
      'https://google.com/maps/embed?pb=!1m18!1m12',
      'https://www.google.com.evil.com/maps/embed?pb=!1m18!1m12',
      'https://evil.example/maps/embed?pb=!1m18!1m12',
      'https://www.google.com/maps/place/Hanoi',
      'https://www.google.com/maps/embed?pb=',
      'https://www.google.com/maps/embed?q=Hanoi',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'https://user:pass@www.google.com/maps/embed?pb=!1m18',
      'https://www.google.com:8443/maps/embed?pb=!1m18',
      'not a url at all',
    ]

    for (const candidate of invalidCases) {
      const result = validateGoogleMapsEmbedUrl(candidate)
      expect(typeof result, `Expected rejection string for "${candidate}"`).toBe('string')
      expect(String(result)).toContain('https://www.google.com/maps/embed?pb=')
      expect(normalizeGoogleMapsEmbedUrl(candidate)).toBeNull()
    }
  })

  it('validates optional amendmentCount as integer >= 1', () => {
    expect(validateAmendmentCount(null)).toBe(true)
    expect(validateAmendmentCount(undefined)).toBe(true)
    expect(validateAmendmentCount(1)).toBe(true)
    expect(validateAmendmentCount(5)).toBe(true)

    expect(typeof validateAmendmentCount(0)).toBe('string')
    expect(typeof validateAmendmentCount(-2)).toBe('string')
    expect(typeof validateAmendmentCount(1.5)).toBe('string')
  })
})

describe('UX-11 — Footer business registration rows & blank-line hiding', () => {
  it('renders all 4 ĐKKD rows formatted in Vietnam timezone dd/MM/yyyy when populated', () => {
    // 2020-05-14T18:00:00.000Z = 15/05/2020 01:00 in Asia/Ho_Chi_Minh
    const rows = buildFooterBusinessRegRows({
      businessRegNumber: '0109123456',
      firstIssuedDate: '2020-05-14T18:00:00.000Z',
      lastAmendedDate: '2025-11-20T02:00:00.000Z',
      amendmentCount: 3,
      issuingAuthority: 'Sở Kế hoạch và Đầu tư TP. Hà Nội',
    })

    expect(rows).toEqual([
      {
        key: 'businessRegNumber',
        label: 'Giấy chứng nhận ĐKKD số',
        value: '0109123456',
      },
      {
        key: 'firstIssuedDate',
        label: 'Cấp lần đầu ngày',
        value: '15/05/2020',
      },
      {
        key: 'lastAmendedDate',
        label: 'Đăng ký thay đổi lần thứ 3 ngày',
        value: '20/11/2025',
      },
      {
        key: 'issuingAuthority',
        label: 'Cơ quan cấp',
        value: 'Sở Kế hoạch và Đầu tư TP. Hà Nội',
      },
    ])
  })

  it('omits empty rows and returns empty array when all fields are blank', () => {
    const partial = buildFooterBusinessRegRows({
      businessRegNumber: '0109998888',
      firstIssuedDate: null,
      lastAmendedDate: '',
      amendmentCount: 2,
      issuingAuthority: '   ',
    })
    expect(partial).toEqual([
      {
        key: 'businessRegNumber',
        label: 'Giấy chứng nhận ĐKKD số',
        value: '0109998888',
      },
    ])

    const withoutCount = buildFooterBusinessRegRows({
      lastAmendedDate: '2026-01-10T03:00:00.000Z',
      amendmentCount: null,
    })
    expect(withoutCount).toEqual([
      {
        key: 'lastAmendedDate',
        label: 'Đăng ký thay đổi gần nhất ngày',
        value: '10/01/2026',
      },
    ])

    expect(buildFooterBusinessRegRows(null)).toEqual([])
    expect(buildFooterBusinessRegRows({})).toEqual([])
    expect(
      buildFooterBusinessRegRows({
        businessRegNumber: '   ',
        firstIssuedDate: 'invalid-date',
        lastAmendedDate: null,
        issuingAuthority: '',
      }),
    ).toEqual([])
  })

  it('maps company and map groups safely into SiteLayoutProps.footer', () => {
    const populated = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        contact: {
          hotline: '0900 123 456',
          email: 'lienhe@bayacademy.com.vn',
        },
        company: {
          companyName: 'Công ty TNHH Đào tạo Bay UAV Việt Nam',
          tagline: 'Đào tạo bay thực chiến chuẩn an toàn hàng không.',
          businessRegNumber: '0109123456',
          firstIssuedDate: '2021-03-10T02:00:00.000Z',
          lastAmendedDate: '2025-08-22T02:00:00.000Z',
          amendmentCount: 2,
          issuingAuthority: 'Sở KH&ĐT TP. Hà Nội',
        },
        map: {
          mapEmbedUrl: VALID_MAP_EMBED_URL,
          mapTitle: '',
        },
      },
    })

    expect(populated.footer.company.companyName).toBe('Công ty TNHH Đào tạo Bay UAV Việt Nam')
    expect(populated.footer.company.tagline).toBe(
      'Đào tạo bay thực chiến chuẩn an toàn hàng không.',
    )
    expect(populated.footer.company.businessRegRows).toHaveLength(4)
    expect(populated.footer.map).toEqual({
      title: DEFAULT_FOOTER_MAP_TITLE,
      embedUrl: VALID_MAP_EMBED_URL,
    })

    // Unsafe map URL is dropped defensively even if somehow stored directly in DB
    const unsafe = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        map: {
          mapEmbedUrl: 'javascript:alert(1)',
          mapTitle: 'Bản đồ',
        },
      },
    })
    expect(unsafe.footer.map).toBeNull()
    expect(unsafe.footer.company.companyName).toBeNull()
    expect(unsafe.footer.company.businessRegRows).toEqual([])
  })
})

function collectGroupFields(fields: Field[]): Field[] {
  const out: Field[] = []
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        out.push(...collectGroupFields(tab.fields))
      }
      continue
    }
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectGroupFields(field.fields))
      continue
    }
    out.push(field)
  }
  return out
}

function collectNamedFieldNames(fields: Field[]): string[] {
  const out: string[] = []
  for (const field of fields) {
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectNamedFieldNames(field.fields))
      continue
    }
    if ('name' in field && field.name) {
      out.push(field.name)
    }
  }
  return out
}

describe('UX-11 — SiteSettings global schema & CSP frame-src configuration', () => {
  it('defines optional company and map groups in SiteSettings with Vietnamese labels', () => {
    const allFields = collectGroupFields(SiteSettings.fields)
    const companyGroup = allFields.find(
      (f) => f.type === 'group' && 'name' in f && f.name === 'company',
    )
    expect(companyGroup).toBeDefined()
    if (companyGroup && companyGroup.type === 'group') {
      expect(companyGroup.label).toBe('Thông tin doanh nghiệp (chân trang)')
      const names = collectNamedFieldNames(companyGroup.fields)
      expect(names.sort()).toEqual(
        [
          'companyName',
          'tagline',
          'businessRegNumber',
          'firstIssuedDate',
          'lastAmendedDate',
          'amendmentCount',
          'issuingAuthority',
        ].sort(),
      )
    }

    const mapGroup = allFields.find((f) => f.type === 'group' && 'name' in f && f.name === 'map')
    expect(mapGroup).toBeDefined()
    if (mapGroup && mapGroup.type === 'group') {
      const names = mapGroup.fields.map((f) => ('name' in f ? f.name : ''))
      expect(names).toContain('mapEmbedUrl')
      expect(names).toContain('mapTitle')
      const mapTitleField = mapGroup.fields.find((f) => 'name' in f && f.name === 'mapTitle')
      expect(
        mapTitleField && 'defaultValue' in mapTitleField ? mapTitleField.defaultValue : null,
      ).toBe('Vị trí')
    }
  })

  it('adds https://www.google.com strictly to frame-src in both next.config.ts and Caddyfile without weakening SVG sandbox CSP', () => {
    const rootDir = path.resolve(import.meta.dirname, '../..')
    const nextConfigText = fs.readFileSync(path.join(rootDir, 'next.config.ts'), 'utf8')
    const caddyfileText = fs.readFileSync(path.join(rootDir, 'Caddyfile'), 'utf8')

    expect(nextConfigText).toMatch(/frame-src[^";\n]*https:\/\/www\.google\.com/)
    expect(nextConfigText).toContain("default-src 'none'; style-src 'unsafe-inline'; sandbox")

    expect(caddyfileText).toMatch(/frame-src[^";\n]*https:\/\/www\.google\.com/)
    expect(caddyfileText).toContain(
      "Content-Security-Policy \"default-src 'none'; style-src 'unsafe-inline'; sandbox\"",
    )
  })
})
