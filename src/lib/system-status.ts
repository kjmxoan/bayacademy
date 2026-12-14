import fs from 'node:fs'
import path from 'node:path'

import type { Payload } from 'payload'
import { z } from 'zod'

import { isAdminUser } from '@/access'
import { DomainError } from '@/domain/errors'
import { SlidingWindowRateLimiter } from '@/domain/registration'
import { type BackupHealthSnapshot, readBackupStatus } from '@/lib/backup-status'
import { resolveBuildTime, resolveGitSha } from '@/lib/health'
import { checkPostgresHealth } from '@/lib/health-db'
import {
  getLastTelegramDelivery,
  isTelegramConfigured,
  type LastTelegramDelivery,
} from '@/lib/notify/telegram'
import { resolveSiteEnv } from '@/lib/robots'
import { formatVnDateTime, toUtcIso } from '@/lib/time'

export const DEFAULT_SYSTEM_STATUS_PATH = '/srv/bay/state/system-status.json'
export const HEALTHWATCH_STALE_MINUTES = 30
export const TELEGRAM_TEST_RATE_LIMIT_MAX = 1
export const TELEGRAM_TEST_RATE_LIMIT_WINDOW_MS = 60_000

const telegramTestRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: TELEGRAM_TEST_RATE_LIMIT_MAX,
  windowMs: TELEGRAM_TEST_RATE_LIMIT_WINDOW_MS,
})

export function consumeTelegramTestRateLimit(nowMs: number = Date.now()): {
  allowed: boolean
  retryAfterSeconds: number
} {
  const result = telegramTestRateLimiter.consume('admin:telegram-test', nowMs)
  return {
    allowed: result.allowed,
    retryAfterSeconds: Math.max(1, Math.ceil(result.retryAfterMs / 1000)),
  }
}

export function resetTelegramTestRateLimiter(): void {
  telegramTestRateLimiter.reset()
}

export type SystemStatusErrorCode = 'UNAUTHORIZED' | 'FORBIDDEN' | 'RATE_LIMITED'

export class SystemStatusError extends DomainError<SystemStatusErrorCode> {
  readonly statusCode: number

  constructor(code: SystemStatusErrorCode, message: string, statusCode: number) {
    super(code, message)
    this.name = 'SystemStatusError'
    this.statusCode = statusCode
  }
}

export interface SystemStatusActorUser {
  id?: number | string
  roles?: unknown
  active?: unknown
}

export function assertAdminSystemStatusAccess(
  user: SystemStatusActorUser | null | undefined,
): asserts user is SystemStatusActorUser & { id: number | string } {
  if (!user || user.id === undefined || user.id === null) {
    throw new SystemStatusError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập tài khoản Quản trị viên để tiếp tục.',
      401,
    )
  }
  if (user.active === false || !isAdminUser(user)) {
    throw new SystemStatusError(
      'FORBIDDEN',
      'Chỉ Quản trị viên (Admin) mới có quyền truy cập trang Tích hợp & Tình trạng hệ thống.',
      403,
    )
  }
}

// ---------------------------------------------------------------------------
// Zod schema & reader for /srv/bay/state/system-status.json (healthwatch.sh)
// ---------------------------------------------------------------------------

const checkStatusSchema = z.enum(['ok', 'warn', 'error'])

const isoTimestampSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: 'Invalid ISO timestamp',
})

const containerEntrySchema = z.object({
  status: z.string(),
  restarts: z.number().int().nonnegative(),
  restartDelta: z.number().int().nonnegative().optional(),
  health: z.string(),
})

export const systemStatusSchema = z.object({
  schemaVersion: z.literal(1),
  checkedAt: isoTimestampSchema,
  overallStatus: checkStatusSchema,
  checks: z.object({
    apiHealth: z.object({
      status: checkStatusSchema,
      httpStatus: z.number().int().nullable(),
      db: z.string(),
      sha: z.string().nullable(),
      latencyMs: z.number().nonnegative().nullable(),
      message: z.string(),
    }),
    containers: z.object({
      status: checkStatusSchema,
      app: containerEntrySchema,
      db: containerEntrySchema,
      caddy: containerEntrySchema,
      message: z.string(),
    }),
    disk: z.object({
      status: checkStatusSchema,
      mount: z.string().optional(),
      usedPercent: z.number().min(0).max(100).nullable(),
      usedGb: z.number().nonnegative().nullable(),
      totalGb: z.number().nonnegative().nullable(),
      availGb: z.number().nonnegative().nullable(),
      message: z.string(),
    }),
    memory: z.object({
      status: checkStatusSchema,
      ramUsedPercent: z.number().min(0).max(100).nullable(),
      ramUsedMb: z.number().nonnegative().nullable(),
      ramTotalMb: z.number().nonnegative().nullable(),
      swapUsedPercent: z.number().min(0).max(100).nullable(),
      swapUsedMb: z.number().nonnegative().nullable(),
      swapTotalMb: z.number().nonnegative().nullable(),
      message: z.string(),
    }),
    backup: z.object({
      status: checkStatusSchema,
      lastStatus: z.string(),
      ageHours: z.number().nonnegative().nullable(),
      lastSuccessAt: isoTimestampSchema.nullable(),
      message: z.string(),
    }),
    originCert: z.object({
      status: checkStatusSchema,
      daysRemaining: z.number().int().nullable(),
      expiresAt: isoTimestampSchema.nullable(),
      message: z.string(),
    }),
  }),
})

export type SystemStatusRecord = z.infer<typeof systemStatusSchema>

export type SystemStatusFileState = 'ok' | 'stale' | 'missing' | 'invalid'

export interface SystemStatusFileSnapshot {
  state: SystemStatusFileState
  record: SystemStatusRecord | null
  ageMinutes: number | null
  isStale: boolean
  message: string
}

export interface ReadSystemStatusOptions {
  filePath?: string
  now?: Date
  staleMinutes?: number
  env?: Record<string, string | undefined>
}

export function resolveSystemStatusPath(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.SYSTEM_STATUS_FILE?.trim()
  return configured || DEFAULT_SYSTEM_STATUS_PATH
}

/**
 * Strictly parses a raw JSON string written by `deploy/healthwatch.sh`.
 * Returns `null` on syntax errors or schema mismatches.
 */
export function parseSystemStatus(rawJson: string): SystemStatusRecord | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return null
  }

  const validated = systemStatusSchema.safeParse(parsed)
  if (!validated.success) {
    return null
  }

  return validated.data
}

function computeAgeMinutes(isoTimestamp: string, now: Date): number | null {
  const ts = Date.parse(isoTimestamp)
  if (Number.isNaN(ts)) {
    return null
  }
  const diffMs = Math.max(0, now.getTime() - ts)
  return Math.round(diffMs / 60_000)
}

/**
 * Reads `/srv/bay/state/system-status.json` (or `SYSTEM_STATUS_FILE`) and evaluates freshness.
 * Never throws and never returns raw filesystem paths in the snapshot.
 */
