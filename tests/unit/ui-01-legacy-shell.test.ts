import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import { SiteSettings } from '@/globals/SiteSettings'
import {
  formatDisplayPhone,
  normalizeMessengerUrl,
  normalizeMoitNoticeUrl,
  validateMessengerUrl,
  validateMoitNoticeUrl,
} from '@/lib/footer-business'
import { buildSiteLayoutProps } from '@/lib/layout-props'

function collectNamedFields(fields: Field[]): Field[] {
  const out: Field[] = []
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        out.push(...collectNamedFields(tab.fields))
      }
      continue
    }
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectNamedFields(field.fields))
      continue
    }
    out.push(field)
  }
  return out
}

describe('UI-01 — moitNoticeUrl & messengerUrl strict HTTPS validators + phone formatter', () => {
  it('validates moitNoticeUrl: allows empty or valid https:// URLs and rejects http:// or unsafe schemes', () => {
    expect(validateMoitNoticeUrl(null)).toBe(true)
    expect(validateMoitNoticeUrl(undefined)).toBe(true)
    expect(validateMoitNoticeUrl('')).toBe(true)
    expect(validateMoitNoticeUrl('   ')).toBe(true)

    expect(validateMoitNoticeUrl('https://online.gov.vn/Home/WebDetails/123456')).toBe(true)
    expect(validateMoitNoticeUrl('  https://online.gov.vn/Home/WebDetails/123456  ')).toBe(true)
    expect(normalizeMoitNoticeUrl('  https://online.gov.vn/Home/WebDetails/123456  ')).toBe(
      'https://online.gov.vn/Home/WebDetails/123456',
    )
    expect(normalizeMoitNoticeUrl('')).toBeNull()

    const invalidCases = [
      'http://online.gov.vn/Home/WebDetails/123456',
      'HTTP://online.gov.vn/Home/WebDetails/123456',
      'online.gov.vn/Home/WebDetails/123456',
      '//online.gov.vn/Home/WebDetails/123456',
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://online.gov.vn/file',
      'https://localhost/test',
      'https://user:pass@online.gov.vn/Home',
      'https://online.gov.vn/Home with spaces',
      'not a url',
    ]

    for (const candidate of invalidCases) {
      const res = validateMoitNoticeUrl(candidate)
      expect(typeof res, `Expected rejection string for "${candidate}"`).toBe('string')
      expect(normalizeMoitNoticeUrl(candidate)).toBeNull()
    }
  })

  it('validates messengerUrl: allows empty or https://m.me/... and https://www.messenger.com/... only', () => {
    expect(validateMessengerUrl(null)).toBe(true)
    expect(validateMessengerUrl(undefined)).toBe(true)
    expect(validateMessengerUrl('')).toBe(true)
    expect(validateMessengerUrl('   ')).toBe(true)

    expect(validateMessengerUrl('https://m.me/bayacademy')).toBe(true)
    expect(validateMessengerUrl('  https://m.me/bayacademy.vn  ')).toBe(true)
    expect(validateMessengerUrl('https://www.messenger.com/t/bayacademy')).toBe(true)
    expect(validateMessengerUrl('https://www.messenger.com/t/1000123456789')).toBe(true)

    expect(normalizeMessengerUrl('  https://m.me/bayacademy  ')).toBe('https://m.me/bayacademy')
    expect(normalizeMessengerUrl('https://www.messenger.com/t/bayacademy')).toBe(
      'https://www.messenger.com/t/bayacademy',
    )
    expect(normalizeMessengerUrl('')).toBeNull()

    const invalidCases = [
      'http://m.me/bayacademy',
      'http://www.messenger.com/t/bayacademy',
      'm.me/bayacademy',
      'www.messenger.com/t/bayacademy',
      'https://messenger.com/t/bayacademy',
      'https://facebook.com/bayacademy',
      'https://m.me.evil.com/bayacademy',
      'https://www.messenger.com.evil.com/t/bayacademy',
      'https://m.me',
      'https://m.me/',
      'https://www.messenger.com',
      'https://www.messenger.com/',
      'https://m.me:8443/bayacademy',
      'https://user:pass@m.me/bayacademy',
      'javascript:alert(1)',
      '//m.me/bayacademy',
      'https://m.me/bay academy',
    ]

    for (const candidate of invalidCases) {
      const res = validateMessengerUrl(candidate)
      expect(typeof res, `Expected rejection string for "${candidate}"`).toBe('string')
      expect(normalizeMessengerUrl(candidate)).toBeNull()
    }
  })

  it('formats Vietnamese 10-digit phone numbers cleanly as 4-3-3 (e.g. 0919 789 683)', () => {
    expect(formatDisplayPhone('0919789683')).toBe('0919 789 683')
    expect(formatDisplayPhone('0919 789 683')).toBe('0919 789 683')
    expect(formatDisplayPhone('0919-789-683')).toBe('0919 789 683')
    expect(formatDisplayPhone('+84919789683')).toBe('0919 789 683')
    expect(formatDisplayPhone('84919789683')).toBe('0919 789 683')
    expect(formatDisplayPhone('0900 000 000')).toBe('0900 000 000')
    expect(formatDisplayPhone('1900 1234')).toBe('1900 1234')
    expect(formatDisplayPhone('')).toBeNull()
    expect(formatDisplayPhone(null)).toBeNull()
  })

  it('maps moitNoticeUrl and messengerUrl into SiteLayoutProps defensively and drops non-HTTPS URLs', () => {
    const valid = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        contact: {
          hotline: '0919789683',
          zaloUrl: 'https://zalo.me/0919789683',
          messengerUrl: 'https://m.me/bayacademy',
          moitNoticeUrl: 'https://online.gov.vn/Home/WebDetails/123456',
        },
      },
    })

    expect(valid.footer.contact.hotline).toBe('0919 789 683')
    expect(valid.footer.contact.hotlineHref).toBe('tel:0919789683')
    expect(valid.footer.contact.zaloUrl).toBe('https://zalo.me/0919789683')
    expect(valid.footer.moitNoticeUrl).toBe('https://online.gov.vn/Home/WebDetails/123456')
    expect(valid.floating.messengerUrl).toBe('https://m.me/bayacademy')
    expect(valid.floating.zaloUrl).toBe('https://zalo.me/0919789683')
    expect(valid.floating.visible).toBe(true)

    const unsafe = buildSiteLayoutProps({
      navigation: { header: [], footer: [] },
      settings: {
        siteName: 'BAY Academy',
        contact: {
          hotline: '0919789683',
          fanpageUrl: 'https://facebook.com/bayacademy',
          messengerUrl: 'http://m.me/bayacademy',
          moitNoticeUrl: 'http://online.gov.vn/Home/WebDetails/123456',
        },
      },
    })

    expect(unsafe.footer.moitNoticeUrl).toBeNull()
    expect(unsafe.floating.messengerUrl).toBeNull()
    expect(unsafe.floating.zaloUrl).toBeNull()
    // Only hotline & fanpage set -> floating Messenger/Zalo buttons are hidden
    expect(unsafe.floating.visible).toBe(false)
  })

  it('registers moitNoticeUrl and messengerUrl in SiteSettings contact group with validators', () => {
    const allFields = collectNamedFields(SiteSettings.fields)
    const contactGroup = allFields.find(
      (f) => f.type === 'group' && 'name' in f && f.name === 'contact',
    )
    expect(contactGroup).toBeDefined()
    if (contactGroup && contactGroup.type === 'group') {
      const flatContactFields = collectNamedFields(contactGroup.fields)
      const moitField = flatContactFields.find((f) => 'name' in f && f.name === 'moitNoticeUrl')
      const messengerField = flatContactFields.find((f) => 'name' in f && f.name === 'messengerUrl')

      expect(moitField).toBeDefined()
      expect(messengerField).toBeDefined()
      expect(moitField && 'validate' in moitField ? moitField.validate : undefined).toBeTypeOf(
        'function',
      )
      expect(
        messengerField && 'validate' in messengerField ? messengerField.validate : undefined,
      ).toBeTypeOf('function')
    }
  })
})
