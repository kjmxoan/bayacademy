import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  ADMIN_CUSTOM_NAV_ITEMS,
  ADMIN_ENTITY_DESCRIPTIONS,
  ADMIN_GROUP_LIST,
  ADMIN_GROUPS,
  DEFAULT_COLLAPSED_ADMIN_GROUPS,
  hideUnlessAdmin,
  hideUnlessConsultantOrAdmin,
  hideUnlessEditorOrAdmin,
} from '@/collections/admin-groups'
import {
  buildGettingStartedChecklist,
  buildQuickActionsForUser,
  computeUpcomingClassWindow,
} from '@/lib/admin-dashboard'
import {
  formatAdminBoolean,
  formatAdminVnDate,
  formatAdminVnDateTime,
  formatAdminVnd,
} from '@/lib/admin-format'
import type { LaunchReadinessSummary } from '@/lib/system-status'

const FORBIDDEN_JARGON_PATTERNS: ReadonlyArray<{ name: string; regex: RegExp }> = [
  { name: 'BR-xxx business rule code', regex: /\bBR-[A-Z]+-\d+\b/ },
  { name: 'E*-* ticket code', regex: /\bE\d+-\d+\b/ },
  { name: 'GĐ2 phase jargon', regex: /\bGĐ2\b/ },
  { name: 'Placement Items English label', regex: /Placement Items?/i },
  { name: 'OG Image English label', regex: /OG Image/i },
  { name: 'English (Slug) suffix', regex: /\(Slug\)/i },
  { name: 'English (Manual)/(Auto)/(Mixed) suffix', regex: /\((Manual|Auto|Mixed)\)/i },
  { name: 'English (Terms) suffix', regex: /\(Terms?\)/i },
  { name: 'English (Slots) suffix', regex: /\(Slots?\)/i },
]

function extractText(val: unknown): string {
  if (typeof val === 'string') return val
  if (
    val &&
    typeof val === 'object' &&
    'vi' in val &&
    typeof (val as { vi?: unknown }).vi === 'string'
  ) {
    return (val as { vi: string }).vi
  }
  return ''
}

function collectUserFacingStrings(
  fields: Field[],
  prefix: string,
  out: Array<{ path: string; text: string }>,
): void {
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const label = extractText(tab.label)
        if (label) out.push({ path: `${prefix}.tab(${label})`, text: label })
        collectUserFacingStrings(tab.fields, `${prefix}.tab`, out)
      }
      continue
    }
    if (field.type === 'collapsible' || field.type === 'row') {
      if ('label' in field) {
        const label = extractText(field.label)
        if (label) out.push({ path: `${prefix}.container`, text: label })
      }
      const desc =
        field.admin && 'description' in field.admin ? extractText(field.admin.description) : ''
      if (desc) out.push({ path: `${prefix}.container.desc`, text: desc })
      collectUserFacingStrings(field.fields, prefix, out)
      continue
    }
    if (!('name' in field) || !field.name) continue
    const path = `${prefix}.${field.name}`
    const label = extractText('label' in field ? field.label : undefined)
    if (label) out.push({ path: `${path}.label`, text: label })
    const desc =
      field.admin && 'description' in field.admin ? extractText(field.admin.description) : ''
    if (desc) out.push({ path: `${path}.description`, text: desc })

    if (field.type === 'select' || field.type === 'radio') {
      for (const opt of field.options) {
        if (typeof opt !== 'string') {
          const optLabel = extractText(opt.label)
          if (optLabel) out.push({ path: `${path}.option(${String(opt.value)})`, text: optLabel })
        }
      }
    }
    if (field.type === 'group' || field.type === 'array') {
      collectUserFacingStrings(field.fields, path, out)
    }
  }
}

function findFieldByName(fields: Field[], targetName: string): Field | undefined {
  for (const field of fields) {
    if ('name' in field && field.name === targetName) return field
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const found = findFieldByName(tab.fields, targetName)
        if (found) return found
      }
    }
    if (
      field.type === 'group' ||
      field.type === 'row' ||
      field.type === 'collapsible' ||
      field.type === 'array'
    ) {
      const found = findFieldByName(field.fields, targetName)
      if (found) return found
    }
  }
  return undefined
}