export function readSystemStatus(options?: ReadSystemStatusOptions): SystemStatusFileSnapshot {
  const filePath = options?.filePath ?? resolveSystemStatusPath(options?.env)
  const now = options?.now ?? new Date()
  const staleMinutes = options?.staleMinutes ?? HEALTHWATCH_STALE_MINUTES

  let raw: string
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : ''
    if (code === 'ENOENT') {
      return {
        state: 'missing',
        record: null,
        ageMinutes: null,
        isStale: true,
        message: 'Chưa có dữ liệu giám sát máy chủ.',
      }
    }
    return {
      state: 'invalid',
      record: null,
      ageMinutes: null,
      isStale: true,
      message: 'Không đọc được dữ liệu giám sát máy chủ.',
    }
  }

  const record = parseSystemStatus(raw)
  if (!record) {
    return {
      state: 'invalid',
      record: null,
      ageMinutes: null,
      isStale: true,
      message: 'Dữ liệu giám sát máy chủ không đúng định dạng.',
    }
  }

  const ageMinutes = computeAgeMinutes(record.checkedAt, now)
  const isStale = ageMinutes === null || ageMinutes > staleMinutes

  if (isStale) {
    return {
      state: 'stale',
      record,
      ageMinutes,
      isStale: true,
      message:
        ageMinutes === null
          ? 'Không xác định được thời điểm kiểm tra gần nhất.'
          : `Giám sát máy chủ đã không cập nhật trong ${ageMinutes} phút (quá ngưỡng ${staleMinutes} phút).`,
    }
  }

  return {
    state: 'ok',
    record,
    ageMinutes,
    isStale: false,
    message:
      record.overallStatus === 'ok'
        ? 'Máy chủ hoạt động ổn định.'
        : record.overallStatus === 'warn'
          ? 'Có chỉ số máy chủ cần chú ý.'
          : 'Phát hiện sự cố trên máy chủ.',
  }
}

// ---------------------------------------------------------------------------
// Dashboard DTO & Pure Aggregator (strictly secret-free & path-free)
// ---------------------------------------------------------------------------

export type StatusChipLevel = 'ok' | 'warn' | 'error' | 'unconfigured' | 'not_connected'

export interface OverviewCardItem {
  id: 'website' | 'database' | 'backup' | 'server'
  title: string
  status: StatusChipLevel
  statusLabel: string
  primaryMetric: string
  details: string[]
}

export interface IntegrationCardItem {
  id: string
  title: string
  description: string
  icon: 'telegram' | 'vietqr' | 'contact' | 'backup_r2' | 'healthwatch' | 'gsc' | 'ga4' | 'zalo_oa'
  status: StatusChipLevel
  statusLabel: string
  metaLines: string[]
  actionKind: 'telegram_test' | 'link' | 'refresh' | 'external_guide'
  actionLabel: string
  actionHref?: string
  actionDisabled?: boolean
}

export interface IntegrationGroupItem {
  id:
    | 'internal_notifications'
    | 'payment_and_contact'
    | 'server_and_backup'
    | 'recommended_connections'
  title: string
  description: string
  items: IntegrationCardItem[]
}

export interface StatusBannerData {
  level: 'error' | 'warn'
  title: string
  items: string[]
}

export interface LaunchReadinessSampleCounts {
  testUsers: number
  sampleCourses: number
  sampleInstructors: number
  sampleRegistrations: number
}

export interface LaunchReadinessInput {
  sampleCounts: LaunchReadinessSampleCounts
  activeAdminCount: number
  privacyPolicyPublished: boolean
  privacyPolicyHasDraftBanner: boolean
  termsPublished: boolean
  hasDefaultOgImage: boolean
  hasFavicon: boolean
}

export interface LaunchReadinessCheckItem {
  id:
    | 'site_env'
    | 'sample_data'
    | 'admin_accounts'
    | 'site_settings_ready'
    | 'legal_pages'
    | 'og_and_favicon'
  title: string
  status: StatusChipLevel
  statusLabel: string
  summary: string
  guidance: string
  actionHref?: string
  actionLabel?: string
}

export interface LaunchReadinessSummary {
  passedCount: number
  totalCount: number
  isReady: boolean
  items: LaunchReadinessCheckItem[]
}

export interface SystemStatusDashboardSnapshot {
  generatedAt: string
  generatedAtVn: string
  banner: StatusBannerData | null
  overviewCards: OverviewCardItem[]
  launchReadiness: LaunchReadinessSummary
  integrationGroups: IntegrationGroupItem[]
}

export interface SiteSettingsStatusSubset {
  seo?: {
    logo?: unknown
    logoOnDark?: unknown
    favicon?: unknown
    defaultOgImage?: unknown
  } | null
  contact?: {
    hotline?: string | null
    email?: string | null
    zaloUrl?: string | null
  } | null
  bank?: {
    bankBin?: string | null
    accountNumber?: string | null
    accountName?: string | null
  } | null
}

export interface AggregateSystemStatusInput {
  now: Date
  appUptimeSeconds: number
  dbHealth: { ok: boolean; latencyMs: number | null }
  backupSnapshot: BackupHealthSnapshot
  systemSnapshot: SystemStatusFileSnapshot
  env: Record<string, string | undefined>
  siteSettings: SiteSettingsStatusSubset | null
  lastTelegramDelivery: LastTelegramDelivery | null
  launchReadinessInput?: LaunchReadinessInput
}

export const STATUS_CHIP_LABELS: Record<StatusChipLevel, string> = {
  ok: 'Hoạt động',
  warn: 'Cần chú ý',
  error: 'Lỗi',
  unconfigured: 'Chưa cấu hình',
  not_connected: 'Chưa kết nối',
}

export function formatBytesVi(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`
  }
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
  }
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2).replace('.', ',')} GB`
}

export function formatUptimeVi(uptimeSeconds: number): string {
  const safe = Math.max(0, Math.floor(uptimeSeconds))
  const days = Math.floor(safe / 86400)
  const hours = Math.floor((safe % 86400) / 3600)
  const minutes = Math.floor((safe % 3600) / 60)

  if (days > 0) {
    return `${days} ngày ${hours} giờ`
  }
  if (hours > 0) {
    return `${hours} giờ ${minutes} phút`
  }
  if (minutes > 0) {
    return `${minutes} phút`
  }
  return `${safe} giây`
}

function formatShortSha(sha: string): string {
  if (!sha || sha === 'unknown') {
    return 'chưa gắn SHA'
  }
  return sha.slice(0, 7)
}

function formatSafeVnTime(iso: string | null | undefined): string {
  if (!iso || iso === 'unknown') {
    return 'Chưa có dữ liệu'
  }
  const ts = Date.parse(iso)
  if (Number.isNaN(ts)) {
    return 'Chưa có dữ liệu'
  }
  return formatVnDateTime(new Date(ts))
}

function mapCheckStatusToChip(status: 'ok' | 'warn' | 'error'): StatusChipLevel {
  return status
}

