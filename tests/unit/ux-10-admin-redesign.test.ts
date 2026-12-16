import type { Field, SanitizedConfig } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { computeClassStatus } from '@/domain/class'
import {
  buildDashboardSystemStatusSummary,
  buildHeaderCreateMenuItems,
  buildSparklineSvgPaths,
  computeDailySeriesCounts,
  extractSidebarDiskUsage,
  formatTodayTicketCountLabel,
  formatUserRoleLabel,
  formatVndInputPreview,
  resolveClassAdminBadge,
  resolveDisplayedClassPublishStatus,
  resolveEditPublicUrlPath,
} from '@/lib/admin-ui-helpers'
import type { BackupHealthSnapshot } from '@/lib/backup-status'
import type { SystemStatusFileSnapshot } from '@/lib/system-status'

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

describe('UX-10 — Pure Admin UI helpers (roles, header menu, disk bar, system status, sparklines, VND preview, class status)', () => {
  it('formats Vietnamese role labels accurately', () => {
    expect(formatUserRoleLabel(['admin'])).toBe('Quản trị viên')
    expect(formatUserRoleLabel(['consultant'])).toBe('Tư vấn viên')
    expect(formatUserRoleLabel(['editor'])).toBe('Biên tập viên')
    expect(formatUserRoleLabel(['editor', 'admin'])).toBe('Quản trị viên')
    expect(formatUserRoleLabel([])).toBe('Nhân sự')
    expect(formatUserRoleLabel(undefined)).toBe('Nhân sự')
  })

  it('builds role-aware "+ Thêm mới" header dropdown menu items', () => {
    const adminItems = buildHeaderCreateMenuItems({ roles: ['admin'], active: true })
    expect(adminItems.map((i) => i.href)).toEqual([
      '/admin/collections/courses/create',
      '/admin/collections/classes/create',
      '/admin/collections/posts/create',
      '/admin/collections/registrations',
    ])

    const editorItems = buildHeaderCreateMenuItems({ roles: ['editor'], active: true })
    expect(editorItems.map((i) => i.href)).toEqual([
      '/admin/collections/courses/create',
      '/admin/collections/classes/create',
      '/admin/collections/posts/create',
    ])

    const consultantItems = buildHeaderCreateMenuItems({ roles: ['consultant'], active: true })
    expect(consultantItems.map((i) => i.href)).toEqual(['/admin/collections/registrations'])

    expect(buildHeaderCreateMenuItems({ roles: ['admin'], active: false })).toEqual([])
  })

  it('extracts sidebar disk usage safely for both healthy and missing system status snapshots', () => {
    const okSnapshot: SystemStatusFileSnapshot = {
      state: 'ok',
      ageMinutes: 2,
      isStale: false,
      message: 'OK',
      record: {
        schemaVersion: 1,
        checkedAt: '2026-12-16T02:00:00.000Z',
        overallStatus: 'ok',
        checks: {
          apiHealth: {
            status: 'ok',
            httpStatus: 200,
            db: 'ok',
            sha: 'abc',
            latencyMs: 12,
            message: 'OK',
          },
          containers: {
            status: 'ok',
            app: { status: 'running', restarts: 0, health: 'healthy' },
            db: { status: 'running', restarts: 0, health: 'healthy' },
            caddy: { status: 'running', restarts: 0, health: 'healthy' },
            message: 'OK',
          },
          disk: {
            status: 'ok',
            usedPercent: 32,
            usedGb: 19,
            totalGb: 60,
            availGb: 41,
            message: 'OK',
          },
          memory: {
            status: 'ok',
            ramUsedPercent: 45,
            ramUsedMb: 900,
            ramTotalMb: 2000,
            swapUsedPercent: 0,
            swapUsedMb: 0,
            swapTotalMb: 1024,
            message: 'OK',
          },
          backup: {
            status: 'ok',
            lastStatus: 'success',
            ageHours: 3,
            lastSuccessAt: '2026-12-15T19:00:00.000Z', // 02:00 VN
            message: 'OK',
          },
          originCert: {
            status: 'ok',
            daysRemaining: 120,
            expiresAt: '2027-04-15T00:00:00.000Z',
            message: 'OK',
          },
        },
      },
    }

    expect(extractSidebarDiskUsage(okSnapshot)).toEqual({
      label: 'Ổ đĩa: 41 GB còn trống',
      usedPercent: 32,
      tone: 'ok',
      hasData: true,
    })

    const missingSnapshot: SystemStatusFileSnapshot = {
      state: 'missing',
      record: null,
      ageMinutes: null,
      isStale: true,
      message: 'Chưa có dữ liệu',
    }
    expect(extractSidebarDiskUsage(missingSnapshot)).toEqual({
      label: 'Ổ đĩa: Chưa có dữ liệu',
      usedPercent: null,
      tone: 'neutral',
      hasData: false,
    })

    const okBackup: BackupHealthSnapshot = {
      state: 'ok',
      filePath: '',
      ageHours: 3,
      isStale: false,
      message: 'OK',
      status: {
        schemaVersion: 1,
        status: 'success',
        lastRunAt: '2026-12-15T19:00:00.000Z',
        lastSuccessAt: '2026-12-15T19:00:00.000Z',
        backupName: 'bay-20261216.tar.gz',
        sizeBytes: 1024,
        sha256: null,
        durationSeconds: 10,
        remoteRetained: 14,
        localRetained: 2,
        error: null,
      },
    }

    expect(
      buildDashboardSystemStatusSummary({ systemSnapshot: okSnapshot, backupSnapshot: okBackup }),
    ).toEqual({
      statusLabel: 'Ổn định',
      tone: 'ok',
      backupTimeLabel: '02:00',
    })

    const warnBackup: BackupHealthSnapshot = {
      ...okBackup,
      state: 'stale',
      isStale: true,
    }
    expect(
      buildDashboardSystemStatusSummary({ systemSnapshot: okSnapshot, backupSnapshot: warnBackup }),
    ).toEqual({
      statusLabel: 'Có cảnh báo',
      tone: 'warn',
      backupTimeLabel: '02:00',
    })
  })

  it('computes 7-day Vietnam daily bucket counts and pure SVG sparkline paths', () => {
    // Window starts 2026-12-10 VN (7 days: Dec 10..Dec 16)
    const counts = computeDailySeriesCounts(
      [
        '2026-12-09T18:00:00.000Z', // 2026-12-10 01:00 VN -> day 0
        '2026-12-10T05:00:00.000Z', // 2026-12-10 12:00 VN -> day 0
        '2026-12-13T10:00:00.000Z', // 2026-12-13 17:00 VN -> day 3
        '2026-12-15T17:30:00.000Z', // 2026-12-16 00:30 VN -> day 6
        '2026-12-01T00:00:00.000Z', // out of window -> ignored
      ],
      '2026-12-10',
      7,
    )
    expect(counts).toEqual([2, 0, 0, 1, 0, 0, 1])

    const svg = buildSparklineSvgPaths(counts, 72, 24)
    expect(svg.linePath.startsWith('M ')).toBe(true)
    expect(svg.areaPath.endsWith('Z')).toBe(true)

    // Flat zero series still generates valid flat SVG line without NaN
    const zeroSvg = buildSparklineSvgPaths([0, 0, 0, 0, 0, 0, 0], 72, 24)
    expect(zeroSvg.linePath).not.toContain('NaN')
    expect(zeroSvg.areaPath).not.toContain('NaN')
  })

  it('formats live VND preview under money inputs as "= X ₫" and returns null for blank/invalid', () => {
    expect(formatVndInputPreview(24_000_000)).toBe('= 24.000.000 ₫')
    expect(formatVndInputPreview('14500000')).toBe('= 14.500.000 ₫')
    expect(formatVndInputPreview(0)).toBe('= 0 ₫')
    expect(formatVndInputPreview('')).toBeNull()
    expect(formatVndInputPreview(null)).toBeNull()
    expect(formatVndInputPreview(undefined)).toBeNull()
    expect(formatVndInputPreview(-100)).toBeNull()
    expect(formatVndInputPreview('abc')).toBeNull()
  })

  it('resolves NULL Class publishStatus using resolvePublishStatus so published classes show "published" (Đang xuất bản)', () => {
    expect(resolveDisplayedClassPublishStatus({ publishStatus: null, _status: 'published' })).toBe(
      'published',
    )
    expect(
      resolveDisplayedClassPublishStatus({ publishStatus: undefined, _status: 'published' }),
    ).toBe('published')
    expect(resolveDisplayedClassPublishStatus({ publishStatus: '', _status: 'published' })).toBe(
      'published',
    )
    expect(resolveDisplayedClassPublishStatus({ publishStatus: null, _status: 'draft' })).toBe(
      'draft',
    )
    expect(
      resolveDisplayedClassPublishStatus({ publishStatus: 'hidden', _status: 'published' }),
    ).toBe('hidden')
    expect(
      resolveDisplayedClassPublishStatus({ publishStatus: 'cancelled', _status: 'published' }),
    ).toBe('cancelled')
  })

  it('maps computeClassStatus outputs to accurate Vietnamese business badges', () => {
    const now = '2026-12-16T03:00:00.000Z'

    const postponed = computeClassStatus(
      {
        _status: 'published',
        publishStatus: null,
        startDate: '2027-01-13T00:00:00.000Z',
        capacity: 8,
        postponed: true,
      },
      { now, seatsTaken: 0 },
    )
    expect(resolveClassAdminBadge(postponed)).toEqual({ label: 'Tạm hoãn', tone: 'orange' })

    const cancelled = computeClassStatus(
      {
        _status: 'published',
        publishStatus: 'cancelled',
        startDate: '2027-01-13T00:00:00.000Z',
        capacity: 8,
      },
      { now, seatsTaken: 0 },
    )
    expect(resolveClassAdminBadge(cancelled)).toEqual({ label: 'Đã hủy', tone: 'danger' })

    const almostFull = computeClassStatus(
      {
        _status: 'published',
        publishStatus: 'published',
        startDate: '2027-01-13T00:00:00.000Z',
        capacity: 8,
      },
      { now, seatsTaken: 6, almostFullSeats: 2 },
    )
    expect(resolveClassAdminBadge(almostFull)).toEqual({ label: 'Sắp đầy', tone: 'warning' })

    const open = computeClassStatus(
      {
        _status: 'published',
        publishStatus: null,
        startDate: '2027-01-13T00:00:00.000Z',
        capacity: 8,
      },
      { now, seatsTaken: 1 },
    )
    expect(resolveClassAdminBadge(open)).toEqual({ label: 'Đang mở đăng ký', tone: 'success' })
  })

  it('resolves public URL path for edit headers and formats Vietnamese ticket counts without "items"', () => {
    expect(resolveEditPublicUrlPath('courses', 'du-luon-paramotor')).toBe(
      '/courses/du-luon-paramotor/',
    )
    expect(resolveEditPublicUrlPath('projects', 'quay-su-kien')).toBe('/projects/quay-su-kien/')
    expect(resolveEditPublicUrlPath('posts', 'huong-dan-bay')).toBe('/blog/huong-dan-bay/')
    expect(resolveEditPublicUrlPath('services', 'giay-phep-bay')).toBe('/service/giay-phep-bay/')
    expect(resolveEditPublicUrlPath('pages', 'gioi-thieu')).toBe('/p/gioi-thieu/')
    expect(resolveEditPublicUrlPath('classes', 'anything')).toBeNull()
    expect(resolveEditPublicUrlPath('courses', '')).toBeNull()

    expect(formatTodayTicketCountLabel(0)).toBe('0 phiếu')
    expect(formatTodayTicketCountLabel(2)).toBe('2 phiếu')
    expect(formatTodayTicketCountLabel(5)).not.toContain('item')
  })
})