describe('UX-06 — Admin formatters (VND, Vietnam date/time, boolean badges)', () => {
  it('formats VND amounts with Vietnamese dot separators and ₫ symbol', () => {
    expect(formatAdminVnd(24_000_000)).toBe('24.000.000 ₫')
    expect(formatAdminVnd(6_500_000)).toBe('6.500.000 ₫')
    expect(formatAdminVnd(0)).toBe('0 ₫')
    expect(formatAdminVnd('12500000')).toBe('12.500.000 ₫')
    expect(formatAdminVnd(null)).toBe('—')
    expect(formatAdminVnd(undefined)).toBe('—')
    expect(formatAdminVnd('')).toBe('—')
    expect(formatAdminVnd(Number.NaN)).toBe('—')
    expect(formatAdminVnd('invalid')).toBe('—')
  })

  it('formats timestamps strictly as dd/MM/yyyy HH:mm in Asia/Ho_Chi_Minh timezone', () => {
    // 2026-12-31T17:05:00Z = 01/01/2027 00:05 in Asia/Ho_Chi_Minh (UTC+7)
    expect(formatAdminVnDateTime('2026-12-31T17:05:00.000Z')).toBe('01/01/2027 00:05')
    // 2026-12-15T08:30:00Z = 15/12/2026 15:30 in Asia/Ho_Chi_Minh
    expect(formatAdminVnDateTime(new Date('2026-12-15T08:30:00.000Z'))).toBe('15/12/2026 15:30')
    expect(formatAdminVnDateTime(null)).toBe('—')
    expect(formatAdminVnDateTime(undefined)).toBe('—')
    expect(formatAdminVnDateTime('')).toBe('—')
    expect(formatAdminVnDateTime('not-a-date')).toBe('—')
  })

  it('formats dates as dd/MM/yyyy in Asia/Ho_Chi_Minh timezone', () => {
    expect(formatAdminVnDate('2026-12-31T18:00:00.000Z')).toBe('01/01/2027')
    expect(formatAdminVnDate('2026-06-05T02:00:00.000Z')).toBe('05/06/2026')
    expect(formatAdminVnDate(null)).toBe('—')
    expect(formatAdminVnDate('bad')).toBe('—')
  })

  it('maps booleans to Bật/Tắt badge states', () => {
    expect(formatAdminBoolean(true)).toEqual({ label: 'Bật', active: true })
    expect(formatAdminBoolean(false)).toEqual({ label: 'Tắt', active: false })
    expect(formatAdminBoolean(undefined)).toEqual({ label: 'Tắt', active: false })
    expect(formatAdminBoolean(null)).toEqual({ label: 'Tắt', active: false })
  })
})