const PRIVACY_PAGE_SLUG = 'chinh-sach-bao-mat'
const TERMS_PAGE_SLUGS = ['dieu-khoan', 'dieu-khoan-su-dung', 'dieu-khoan-dich-vu'] as const

function hasSeedMarker(value: string | null | undefined): boolean {
  if (!value) return false
  const lower = value.toLowerCase()
  return lower.includes('[mẫu]') || lower.includes('[dữ liệu mẫu]')
}

function isTestEmail(value: string | null | undefined): boolean {
  if (!value) return false
  return value.trim().toLowerCase().endsWith('.test')
}

export function detectProjectFavicon(cwd: string = process.cwd()): boolean {
  const candidates = [
    path.join(cwd, 'src', 'app', 'icon.svg'),
    path.join(cwd, 'src', 'app', 'icon.png'),
    path.join(cwd, 'src', 'app', 'favicon.ico'),
    path.join(cwd, 'public', 'favicon.ico'),
    path.join(cwd, '.next', 'server', 'app', 'icon.svg'),
    path.join(cwd, '.next', 'server', 'app', 'icon.svg.body'),
  ]
  return candidates.some((candidate) => {
    try {
      return fs.existsSync(candidate)
    } catch {
      return false
    }
  })
}

export function evaluateLaunchReadiness(params: {
  env: Record<string, string | undefined>
  siteSettings: SiteSettingsStatusSubset | null
  input: LaunchReadinessInput
}): LaunchReadinessSummary {
  const { env, siteSettings, input } = params

  // 1. SITE_ENV
  const siteEnv = resolveSiteEnv(env)
  const siteEnvStatus: StatusChipLevel = siteEnv === 'production' ? 'ok' : 'warn'
  const siteEnvItem: LaunchReadinessCheckItem = {
    id: 'site_env',
    title: 'Môi trường công khai (SITE_ENV)',
    status: siteEnvStatus,
    statusLabel: STATUS_CHIP_LABELS[siteEnvStatus],
    summary:
      siteEnv === 'production'
        ? 'SITE_ENV=production — Google được phép lập chỉ mục và đọc sitemap.xml.'
        : `SITE_ENV hiện tại là "${siteEnv || 'chưa đặt'}" — công cụ tìm kiếm đang bị chặn (Disallow: /).`,
    guidance:
      siteEnv === 'production'
        ? 'Giữ nguyên cấu hình này trên máy chủ chính thức.'
        : 'Khi ra mắt, đổi SITE_ENV=production trong .env máy chủ rồi chạy smoke.sh --expect-indexing.',
  }

  // 2. Sample/seed/test data (counts ONLY, NEVER PII!)
  const { testUsers, sampleCourses, sampleInstructors, sampleRegistrations } = input.sampleCounts
  const totalSampleItems = testUsers + sampleCourses + sampleInstructors + sampleRegistrations
  const sampleParts: string[] = []
  if (testUsers > 0) sampleParts.push(`${testUsers} tài khoản .test`)
  if (sampleCourses > 0) sampleParts.push(`${sampleCourses} khóa học mẫu`)
  if (sampleInstructors > 0) sampleParts.push(`${sampleInstructors} giảng viên mẫu`)
  if (sampleRegistrations > 0) sampleParts.push(`${sampleRegistrations} phiếu đăng ký thử`)

  const sampleStatus: StatusChipLevel = totalSampleItems === 0 ? 'ok' : 'warn'
  const sampleDataItem: LaunchReadinessCheckItem = {
    id: 'sample_data',
    title: 'Dữ liệu mẫu & thử nghiệm',
    status: sampleStatus,
    statusLabel: STATUS_CHIP_LABELS[sampleStatus],
    summary:
      totalSampleItems === 0
        ? 'Không phát hiện tài khoản .test, khóa học/giảng viên mẫu hay phiếu đăng ký thử.'
        : `Còn ${totalSampleItems} mục mẫu/thử: ${sampleParts.join(' · ')}.`,
    guidance:
      totalSampleItems === 0
        ? 'Nội dung đã sạch, sẵn sàng đón khách thật.'
        : 'Thay thế hoặc xóa toàn bộ dữ liệu mẫu/thử nghiệm trước ngày ra mắt.',
    ...(totalSampleItems > 0
      ? { actionHref: '/admin/collections/courses', actionLabel: 'Rà soát nội dung' }
      : {}),
  }

  // 3. Active Admin accounts (warn if only 1; error if 0)
  let adminStatus: StatusChipLevel = 'ok'
  let adminSummary = `Có ${input.activeAdminCount} tài khoản Quản trị viên đang hoạt động.`
  let adminGuidance = 'Đã có tài khoản quản trị dự phòng; luôn dùng tài khoản cá nhân riêng.'
  if (input.activeAdminCount === 1) {
    adminStatus = 'warn'
    adminSummary = 'Chỉ có 1 tài khoản Quản trị viên đang hoạt động.'
    adminGuidance =
      'Nên tạo ít nhất 2 tài khoản Quản trị viên cá nhân để dự phòng khi một người mất quyền truy cập.'
  } else if (input.activeAdminCount === 0) {
    adminStatus = 'error'
    adminSummary = 'Không có tài khoản Quản trị viên nào đang hoạt động.'
    adminGuidance =
      'Tạo ngay ít nhất 2 tài khoản Quản trị viên đang hoạt động trong mục Người dùng.'
  }

  const adminAccountsItem: LaunchReadinessCheckItem = {
    id: 'admin_accounts',
    title: 'Tài khoản Quản trị viên hoạt động',
    status: adminStatus,
    statusLabel: STATUS_CHIP_LABELS[adminStatus],
    summary: adminSummary,
    guidance: adminGuidance,
    ...(adminStatus !== 'ok'
      ? { actionHref: '/admin/collections/users', actionLabel: 'Quản lý người dùng' }
      : {}),
  }

  // 4. Site Settings: contact + bank transfer (NEVER expose accountNumber!)
  const missingSiteFields: string[] = []
  if (!siteSettings?.contact?.hotline?.trim()) missingSiteFields.push('Hotline')
  if (!siteSettings?.contact?.zaloUrl?.trim()) missingSiteFields.push('Zalo')
  if (!siteSettings?.contact?.email?.trim()) missingSiteFields.push('Email')
  if (!siteSettings?.bank?.bankBin?.trim()) missingSiteFields.push('Mã ngân hàng (BIN)')
  if (!siteSettings?.bank?.accountNumber?.trim()) missingSiteFields.push('Số tài khoản')
  if (!siteSettings?.bank?.accountName?.trim()) missingSiteFields.push('Tên chủ tài khoản')

  const siteSettingsStatus: StatusChipLevel = missingSiteFields.length === 0 ? 'ok' : 'warn'
  const siteSettingsItem: LaunchReadinessCheckItem = {
    id: 'site_settings_ready',
    title: 'Liên hệ & Tài khoản chuyển khoản',
    status: siteSettingsStatus,
    statusLabel: STATUS_CHIP_LABELS[siteSettingsStatus],
    summary:
      missingSiteFields.length === 0
        ? 'Đã điền đủ thông tin liên hệ (Hotline, Zalo, Email) và tài khoản VietQR.'
        : `Còn thiếu ${missingSiteFields.length}/6 trường: ${missingSiteFields.join(', ')}.`,
    guidance:
      missingSiteFields.length === 0
        ? 'Đã sẵn sàng hiển thị thông tin liên hệ công khai và sinh mã VietQR.'
        : 'Bổ sung đầy đủ thông tin liên hệ và tài khoản chuyển khoản trong Cài đặt hệ thống.',
    ...(missingSiteFields.length > 0
      ? { actionHref: '/admin/globals/site-settings', actionLabel: 'Mở Cài đặt hệ thống' }
      : {}),
  }

  // 5. Legal pages: Privacy Policy & Terms published
  const missingLegal: string[] = []
  if (!input.privacyPolicyPublished) missingLegal.push('Chính sách bảo mật')
  if (!input.termsPublished) missingLegal.push('Điều khoản sử dụng')

  let legalStatus: StatusChipLevel = 'ok'
  let legalSummary = 'Cả hai trang Chính sách bảo mật và Điều khoản sử dụng đã xuất bản.'
  let legalGuidance = 'Đảm bảo nội dung đã được luật sư rà soát và gắn liên kết ở chân trang.'
  if (missingLegal.length > 0) {
    legalStatus = 'warn'
    legalSummary = `Chưa xuất bản: ${missingLegal.join(', ')}.`
    legalGuidance =
      'Soạn, nhờ luật sư duyệt và xuất bản đủ Chính sách bảo mật (/p/chinh-sach-bao-mat/) và Điều khoản (/p/dieu-khoan/).'
  } else if (input.privacyPolicyHasDraftBanner) {
    legalStatus = 'warn'
    legalSummary = 'Đã xuất bản 2 trang nhưng Chính sách bảo mật vẫn còn nhãn [Bản mẫu].'
    legalGuidance =
      'Nhờ luật sư rà soát, bỏ dòng ghi chú [Bản mẫu] và xuất bản lại trong mục Trang tĩnh.'
  }

  const legalPagesItem: LaunchReadinessCheckItem = {
    id: 'legal_pages',
    title: 'Trang Chính sách bảo mật & Điều khoản',
    status: legalStatus,
    statusLabel: STATUS_CHIP_LABELS[legalStatus],
    summary: legalSummary,
    guidance: legalGuidance,
    ...(legalStatus !== 'ok'
      ? { actionHref: '/admin/collections/pages', actionLabel: 'Mở Trang tĩnh' }
      : {}),
  }

  // 6. OG Image & Favicon
  const missingBrandAssets: string[] = []
  if (!input.hasDefaultOgImage) missingBrandAssets.push('Ảnh chia sẻ mặc định (OG Image)')
  if (!input.hasFavicon) missingBrandAssets.push('Biểu tượng trình duyệt (Favicon)')

  const brandStatus: StatusChipLevel = missingBrandAssets.length === 0 ? 'ok' : 'warn'
  const ogAndFaviconItem: LaunchReadinessCheckItem = {
    id: 'og_and_favicon',
    title: 'Ảnh chia sẻ (OG Image) & Favicon',
    status: brandStatus,
    statusLabel: STATUS_CHIP_LABELS[brandStatus],
    summary:
      missingBrandAssets.length === 0
        ? 'Đã cấu hình đủ Ảnh chia sẻ mặc định (OG Image) và Favicon.'
        : `Còn thiếu: ${missingBrandAssets.join(', ')}.`,
    guidance:
      missingBrandAssets.length === 0
        ? 'Thử dán link trang chủ vào Zalo/Facebook trước ra mắt để kiểm tra ảnh xem trước.'
        : 'Tải lên Ảnh chia sẻ mặc định (1200×630 px) trong Cài đặt hệ thống → Cấu hình SEO & Thương hiệu.',
    ...(brandStatus !== 'ok'
      ? { actionHref: '/admin/globals/site-settings', actionLabel: 'Cấu hình SEO' }
      : {}),
  }

  const items: LaunchReadinessCheckItem[] = [
    siteEnvItem,
    sampleDataItem,
    adminAccountsItem,
    siteSettingsItem,
    legalPagesItem,
    ogAndFaviconItem,
  ]
  const passedCount = items.filter((item) => item.status === 'ok').length

  return {
    passedCount,
    totalCount: items.length,
    isReady: passedCount === items.length,
    items,
  }
}