describe('UX-10 — Payload config wiring (header actions, thumbnail cells, status pills, VND input preview, publishStatus field, Vietnamese i18n)', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    const { default: configPromise } = await import('@/payload.config')
    config = await configPromise
  }, 20_000)

  it('wires AdminHeaderCreateAction, ThumbnailTitleCell, VndInputPreview, StatusPillCell, ClassPublishStatusField, and AdminViewHeaderMeta', () => {
    const actions = config.admin.components?.actions ?? []
    expect(
      actions.some((a) => {
        const p =
          typeof a === 'string'
            ? a
            : typeof a === 'object' && a !== null && 'path' in a
              ? a.path
              : ''
        return p.includes('AdminHeaderCreateAction')
      }),
    ).toBe(true)

    const bySlug = (slug: string) => config.collections.find((c) => c.slug === slug)!

    // Courses, Projects, Posts title columns use ThumbnailTitleCell
    for (const slug of ['courses', 'projects', 'posts'] as const) {
      const titleField = findFieldByName(bySlug(slug).fields, 'title')
      expect(
        titleField?.admin?.components?.Cell,
        `${slug}.title must use ThumbnailTitleCell`,
      ).toContain('ThumbnailTitleCell')
    }

    // VND number fields include VndInputPreview in afterInput
    const vndChecks: Array<[string, string]> = [
      ['courses', 'referencePriceVnd'],
      ['classes', 'priceVnd'],
      ['payments', 'amountVnd'],
    ]
    for (const [slug, fieldName] of vndChecks) {
      const field = findFieldByName(bySlug(slug).fields, fieldName)
      expect(field?.type, `${slug}.${fieldName} must be number field`).toBe('number')
      const afterInput = field?.type === 'number' ? (field.admin?.components?.afterInput ?? []) : []
      expect(
        afterInput.some((c) => {
          const p =
            typeof c === 'string'
              ? c
              : typeof c === 'object' && c !== null && 'path' in c
                ? c.path
                : ''
          return p.includes('VndInputPreview')
        }),
        `${slug}.${fieldName} must attach VndInputPreview in afterInput`,
      ).toBe(true)
    }

    // Classes.publishStatus uses custom ClassPublishStatusField
    const publishStatusField = findFieldByName(bySlug('classes').fields, 'publishStatus')
    expect(publishStatusField?.admin?.components?.Field).toContain('ClassPublishStatusField')

    // Draft-enabled collections style _status with StatusPillCell without duplicating draft/published enum options
    for (const slug of ['courses', 'classes', 'projects', 'posts', 'services', 'pages'] as const) {
      const statusField = findFieldByName(bySlug(slug).fields, '_status')
      expect(
        statusField?.admin?.components?.Cell,
        `${slug}._status must use StatusPillCell`,
      ).toContain('StatusPillCell')
      expect(statusField?.type).toBe('select')
      if (statusField?.type === 'select') {
        const optionValues = statusField.options.map((opt) =>
          typeof opt === 'string' ? opt : opt.value,
        )
        expect(
          optionValues,
          `${slug}._status must preserve exact [draft, published] options`,
        ).toEqual(['draft', 'published'])
      }
    }

    // Collections with descriptions wire AdminViewHeaderMeta so edit views do not repeat descriptions
    expect(bySlug('courses').admin?.components?.Description).toContain('AdminViewHeaderMeta')
    expect(bySlug('classes').admin?.components?.Description).toContain('AdminViewHeaderMeta')
  })

  it('keeps Vietnamese i18n strictly free of English Logout / Select a value / items fallbacks', () => {
    const viLang = config.i18n.supportedLanguages.vi
    const viTranslations = (viLang?.translations ?? {}) as Record<string, Record<string, string>>
    expect(viTranslations.authentication?.logOut).toBe('Đăng xuất')
    expect(viTranslations.authentication?.logout).toBe('Đăng xuất')
    expect(viTranslations.general?.items).toBe('mục')
    expect(viTranslations.general?.selectValue).toBe('Chọn một giá trị')
  })
})