describe('UX-06 — Dashboard helpers (Quick Actions, Upcoming Classes window, Getting Started)', () => {
  it('filters quick actions accurately per role', () => {
    const adminActions = buildQuickActionsForUser({ roles: ['admin'], active: true })
    expect(adminActions.map((a) => a.label)).toEqual([
      'Xem phiếu mới',
      'Thêm khóa học',
      'Thêm lớp học',
      'Viết bài',
      'Sửa thông tin liên hệ',
    ])

    const consultantActions = buildQuickActionsForUser({ roles: ['consultant'], active: true })
    expect(consultantActions.map((a) => a.label)).toEqual(['Xem phiếu mới'])

    const editorActions = buildQuickActionsForUser({ roles: ['editor'], active: true })
    expect(editorActions.map((a) => a.label)).toEqual(['Thêm khóa học', 'Thêm lớp học', 'Viết bài'])
  })

  it('computes 14-day upcoming class window anchored to Vietnam midnight', () => {
    // 2026-12-15T18:30:00Z = 2026-12-16 01:30 VN -> start of VN day is 2026-12-15T17:00:00.000Z
    const { fromIso, toIso } = computeUpcomingClassWindow(new Date('2026-12-15T18:30:00.000Z'), 14)
    expect(fromIso).toBe('2026-12-15T17:00:00.000Z')
    // 14 full days inclusive of today -> +15 days from today's start = 2026-12-30T17:00:00.000Z
    expect(toIso).toBe('2026-12-30T17:00:00.000Z')
  })

  it('builds Getting Started checklist from Launch Readiness and logo presence', () => {
    const mockReadiness: LaunchReadinessSummary = {
      passedCount: 2,
      totalCount: 6,
      isReady: false,
      items: [
        {
          id: 'site_env',
          title: 'Môi trường',
          status: 'warn',
          statusLabel: 'Cần chú ý',
          summary: 'Staging',
          guidance: 'Switch to prod',
        },
        {
          id: 'sample_data',
          title: 'Dữ liệu mẫu',
          status: 'warn',
          statusLabel: 'Cần chú ý',
          summary: 'Còn 8 khóa học mẫu.',
          guidance: 'Xóa mẫu',
        },
        {
          id: 'admin_accounts',
          title: 'Admin',
          status: 'ok',
          statusLabel: 'Hoạt động',
          summary: 'Có 2 tài khoản Quản trị viên đang hoạt động.',
          guidance: 'OK',
        },
        {
          id: 'site_settings_ready',
          title: 'Liên hệ',
          status: 'warn',
          statusLabel: 'Cần chú ý',
          summary: 'Thiếu Hotline',
          guidance: 'Điền hotline',
        },
        {
          id: 'legal_pages',
          title: 'Pháp lý',
          status: 'ok',
          statusLabel: 'Hoạt động',
          summary: 'Đã xuất bản',
          guidance: 'OK',
        },
        {
          id: 'og_and_favicon',
          title: 'OG & Favicon',
          status: 'ok',
          statusLabel: 'Hoạt động',
          summary: 'Đủ',
          guidance: 'OK',
        },
      ],
    }

    const withoutLogo = buildGettingStartedChecklist({
      launchReadiness: mockReadiness,
      hasLogo: false,
    })
    expect(withoutLogo.totalCount).toBe(5)
    expect(withoutLogo.completedCount).toBe(2)
    expect(withoutLogo.items.find((i) => i.id === 'branding')?.done).toBe(false)
    expect(withoutLogo.items.find((i) => i.id === 'branding')?.href).toBe(
      '/admin/globals/site-settings',
    )

    const withReadySettings = buildGettingStartedChecklist({
      launchReadiness: {
        ...mockReadiness,
        items: mockReadiness.items.map((item) =>
          item.id === 'site_settings_ready' ? { ...item, status: 'ok' } : item,
        ),
      },
      hasLogo: true,
    })
    expect(withReadySettings.completedCount).toBe(3)
    expect(withReadySettings.items.find((i) => i.id === 'branding')?.done).toBe(true)
  })
})