export function aggregateSystemStatus(
  input: AggregateSystemStatusInput,
): SystemStatusDashboardSnapshot {
  const {
    now,
    appUptimeSeconds,
    dbHealth,
    backupSnapshot,
    systemSnapshot,
    env,
    siteSettings,
    lastTelegramDelivery,
    launchReadinessInput,
  } = input

  const errorActions: string[] = []
  const warnActions: string[] = []

  // --- Card 1: Website ---
  const gitSha = resolveGitSha(env)
  const buildTime = resolveBuildTime(env)
  const websiteStatus: StatusChipLevel = dbHealth.ok ? 'ok' : 'error'
  const websiteCard: OverviewCardItem = {
    id: 'website',
    title: 'Website',
    status: websiteStatus,
    statusLabel: STATUS_CHIP_LABELS[websiteStatus],
    primaryMetric: dbHealth.ok ? 'Phản hồi 200 OK' : 'Cần kiểm tra kết nối',
    details: [
      `Phiên bản: ${formatShortSha(gitSha)}`,
      `Thời gian chạy: ${formatUptimeVi(appUptimeSeconds)}`,
      buildTime !== 'unknown'
        ? `Đóng gói (VN): ${formatSafeVnTime(buildTime)}`
        : 'Đóng gói: môi trường phát triển',
    ],
  }

  // --- Card 2: Cơ sở dữ liệu ---
  const dbStatus: StatusChipLevel = dbHealth.ok ? 'ok' : 'error'
  if (!dbHealth.ok) {
    errorActions.push(
      'Cơ sở dữ liệu PostgreSQL không phản hồi — báo ngay cho người phụ trách kỹ thuật kiểm tra container DB trên máy chủ.',
    )
  }
  const databaseCard: OverviewCardItem = {
    id: 'database',
    title: 'Cơ sở dữ liệu',
    status: dbStatus,
    statusLabel: STATUS_CHIP_LABELS[dbStatus],
    primaryMetric: dbHealth.ok
      ? dbHealth.latencyMs !== null
        ? `Kết nối tốt (${dbHealth.latencyMs} ms)`
        : 'Kết nối tốt'
      : 'Mất kết nối DB',
    details: [
      dbHealth.ok ? 'PostgreSQL sẵn sàng nhận truy vấn' : 'Không thể thực hiện kiểm tra kết nối',
    ],
  }

  // --- Card 3: Sao lưu ---
  let backupStatus: StatusChipLevel = 'unconfigured'
  let backupPrimary = 'Chưa có dữ liệu'
  const backupDetails: string[] = []

  if (backupSnapshot.state === 'missing') {
    backupStatus = 'unconfigured'
    backupPrimary = 'Chưa có dữ liệu'
    backupDetails.push('Chưa có lượt sao lưu tự động nào được ghi nhận trên máy chủ này.')
  } else if (backupSnapshot.state === 'invalid') {
    backupStatus = 'error'
    backupPrimary = 'Tệp trạng thái lỗi'
    backupDetails.push('Dữ liệu trạng thái sao lưu không hợp lệ.')
    errorActions.push(
      'Tệp trạng thái sao lưu bị lỗi định dạng — nhờ kỹ thuật viên kiểm tra lại tiến trình sao lưu hằng ngày.',
    )
  } else if (backupSnapshot.status) {
    const rec = backupSnapshot.status
    if (backupSnapshot.state === 'error') {
      backupStatus = 'error'
      backupPrimary = 'Lần chạy gần nhất thất bại'
      errorActions.push(
        `Sao lưu tự động gần nhất bị lỗi (${rec.error ?? 'lỗi không xác định'}) — kiểm tra lại khóa lưu trữ đám mây và chạy thử sao lưu.`,
      )
    } else if (backupSnapshot.state === 'stale') {
      backupStatus = 'warn'
      backupPrimary =
        backupSnapshot.ageHours !== null
          ? `Quá hạn (${backupSnapshot.ageHours} giờ trước)`
          : 'Chưa có bản thành công'
      warnActions.push(
        'Bản sao lưu thành công gần nhất đã quá 26 giờ — kiểm tra lịch sao lưu 02:00 sáng trên máy chủ.',
      )
    } else {
      backupStatus = 'ok'
      backupPrimary = rec.sizeBytes > 0 ? formatBytesVi(rec.sizeBytes) : 'Đã sao lưu'
    }

    backupDetails.push(`Thành công gần nhất (VN): ${formatSafeVnTime(rec.lastSuccessAt)}`)
    if (rec.remoteRetained !== null || rec.localRetained !== null) {
      backupDetails.push(
        `Đang giữ: ${rec.remoteRetained ?? 0} bản đám mây · ${rec.localRetained ?? 0} bản máy chủ`,
      )
    }
  }

  const backupCard: OverviewCardItem = {
    id: 'backup',
    title: 'Sao lưu',
    status: backupStatus,
    statusLabel: STATUS_CHIP_LABELS[backupStatus],
    primaryMetric: backupPrimary,
    details: backupDetails,
  }

  // --- Card 4: Máy chủ ---
  let serverStatus: StatusChipLevel = 'unconfigured'
  let serverPrimary = 'Chưa có dữ liệu'
  const serverDetails: string[] = []

  if (systemSnapshot.state === 'missing') {
    serverStatus = 'unconfigured'
    serverPrimary = 'Chưa có dữ liệu'
    serverDetails.push('Chưa có lịch kiểm tra máy chủ định kỳ (môi trường dev/CI hoặc chưa bật).')
  } else if (systemSnapshot.state === 'invalid') {
    serverStatus = 'error'
    serverPrimary = 'Dữ liệu kiểm tra lỗi'
    serverDetails.push(systemSnapshot.message)
    errorActions.push(
      'Tệp giám sát máy chủ bị lỗi định dạng — nhờ kỹ thuật viên kiểm tra lại lịch chạy kiểm tra máy chủ.',
    )
  } else if (systemSnapshot.record) {
    const rec = systemSnapshot.record
    const { disk, memory, originCert, containers } = rec.checks
    const worstServer = mapCheckStatusToChip(rec.overallStatus)
    serverStatus = systemSnapshot.isStale && worstServer === 'ok' ? 'warn' : worstServer

    const diskPart = disk.usedPercent !== null ? `Đĩa ${disk.usedPercent}%` : 'Đĩa: —'
    const ramPart = memory.ramUsedPercent !== null ? `RAM ${memory.ramUsedPercent}%` : 'RAM: —'
    serverPrimary = `${diskPart} · ${ramPart}`

    if (originCert.daysRemaining !== null) {
      serverDetails.push(
        `Chứng chỉ SSL Origin: còn ${originCert.daysRemaining.toLocaleString('vi-VN')} ngày`,
      )
    } else {
      serverDetails.push(`Chứng chỉ SSL Origin: ${originCert.message}`)
    }
    serverDetails.push(
      `Dịch vụ: app (${containers.app.status}), db (${containers.db.status}), caddy (${containers.caddy.status})`,
    )
    serverDetails.push(`Cập nhật (VN): ${formatSafeVnTime(rec.checkedAt)}`)

    if (systemSnapshot.isStale) {
      warnActions.push(
        `Lịch giám sát máy chủ đã quá ${HEALTHWATCH_STALE_MINUTES} phút chưa cập nhật — kiểm tra cron giám sát trên máy chủ.`,
      )
    }
    if (disk.status === 'error') {
      errorActions.push(
        `Ổ đĩa máy chủ gần đầy (${disk.usedPercent ?? '?'}%) — cần dọn bản ghi cũ hoặc nâng dung lượng ngay.`,
      )
    } else if (disk.status === 'warn') {
      warnActions.push(
        `Ổ đĩa máy chủ đã dùng ${disk.usedPercent ?? '?'}% (từ 85% trở lên) — nên kiểm tra và dọn dẹp sớm.`,
      )
    }
    if (memory.status === 'error') {
      errorActions.push(
        `Bộ nhớ RAM máy chủ quá tải (${memory.ramUsedPercent ?? '?'}%) — kiểm tra ứng dụng hoặc nâng gói máy chủ 4 GB.`,
      )
    } else if (memory.status === 'warn') {
      warnActions.push(
        `RAM/Swap máy chủ đang cao (RAM ${memory.ramUsedPercent ?? '?'}%) — theo dõi biểu đồ tài nguyên trên AWS Lightsail.`,
      )
    }
    if (containers.status === 'error') {
      errorActions.push(
        `Một dịch vụ máy chủ đang dừng hoặc lỗi (${containers.message}) — kiểm tra nhật ký container ngay.`,
      )
    } else if (containers.status === 'warn') {
      warnActions.push(
        `Dịch vụ máy chủ có số lần khởi động lại bất thường (${containers.message}) — nên kiểm tra nhật ký lỗi.`,
      )
    }
    if (originCert.status === 'error') {
      errorActions.push(
        'Chứng chỉ bảo mật SSL Origin thiếu hoặc sắp hết hạn — tạo lại chứng chỉ Origin trên Cloudflare ngay.',
      )
    } else if (originCert.status === 'warn') {
      warnActions.push(
        `Chứng chỉ bảo mật SSL Origin sắp hết hạn (còn ${originCert.daysRemaining ?? '?'} ngày) — lên lịch gia hạn trên Cloudflare.`,
      )
    }
  }

  const serverCard: OverviewCardItem = {
    id: 'server',
    title: 'Máy chủ',
    status: serverStatus,
    statusLabel: STATUS_CHIP_LABELS[serverStatus],
    primaryMetric: serverPrimary,
    details: serverDetails,
  }

  // --- Integration Group 1: Thông báo nội bộ (Telegram) ---
  const telegramReady = isTelegramConfigured({
    token: env.TELEGRAM_BOT_TOKEN,
    chatId: env.TELEGRAM_CHAT_ID,
  })
  let telegramStatus: StatusChipLevel = telegramReady ? 'ok' : 'unconfigured'
  const telegramMeta: string[] = [
    telegramReady ? 'Đã cấu hình bot & nhóm nhận thông báo' : 'Chưa cấu hình bot hoặc mã nhóm',
  ]

  if (lastTelegramDelivery) {
    if (lastTelegramDelivery.ok) {
      telegramMeta.push(
        `Lần gửi gần nhất: Thành công (${formatSafeVnTime(lastTelegramDelivery.at)})`,
      )
    } else {
      telegramStatus = 'error'
      telegramMeta.push(`Lần gửi gần nhất: Thất bại (${formatSafeVnTime(lastTelegramDelivery.at)})`)
      errorActions.push(
        'Gửi thông báo Telegram gần nhất thất bại — kiểm tra lại quyền bot trong nhóm và bấm "Gửi tin thử".',
      )
    }
  } else if (telegramReady) {
    telegramMeta.push('Lần gửi gần nhất: Chưa có lượt gửi trong phiên hiện tại')
  }

  const internalNotificationsGroup: IntegrationGroupItem = {
    id: 'internal_notifications',
    title: 'Thông báo nội bộ',
    description:
      'Nhận thông báo tức thời cho đội tư vấn và quản trị viên khi có phiếu mới hoặc sự cố.',
    items: [
      {
        id: 'telegram',
        title: 'Telegram Bot',
        description:
          'Báo ngay khi có phiếu đăng ký mới, sao lưu lỗi hoặc cảnh báo tài nguyên máy chủ (không gửi SĐT/tên khách).',
        icon: 'telegram',
        status: telegramStatus,
        statusLabel: STATUS_CHIP_LABELS[telegramStatus],
        metaLines: telegramMeta,
        actionKind: 'telegram_test',
        actionLabel: 'Gửi tin thử',
        actionDisabled: !telegramReady,
      },
    ],
  }

  // --- Integration Group 2: Thanh toán & Liên hệ ---
  const hasBankBin = Boolean(siteSettings?.bank?.bankBin?.trim())
  const hasAccountNumber = Boolean(siteSettings?.bank?.accountNumber?.trim())
  const hasAccountName = Boolean(siteSettings?.bank?.accountName?.trim())
  const bankConfiguredCount = [hasBankBin, hasAccountNumber, hasAccountName].filter(Boolean).length

  let bankStatus: StatusChipLevel
  const bankMeta: string[] = []
  if (bankConfiguredCount === 3) {
    bankStatus = 'ok'
    bankMeta.push('Đã điền đủ 3/3 trường bắt buộc (mã ngân hàng, số tài khoản, tên chủ tài khoản).')
    bankMeta.push('Số tài khoản được ẩn tại trang này để bảo mật.')
  } else if (bankConfiguredCount > 0) {
    bankStatus = 'warn'
    const missingBank: string[] = []
    if (!hasBankBin) missingBank.push('Mã ngân hàng (BIN)')
    if (!hasAccountNumber) missingBank.push('Số tài khoản')
    if (!hasAccountName) missingBank.push('Tên chủ tài khoản')
    bankMeta.push(`Thiếu thông tin: ${missingBank.join(', ')}.`)
    warnActions.push(
      `Thông tin chuyển khoản VietQR còn thiếu (${missingBank.join(', ')}) — vào Cài đặt hệ thống để bổ sung đủ.`,
    )
  } else {
    bankStatus = 'unconfigured'
    bankMeta.push(
      'Chưa thiết lập tài khoản nhận học phí (mã VietQR đang tạm ẩn trên phiếu giữ chỗ).',
    )
  }

  const hasHotline = Boolean(siteSettings?.contact?.hotline?.trim())
  const hasZalo = Boolean(siteSettings?.contact?.zaloUrl?.trim())
  const hasEmail = Boolean(siteSettings?.contact?.email?.trim())
  const contactCount = [hasHotline, hasZalo, hasEmail].filter(Boolean).length

  let contactStatus: StatusChipLevel
  const contactMeta: string[] = []
  if (contactCount === 3) {
    contactStatus = 'ok'
    contactMeta.push('Đã cấu hình đủ 3/3 kênh: Hotline, Zalo và Email.')
  } else if (contactCount > 0) {
    contactStatus = 'warn'
    const missingContact: string[] = []
    if (!hasHotline) missingContact.push('Hotline')
    if (!hasZalo) missingContact.push('Zalo')
    if (!hasEmail) missingContact.push('Email')
    contactMeta.push(`Đã có ${contactCount}/3 kênh · Còn thiếu: ${missingContact.join(', ')}.`)
    warnActions.push(
      `Thông tin liên hệ website còn thiếu (${missingContact.join(', ')}) — cập nhật trong Cài đặt hệ thống.`,
    )
  } else {
    contactStatus = 'unconfigured'
    contactMeta.push('Chưa điền Hotline, Zalo và Email trong Cài đặt hệ thống.')
  }

  const paymentAndContactGroup: IntegrationGroupItem = {
    id: 'payment_and_contact',
    title: 'Thanh toán & Liên hệ',
    description: 'Cấu hình tài khoản nhận chuyển khoản VietQR và các kênh liên hệ công khai.',
    items: [
      {
        id: 'vietqr_bank',
        title: 'Chuyển khoản ngân hàng (VietQR)',
        description:
          'Tự động tạo mã VietQR chuẩn NAPAS với số tiền còn thiếu và nội dung là mã phiếu.',
        icon: 'vietqr',
        status: bankStatus,
        statusLabel: STATUS_CHIP_LABELS[bankStatus],
        metaLines: bankMeta,
        actionKind: 'link',
        actionLabel: 'Chỉnh sửa cài đặt',
        actionHref: '/admin/globals/site-settings',
      },
      {
        id: 'site_contact',
        title: 'Hotline, Zalo & Email',
        description:
          'Hiển thị ở chân trang, thanh liên hệ nhanh trên điện thoại và trang Chính sách bảo mật.',
        icon: 'contact',
        status: contactStatus,
        statusLabel: STATUS_CHIP_LABELS[contactStatus],
        metaLines: contactMeta,
        actionKind: 'link',
        actionLabel: 'Chỉnh sửa liên hệ',
        actionHref: '/admin/globals/site-settings',
      },
    ],
  }

  // --- Integration Group 3: Máy chủ & Sao lưu ---
  const backupEnvFlags = [
    Boolean(env.BACKUP_S3_ENDPOINT?.trim()),
    Boolean(env.BACKUP_S3_BUCKET?.trim()),
    Boolean(env.BACKUP_S3_ACCESS_KEY?.trim()),
    Boolean(env.BACKUP_S3_SECRET_KEY?.trim()),
    Boolean(env.BACKUP_AGE_RECIPIENT?.trim()),
  ]
  const backupEnvSetCount = backupEnvFlags.filter(Boolean).length

  let r2Status: StatusChipLevel
  const r2Meta: string[] = []
  if (backupEnvSetCount === 5) {
    r2Status =
      backupSnapshot.state === 'error' ? 'error' : backupSnapshot.state === 'stale' ? 'warn' : 'ok'
    r2Meta.push('Cấu hình biến môi trường: Đã cấu hình đầy đủ (khóa được ẩn).')
  } else if (backupEnvSetCount > 0) {
    r2Status = 'warn'
    r2Meta.push(`Cấu hình biến môi trường: Đã thiết lập ${backupEnvSetCount}/5 mục bắt buộc.`)
    warnActions.push(
      'Cấu hình sao lưu đám mây R2/S3 chưa đầy đủ — kiểm tra lại 5 biến sao lưu trên máy chủ.',
    )
  } else {
    r2Status = 'unconfigured'
    r2Meta.push('Cấu hình biến môi trường: Chưa cấu hình.')
  }

  let hwStatus: StatusChipLevel
  const hwMeta: string[] = []
  if (systemSnapshot.state === 'missing') {
    hwStatus = 'unconfigured'
    hwMeta.push('Lần kiểm tra gần nhất: Chưa có dữ liệu.')
  } else if (systemSnapshot.state === 'invalid') {
    hwStatus = 'error'
    hwMeta.push('Lần kiểm tra gần nhất: Dữ liệu không hợp lệ.')
  } else if (systemSnapshot.record) {
    hwStatus = systemSnapshot.isStale
      ? 'warn'
      : mapCheckStatusToChip(systemSnapshot.record.overallStatus)
    hwMeta.push(`Lần kiểm tra gần nhất (VN): ${formatSafeVnTime(systemSnapshot.record.checkedAt)}`)
    if (systemSnapshot.ageMinutes !== null) {
      hwMeta.push(
        systemSnapshot.isStale
          ? `Quá hạn cập nhật (${systemSnapshot.ageMinutes} phút trước — ngưỡng cảnh báo 30 phút).`
          : `Cập nhật cách đây ${systemSnapshot.ageMinutes} phút (chu kỳ 15 phút).`,
      )
    }
  } else {
    hwStatus = 'unconfigured'
    hwMeta.push('Lần kiểm tra gần nhất: Chưa có dữ liệu.')
  }

  const serverAndBackupGroup: IntegrationGroupItem = {
    id: 'server_and_backup',
    title: 'Máy chủ & Sao lưu',
    description:
      'Theo dõi kết nối kho sao lưu mã hóa ngoài máy chủ và lịch kiểm tra tự động mỗi 15 phút.',
    items: [
      {
        id: 'backup_r2',
        title: 'Sao lưu đám mây (R2 / S3)',
        description:
          'Sao lưu mã hóa hằng ngày lúc 02:00 sáng (giờ VN) cơ sở dữ liệu và thư viện ảnh.',
        icon: 'backup_r2',
        status: r2Status,
        statusLabel: STATUS_CHIP_LABELS[r2Status],
        metaLines: r2Meta,
        actionKind: 'refresh',
        actionLabel: 'Kiểm tra lại',
      },
      {
        id: 'healthwatch',
        title: 'Giám sát định kỳ (Healthwatch)',
        description:
          'Kiểm tra sức khỏe web, container, ổ đĩa, RAM, sao lưu và chứng chỉ SSL mỗi 15 phút.',
        icon: 'healthwatch',
        status: hwStatus,
        statusLabel: STATUS_CHIP_LABELS[hwStatus],
        metaLines: hwMeta,
        actionKind: 'refresh',
        actionLabel: 'Làm mới ngay',
      },
    ],
  }

  // --- Integration Group 4: Đề xuất kết nối (chưa tích hợp thật ở E8-03) ---
  const recommendedGroup: IntegrationGroupItem = {
    id: 'recommended_connections',
    title: 'Đề xuất kết nối',
    description:
      'Các công cụ đo lường và chăm sóc khách hàng nên kết nối trước hoặc sau khi ra mắt.',
    items: [
      {
        id: 'gsc',
        title: 'Google Search Console',
        description: 'Gửi sơ đồ trang sitemap.xml và theo dõi từ khóa tìm kiếm Google cho website.',
        icon: 'gsc',
        status: 'not_connected',
        statusLabel: STATUS_CHIP_LABELS.not_connected,
        metaLines: ['Gợi ý thiết lập trước ngày ra mắt theo mục 9 tài liệu vận hành.'],
        actionKind: 'external_guide',
        actionLabel: 'Xem hướng dẫn',
        actionHref: 'https://search.google.com/search-console/about',
      },
      {
        id: 'ga4',
        title: 'Google Analytics 4 (GA4)',
        description: 'Theo dõi lượng truy cập, kênh quảng cáo và lượt quan tâm từng khóa học.',
        icon: 'ga4',
        status: 'not_connected',
        statusLabel: STATUS_CHIP_LABELS.not_connected,
        metaLines: ['Chưa tích hợp trực tiếp ở giai đoạn hiện tại.'],
        actionKind: 'external_guide',
        actionLabel: 'Xem hướng dẫn',
        actionHref: 'https://analytics.google.com/',
      },
      {
        id: 'zalo_oa',
        title: 'Zalo OA (ZNS)',
        description:
          'Gửi tin nhắn xác nhận đăng ký và nhắc lịch học tự động tới học viên (Giai đoạn 2).',
        icon: 'zalo_oa',
        status: 'not_connected',
        statusLabel: STATUS_CHIP_LABELS.not_connected,
        metaLines: [
          'Thuộc lộ trình Giai đoạn 2; hiện tại dùng nút copy nội dung gửi Zalo thủ công.',
        ],
        actionKind: 'external_guide',
        actionLabel: 'Xem tài liệu Zalo OA',
        actionHref: 'https://oa.zalo.me/home',
      },
    ],
  }

  // --- Top Alert Banner ---
  let banner: StatusBannerData | null = null
  if (errorActions.length > 0) {
    banner = {
      level: 'error',
      title: 'Phát hiện sự cố cần xử lý ngay',
      items: [...errorActions, ...warnActions],
    }
  } else if (warnActions.length > 0) {
    banner = {
      level: 'warn',
      title: 'Có một số mục cần chú ý',
      items: warnActions,
    }
  }

  const effectiveLaunchInput: LaunchReadinessInput = launchReadinessInput ?? {
    sampleCounts: {
      testUsers: 0,
      sampleCourses: 0,
      sampleInstructors: 0,
      sampleRegistrations: 0,
    },
    activeAdminCount: 0,
    privacyPolicyPublished: false,
    privacyPolicyHasDraftBanner: false,
    termsPublished: false,
    hasDefaultOgImage: Boolean(siteSettings?.seo?.defaultOgImage),
    hasFavicon: false,
  }
  const launchReadiness = evaluateLaunchReadiness({
    env,
    siteSettings,
    input: effectiveLaunchInput,
  })

  return {
    generatedAt: toUtcIso(now),
    generatedAtVn: formatVnDateTime(now),
    banner,
    overviewCards: [websiteCard, databaseCard, backupCard, serverCard],
    launchReadiness,
    integrationGroups: [
      internalNotificationsGroup,
      paymentAndContactGroup,
      serverAndBackupGroup,
      recommendedGroup,
    ],
  }
}