describe('UX-06 — Payload config audit (groups, role visibility, cells, hideAPIURL, zero jargon)', () => {
  it('enforces role visibility helpers without altering access control', () => {
    const admin = { roles: ['admin'], active: true }
    const editor = { roles: ['editor'], active: true }
    const consultant = { roles: ['consultant'], active: true }

    expect(hideUnlessAdmin({ user: admin })).toBe(false)
    expect(hideUnlessAdmin({ user: editor })).toBe(true)
    expect(hideUnlessAdmin({ user: consultant })).toBe(true)

    expect(hideUnlessEditorOrAdmin({ user: admin })).toBe(false)
    expect(hideUnlessEditorOrAdmin({ user: editor })).toBe(false)
    expect(hideUnlessEditorOrAdmin({ user: consultant })).toBe(true)

    expect(hideUnlessConsultantOrAdmin({ user: admin })).toBe(false)
    expect(hideUnlessConsultantOrAdmin({ user: consultant })).toBe(false)
    expect(hideUnlessConsultantOrAdmin({ user: editor })).toBe(true)

    expect(DEFAULT_COLLAPSED_ADMIN_GROUPS.has(ADMIN_GROUPS.ADVANCED)).toBe(true)
    expect(DEFAULT_COLLAPSED_ADMIN_GROUPS.has(ADMIN_GROUPS.ENROLLMENT)).toBe(false)
  })

  it('configures dateFormat, Vietnam timezone, theme, hideAPIURL, shared cells, and clean defaultColumns', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    expect(config.admin.dateFormat).toBe('dd/MM/yyyy HH:mm')
    expect(config.admin.timezones?.defaultTimezone).toBe('Asia/Ho_Chi_Minh')
    expect(config.admin.theme).toBe('all')

    const userCollections = config.collections.filter((c) => !c.slug.startsWith('payload-'))
    const consultantUser = { id: 99, roles: ['consultant'], active: true }

    for (const collection of userCollections) {
      // API tab hidden for all roles
      expect(collection.admin?.hideAPIURL, `${collection.slug} must hide API URL`).toBe(true)

      // No slug/key in defaultColumns
      const cols = collection.admin?.defaultColumns ?? []
      expect(cols, `${collection.slug} defaultColumns must not include slug`).not.toContain('slug')
      expect(cols, `${collection.slug} defaultColumns must not include key`).not.toContain('key')

      // Every visible collection has a plain-Vietnamese description for Dashboard cards
      expect(
        ADMIN_ENTITY_DESCRIPTIONS[collection.slug],
        `${collection.slug} missing dashboard card description`,
      ).toBeTruthy()

      // Every collection in "Nâng cao" MUST be hidden from consultant
      if (collection.admin?.group === ADMIN_GROUPS.ADVANCED) {
        const hiddenFn = collection.admin.hidden
        const isHiddenForConsultant =
          typeof hiddenFn === 'function'
            ? hiddenFn({ user: consultantUser as never })
            : Boolean(hiddenFn)
        expect(
          isHiddenForConsultant,
          `Advanced collection "${collection.slug}" must be hidden from consultant`,
        ).toBe(true)
      }
    }

    for (const globalConfig of config.globals) {
      expect(globalConfig.admin?.hideAPIURL, `global ${globalConfig.slug} must hide API URL`).toBe(
        true,
      )
      expect(ADMIN_ENTITY_DESCRIPTIONS[globalConfig.slug]).toBeTruthy()
    }

    // Shared VND cell on money fields
    const courses = userCollections.find((c) => c.slug === 'courses')!
    const classes = userCollections.find((c) => c.slug === 'classes')!
    const payments = userCollections.find((c) => c.slug === 'payments')!
    const slots = userCollections.find((c) => c.slug === 'slots')!

    expect(findFieldByName(courses.fields, 'referencePriceVnd')?.admin?.components?.Cell).toContain(
      'VndCell',
    )
    expect(findFieldByName(classes.fields, 'priceVnd')?.admin?.components?.Cell).toContain(
      'VndCell',
    )
    expect(findFieldByName(payments.fields, 'amountVnd')?.admin?.components?.Cell).toContain(
      'VndCell',
    )

    // Shared BooleanBadgeCell on checkboxes
    expect(findFieldByName(slots.fields, 'enabled')?.admin?.components?.Cell).toContain(
      'BooleanBadgeCell',
    )

    // Shared VnDateCell on timestamps & dates
    expect(findFieldByName(courses.fields, 'updatedAt')?.admin?.components?.Cell).toContain(
      'VnDateCell',
    )
    expect(findFieldByName(payments.fields, 'paidAt')?.admin?.components?.Cell).toContain(
      'VnDateCell',
    )

    // Custom admin nav items belong strictly to valid groups
    for (const customItem of ADMIN_CUSTOM_NAV_ITEMS) {
      expect(ADMIN_GROUP_LIST).toContain(customItem.group)
    }
  })

  it('contains zero technical jargon (BR-xxx, E*-*, GĐ2, Placement Items, OG Image, English mode suffixes) in any user-facing label or description', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    const strings: Array<{ path: string; text: string }> = []
    const userCollections = config.collections.filter((c) => !c.slug.startsWith('payload-'))

    for (const collection of userCollections) {
      const singular = extractText(collection.labels?.singular)
      const plural = extractText(collection.labels?.plural)
      const desc = extractText(collection.admin?.description)
      if (singular) strings.push({ path: `${collection.slug}.singular`, text: singular })
      if (plural) strings.push({ path: `${collection.slug}.plural`, text: plural })
      if (desc) strings.push({ path: `${collection.slug}.description`, text: desc })
      collectUserFacingStrings(collection.fields, collection.slug, strings)
    }

    for (const globalConfig of config.globals) {
      const label = extractText(globalConfig.label)
      const desc = extractText(globalConfig.admin?.description)
      if (label) strings.push({ path: `global:${globalConfig.slug}.label`, text: label })
      if (desc) strings.push({ path: `global:${globalConfig.slug}.description`, text: desc })
      collectUserFacingStrings(globalConfig.fields, `global:${globalConfig.slug}`, strings)
    }

    const violations: string[] = []
    for (const entry of strings) {
      for (const pattern of FORBIDDEN_JARGON_PATTERNS) {
        if (pattern.regex.test(entry.text)) {
          violations.push(`${entry.path} matched ${pattern.name}: "${entry.text}"`)
        }
      }
    }

    expect(violations).toEqual([])
  })
})