export interface LoadSystemStatusOptions {
  now?: Date
  env?: Record<string, string | undefined>
  checkDb?: () => Promise<void>
  backupStatusFilePath?: string
  systemStatusFilePath?: string
  hasFavicon?: boolean
}

/**
 * Queries aggregate-only launch readiness signals from Payload CMS.
 * Strictly returns integer counts and booleans — NEVER exposes any email, phone, or customer name.
 */
export async function collectLaunchReadinessInput(
  payload: Payload,
  siteSettings: SiteSettingsStatusSubset | null,
  options?: { hasFavicon?: boolean },
): Promise<LaunchReadinessInput> {
  const defaultResult: LaunchReadinessInput = {
    sampleCounts: {
      testUsers: 0,
      sampleCourses: 0,
      sampleInstructors: 0,
      sampleRegistrations: 0,
    },
    activeAdminCount: 0,
    privacyPolicyPublished: false,
    privacyPolicyHasDraftBanner: false,
    termsPublished: false,
    hasDefaultOgImage: Boolean(siteSettings?.seo?.defaultOgImage),
    hasFavicon:
      options?.hasFavicon ?? (Boolean(siteSettings?.seo?.favicon) || detectProjectFavicon()),
  }

  try {
    const [usersRes, coursesRes, peopleRes, regsRes, legalPagesRes] = await Promise.all([
      payload.find({
        collection: 'users',
        limit: 500,
        depth: 0,
        select: { email: true, roles: true, active: true },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'courses',
        limit: 500,
        depth: 0,
        select: { title: true, summary: true },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'people',
        limit: 500,
        depth: 0,
        select: { name: true, slug: true },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'registrations',
        limit: 500,
        depth: 0,
        select: { fullName: true, email: true, note: true, internalNote: true },
        overrideAccess: true,
      }),
      payload.find({
        collection: 'pages',
        where: {
          and: [
            { _status: { equals: 'published' } },
            { slug: { in: [PRIVACY_PAGE_SLUG, ...TERMS_PAGE_SLUGS] } },
          ],
        },
        limit: 10,
        depth: 0,
        select: { slug: true, body: true },
        overrideAccess: true,
      }),
    ])

    let testUsers = 0
    let activeAdminCount = 0
    for (const user of usersRes.docs) {
      if (isTestEmail(user.email)) {
        testUsers += 1
      }
      if (user.active !== false && isAdminUser(user)) {
        activeAdminCount += 1
      }
    }

    let sampleCourses = 0
    for (const course of coursesRes.docs) {
      if (hasSeedMarker(course.title) || hasSeedMarker(course.summary)) {
        sampleCourses += 1
      }
    }

    let sampleInstructors = 0
    for (const person of peopleRes.docs) {
      if (
        (typeof person.slug === 'string' && person.slug.startsWith('gv-mau-')) ||
        hasSeedMarker(person.name)
      ) {
        sampleInstructors += 1
      }
    }

    let sampleRegistrations = 0
    for (const reg of regsRes.docs) {
      if (
        isTestEmail(reg.email) ||
        hasSeedMarker(reg.fullName) ||
        hasSeedMarker(reg.note) ||
        hasSeedMarker(reg.internalNote)
      ) {
        sampleRegistrations += 1
      }
    }

    let privacyPolicyPublished = false
    let privacyPolicyHasDraftBanner = false
    let termsPublished = false
    for (const page of legalPagesRes.docs) {
      if (page.slug === PRIVACY_PAGE_SLUG) {
        privacyPolicyPublished = true
        const serializedBody = JSON.stringify(page.body ?? '')
        if (serializedBody.includes('[Bản mẫu')) {
          privacyPolicyHasDraftBanner = true
        }
      } else if (
        typeof page.slug === 'string' &&
        (TERMS_PAGE_SLUGS as readonly string[]).includes(page.slug)
      ) {
        termsPublished = true
      }
    }

    return {
      sampleCounts: {
        testUsers,
        sampleCourses,
        sampleInstructors,
        sampleRegistrations,
      },
      activeAdminCount,
      privacyPolicyPublished,
      privacyPolicyHasDraftBanner,
      termsPublished,
      hasDefaultOgImage: Boolean(siteSettings?.seo?.defaultOgImage),
      hasFavicon:
        options?.hasFavicon ?? (Boolean(siteSettings?.seo?.favicon) || detectProjectFavicon()),
    }
  } catch {
    return defaultResult
  }
}

/**
 * Server-side loader for the Admin "Tích hợp & Tình trạng hệ thống" view and API.
 * Safe in all environments (dev/CI/production): catches DB/file/settings errors gracefully
 * and never exposes secrets, bank account numbers, PII, or raw server file paths.
 */
export async function loadSystemStatusSnapshot(
  payload: Payload,
  options?: LoadSystemStatusOptions,
): Promise<SystemStatusDashboardSnapshot> {
  const now = options?.now ?? new Date()
  const env = options?.env ?? process.env
  const checkDb = options?.checkDb ?? checkPostgresHealth

  let dbOk = false
  let dbLatencyMs: number | null = null
  const t0 = Date.now()
  try {
    await checkDb()
    dbOk = true
    dbLatencyMs = Date.now() - t0
  } catch {
    dbOk = false
    dbLatencyMs = null
  }

  let siteSettings: SiteSettingsStatusSubset | null = null
  try {
    const rawSettings = await payload.findGlobal({
      slug: 'site-settings',
      depth: 0,
      overrideAccess: true,
    })
    siteSettings = {
      seo: rawSettings.seo ?? null,
      contact: rawSettings.contact ?? null,
      bank: rawSettings.bank ?? null,
    }
  } catch {
    siteSettings = null
  }

  const [backupSnapshot, systemSnapshot, launchReadinessInput] = await Promise.all([
    Promise.resolve(
      readBackupStatus({
        filePath: options?.backupStatusFilePath,
        now,
        env,
      }),
    ),
    Promise.resolve(
      readSystemStatus({
        filePath: options?.systemStatusFilePath,
        now,
        env,
      }),
    ),
    collectLaunchReadinessInput(payload, siteSettings, { hasFavicon: options?.hasFavicon }),
  ])

  return aggregateSystemStatus({
    now,
    appUptimeSeconds: process.uptime(),
    dbHealth: { ok: dbOk, latencyMs: dbLatencyMs },
    backupSnapshot,
    systemSnapshot,
    env,
    siteSettings,
    lastTelegramDelivery: getLastTelegramDelivery(),
    launchReadinessInput,
  })
}
