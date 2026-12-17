import { after } from 'next/server'

import { CONTACT_REQUEST_TYPE_LABELS, type ContactRequestType } from '@/domain/contact/constants'
import {
  formatMaskedPhoneForAudit,
  isMaskedAuditPhone,
  redactPhonesInText,
} from '@/domain/privacy/types'
import type { RegistrationSource, RegistrationType } from '@/domain/registration'
import { DEFAULT_PUBLIC_SITE_URL, getPublicSiteUrl, resolveSiteName } from '@/lib/seo'
import { formatVnDateTime, toUtcIso } from '@/lib/time'

export const TELEGRAM_TIMEOUT_MS = 5_000
export const TELEGRAM_MAX_RETRIES = 2
export const TELEGRAM_DEFAULT_RETRY_DELAY_MS = 300
export { DEFAULT_PUBLIC_SITE_URL }

export interface LastTelegramDelivery {
  ok: boolean
  at: string
  kind: 'notification' | 'test'
  status?: number
  reason?: string
}

let lastTelegramDelivery: LastTelegramDelivery | null = null

export function getLastTelegramDelivery(): LastTelegramDelivery | null {
  return lastTelegramDelivery ? { ...lastTelegramDelivery } : null
}

export function resetLastTelegramDelivery(): void {
  lastTelegramDelivery = null
}

function recordTelegramDelivery(
  result: SendTelegramMessageResult,
  kind: 'notification' | 'test',
  now: Date = new Date(),
): void {
  if (result.skipped) {
    return
  }
  lastTelegramDelivery = {
    ok: result.ok,
    at: toUtcIso(now),
    kind,
    ...(result.status !== undefined ? { status: result.status } : {}),
    ...(result.reason !== undefined ? { reason: result.reason } : {}),
  }
}

export type RegistrationNotifyEventKind = 'public_new' | 'public_resubmit' | 'manual_created'

/**
 * Strictly PII-free event payload for Telegram notifications (E5-11).
 * Customer fullName, phone, email, zalo, and note MUST NEVER be added to this interface.
 */
export interface RegistrationTelegramEvent {
  event: RegistrationNotifyEventKind
  registrationId: number
  code: string
  type: RegistrationType
  courseTitle: string
  className?: string | null
  preferredLocationName?: string | null
  preferredMonth?: string | null
  source: RegistrationSource
  createdByStaffName?: string | null
  siteName?: string | null
}

export interface SendTelegramMessageOptions {
  text: string
  token?: string
  chatId?: string
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
  fetchImpl?: typeof fetch
}

export interface SendTelegramMessageResult {
  ok: boolean
  skipped: boolean
  attempts: number
  status?: number
  reason?: string
}

export interface NotifyRegistrationTelegramOptions {
  token?: string
  chatId?: string
  siteUrl?: string
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
  fetchImpl?: typeof fetch
}

const TYPE_LABELS: Record<RegistrationType, string> = {
  class: 'Đăng ký lớp',
  waitlist: 'Chờ đợt sau',
  early_bird: 'Đăng ký sớm',
}

const SOURCE_LABELS: Record<RegistrationSource, string> = {
  web: 'Website',
  phone: 'Gọi điện',
  zalo: 'Zalo',
  facebook: 'Facebook',
  manual: 'Nhập tay',
  walk_in: 'Trực tiếp',
  other: 'Khác',
}

const pendingNotifications = new Set<Promise<void>>()

/**
 * Escapes text content for Telegram Bot API `parse_mode: "HTML"`.
 */
export function escapeTelegramHtml(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/**
 * Escapes attribute values (e.g. `href="..."`) for Telegram Bot API `parse_mode: "HTML"`.
 */
export function escapeTelegramHtmlAttr(input: string): string {
  return escapeTelegramHtml(input).replace(/"/g, '&quot;')
}

function normalizeSiteUrl(rawSiteUrl?: string): string {
  return getPublicSiteUrl(rawSiteUrl)
}

export function buildRegistrationAdminUrl(
  registrationId: number | string,
  siteUrl?: string,
): string {
  const base = normalizeSiteUrl(siteUrl)
  return `${base}/admin/collections/registrations/${encodeURIComponent(String(registrationId))}`
}

export interface ContactRequestTelegramEvent {
  contactRequestId: number
  code: string
  type: ContactRequestType
  /** Masked phone ONLY (`09xx xxx 683`). Any raw phone passed here is automatically masked. */
  maskedPhone: string
  subject: string
  relatedRegistrationCode?: string | null
  siteName?: string | null
}

export function buildContactRequestAdminUrl(
  contactRequestId: number | string,
  siteUrl?: string,
): string {
  const base = normalizeSiteUrl(siteUrl)
  return `${base}/admin/collections/contact-requests/${encodeURIComponent(String(contactRequestId))}`
}

/**
 * Formats a concise Vietnamese HTML notification for Contact / Complaint requests.
 * Strictly masks customer phone (`09xx xxx 683`) and redacts any phone pasted into the subject.
 */
export function formatContactRequestTelegramMessage(
  event: ContactRequestTelegramEvent,
  siteUrl?: string,
): string {
  const brand = escapeTelegramHtml(resolveSiteName(event.siteName))
  const typeLabel = CONTACT_REQUEST_TYPE_LABELS[event.type] ?? 'Liên hệ'
  const header =
    event.type === 'complaint'
      ? `⚠️ <b>[${brand}] Khiếu nại mới từ website</b>`
      : `📩 <b>[${brand}] Yêu cầu liên hệ mới</b>`

  const rawMasked = event.maskedPhone.trim()
  const safeMaskedPhone = isMaskedAuditPhone(rawMasked)
    ? rawMasked
    : formatMaskedPhoneForAudit(rawMasked)
  const safeSubject = redactPhonesInText(event.subject.trim()).slice(0, 160)

  const lines: string[] = [
    header,
    `• Mã yêu cầu: <code>${escapeTelegramHtml(event.code.trim())}</code>`,
    `• Phân loại: ${escapeTelegramHtml(typeLabel)}`,
    `• SĐT khách: <code>${escapeTelegramHtml(safeMaskedPhone)}</code>`,
    `• Tiêu đề: ${escapeTelegramHtml(safeSubject)}`,
  ]

  const relatedCode = event.relatedRegistrationCode?.trim()
  if (relatedCode) {
    lines.push(`• Mã phiếu liên quan: <code>${escapeTelegramHtml(relatedCode)}</code>`)
  }

  const adminUrl = buildContactRequestAdminUrl(event.contactRequestId, siteUrl)
  lines.push(`🔗 <a href="${escapeTelegramHtmlAttr(adminUrl)}">Mở yêu cầu trong quản trị</a>`)

  return lines.join('\n')
}

function formatPreferredMonthLabel(rawMonth?: string | null): string | null {
  const trimmed = rawMonth?.trim()
  if (!trimmed) {
    return null
  }
  const match = /^(\d{4})-(\d{2})$/.exec(trimmed)
  if (match && match[1] && match[2]) {
    return `Tháng ${match[2]}/${match[1]}`
  }
  return trimmed
}

/**
 * Formats a concise, strictly PII-free Vietnamese HTML message for Telegram.
 * Only whitelisted non-PII fields are read so extra properties on an object can never leak.
 */
export function formatRegistrationTelegramMessage(
  event: RegistrationTelegramEvent,
  siteUrl?: string,
): string {
  const typeLabel = TYPE_LABELS[event.type] ?? 'Đăng ký học'
  const sourceLabel = SOURCE_LABELS[event.source] ?? 'Khác'
  const staffName = event.createdByStaffName?.trim()
  const brand = escapeTelegramHtml(resolveSiteName(event.siteName))

  let header: string
  if (event.event === 'public_resubmit') {
    header = `🔁 <b>[${brand}] Khách gửi lại phiếu đăng ký</b>`
  } else if (event.event === 'manual_created') {
    header = staffName
      ? `📝 <b>[${brand}] Phiếu đăng ký nhập tay</b> (Nhân viên ${escapeTelegramHtml(staffName)} tạo)`
      : `📝 <b>[${brand}] Phiếu đăng ký nhập tay</b>`
  } else {
    header = `📩 <b>[${brand}] Phiếu đăng ký mới</b>`
  }

  const lines: string[] = [
    header,
    `• Mã phiếu: <code>${escapeTelegramHtml(event.code.trim())}</code>`,
    `• Loại phiếu: ${escapeTelegramHtml(typeLabel)}`,
    `• Khóa học: ${escapeTelegramHtml(event.courseTitle.trim())}`,
  ]

  const className = event.className?.trim()
  if (className) {
    lines.push(`• Lớp học: ${escapeTelegramHtml(className)}`)
  } else {
    const preferenceParts: string[] = []
    const locationName = event.preferredLocationName?.trim()
    const monthLabel = formatPreferredMonthLabel(event.preferredMonth)
    if (locationName) {
      preferenceParts.push(locationName)
    }
    if (monthLabel) {
      preferenceParts.push(monthLabel)
    }
    lines.push(
      `• Mong muốn: ${escapeTelegramHtml(
        preferenceParts.length > 0 ? preferenceParts.join(' · ') : 'Linh hoạt',
      )}`,
    )
  }

  lines.push(`• Nguồn: ${escapeTelegramHtml(sourceLabel)}`)

  const adminUrl = buildRegistrationAdminUrl(event.registrationId, siteUrl)
  lines.push(`🔗 <a href="${escapeTelegramHtmlAttr(adminUrl)}">Mở phiếu trong quản trị</a>`)

  return lines.join('\n')
}

function parsePositiveIntEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback
  }
  const parsed = Number(raw.trim())
  if (Number.isInteger(parsed) && parsed >= 0) {
    return parsed
  }
  return fallback
}

function isValidTelegramToken(token: string): boolean {
  return token.length > 0 && !/[\s/?#]/.test(token)
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) {
    return Promise.resolve()
  }
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function isTelegramConfigured(options?: { token?: string; chatId?: string }): boolean {
  const token = (options?.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim()
  const chatId = (options?.chatId ?? process.env.TELEGRAM_CHAT_ID ?? '').trim()
  return isValidTelegramToken(token) && chatId.length > 0
}

/**
 * Sends a single HTML-formatted message via Telegram Bot API `sendMessage`.
 * - Skips silently when `TELEGRAM_BOT_TOKEN` or `TELEGRAM_CHAT_ID` is absent.
 * - Enforces a 5-second timeout per attempt via `AbortController`.
 * - Retries up to 2 times on network errors, timeouts, HTTP 429, or HTTP 5xx.
 * - Never throws; never includes bot token in return values.
 */
export async function sendTelegramMessage(
  options: SendTelegramMessageOptions,
): Promise<SendTelegramMessageResult> {
  const token = (options.token ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim()
  const chatId = (options.chatId ?? process.env.TELEGRAM_CHAT_ID ?? '').trim()

  if (!isValidTelegramToken(token) || !chatId) {
    return { ok: true, skipped: true, attempts: 0 }
  }

  const timeoutMs =
    options.timeoutMs ?? parsePositiveIntEnv(process.env.TELEGRAM_TIMEOUT_MS, TELEGRAM_TIMEOUT_MS)
  const maxRetries = options.maxRetries ?? TELEGRAM_MAX_RETRIES
  const retryDelayMs =
    options.retryDelayMs ??
    parsePositiveIntEnv(process.env.TELEGRAM_RETRY_DELAY_MS, TELEGRAM_DEFAULT_RETRY_DELAY_MS)
  const fetchImpl = options.fetchImpl ?? globalThis.fetch

  const endpoint = `https://api.telegram.org/bot${token}/sendMessage`
  const payloadBody = JSON.stringify({
    chat_id: chatId,
    text: options.text,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  })

  const totalAllowedAttempts = Math.max(1, 1 + maxRetries)
  let lastStatus: number | undefined
  let lastReason = 'unknown_error'

  for (let attempt = 1; attempt <= totalAllowedAttempts; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadBody,
        signal: controller.signal,
      })

      if (response.ok) {
        return { ok: true, skipped: false, attempts: attempt, status: response.status }
      }

      lastStatus = response.status
      lastReason = `http_${response.status}`

      const retryable = response.status === 429 || response.status >= 500
      if (!retryable || attempt >= totalAllowedAttempts) {
        return {
          ok: false,
          skipped: false,
          attempts: attempt,
          status: lastStatus,
          reason: lastReason,
        }
      }
    } catch (error) {
      const errorName = error instanceof Error && error.name ? error.name : 'NetworkError'
      lastStatus = undefined
      lastReason = errorName === 'AbortError' ? 'timeout' : errorName

      if (attempt >= totalAllowedAttempts) {
        return {
          ok: false,
          skipped: false,
          attempts: attempt,
          reason: lastReason,
        }
      }
    } finally {
      clearTimeout(timer)
    }

    await delay(retryDelayMs * attempt)
  }

  return {
    ok: false,
    skipped: false,
    attempts: totalAllowedAttempts,
    ...(lastStatus !== undefined ? { status: lastStatus } : {}),
    reason: lastReason,
  }
}

/**
 * Formats and sends a registration notification via Telegram.
 * Safe to invoke inside `after()`: never throws and logs only short PII-free error summaries.
 */
export async function notifyRegistrationViaTelegram(
  event: RegistrationTelegramEvent,
  options?: NotifyRegistrationTelegramOptions,
): Promise<SendTelegramMessageResult> {
  try {
    if (!isTelegramConfigured(options)) {
      return { ok: true, skipped: true, attempts: 0 }
    }

    const text = formatRegistrationTelegramMessage(event, options?.siteUrl)
    const result = await sendTelegramMessage({
      text,
      token: options?.token,
      chatId: options?.chatId,
      timeoutMs: options?.timeoutMs,
      maxRetries: options?.maxRetries,
      retryDelayMs: options?.retryDelayMs,
      fetchImpl: options?.fetchImpl,
    })

    recordTelegramDelivery(result, 'notification')

    if (!result.ok) {
      console.warn(
        `[notify:telegram] Failed event=${event.event} code=${event.code} attempts=${result.attempts} status=${result.status ?? 'network'} reason=${result.reason ?? 'unknown'}`,
      )
    }

    return result
  } catch (error) {
    const errorName = error instanceof Error && error.name ? error.name : 'UnexpectedError'
    console.warn(
      `[notify:telegram] Unexpected error event=${event.event} code=${event.code} reason=${errorName}`,
    )
    return { ok: false, skipped: false, attempts: 1, reason: errorName }
  }
}

/**
 * Schedules a non-blocking post-commit Telegram notification using Next.js `after()`.
 * When executed outside a Next.js request scope (e.g. integration tests or scripts),
 * falls back gracefully to an async microtask tracked by `flushPendingTelegramNotifications()`.
 */
export function scheduleRegistrationTelegramNotification(
  event: RegistrationTelegramEvent,
  options?: NotifyRegistrationTelegramOptions,
): void {
  if (!isTelegramConfigured(options)) {
    return
  }

  const runTask = async (): Promise<void> => {
    await notifyRegistrationViaTelegram(event, options)
  }

  const scheduleTracked = (): Promise<void> => {
    const promise = runTask()
      .catch(() => {})
      .finally(() => {
        pendingNotifications.delete(promise)
      })
    pendingNotifications.add(promise)
    return promise
  }

  try {
    after(() => scheduleTracked())
  } catch {
    const promise = Promise.resolve()
      .then(() => runTask())
      .catch(() => {})
      .finally(() => {
        pendingNotifications.delete(promise)
      })
    pendingNotifications.add(promise)
  }
}

/**
 * Sends a masked-phone Contact/Complaint alert via Telegram. Never throws.
 */
export async function notifyContactRequestViaTelegram(
  event: ContactRequestTelegramEvent,
  options?: NotifyRegistrationTelegramOptions,
): Promise<SendTelegramMessageResult> {
  try {
    if (!isTelegramConfigured(options)) {
      return { ok: true, skipped: true, attempts: 0 }
    }

    const text = formatContactRequestTelegramMessage(event, options?.siteUrl)
    const result = await sendTelegramMessage({
      text,
      token: options?.token,
      chatId: options?.chatId,
      timeoutMs: options?.timeoutMs,
      maxRetries: options?.maxRetries,
      retryDelayMs: options?.retryDelayMs,
      fetchImpl: options?.fetchImpl,
    })

    recordTelegramDelivery(result, 'notification')

    if (!result.ok) {
      console.warn(
        `[notify:telegram] Failed contact_request type=${event.type} code=${event.code} attempts=${result.attempts} status=${result.status ?? 'network'} reason=${result.reason ?? 'unknown'}`,
      )
    }

    return result
  } catch (error) {
    const errorName = error instanceof Error && error.name ? error.name : 'UnexpectedError'
    console.warn(
      `[notify:telegram] Unexpected error contact_request type=${event.type} code=${event.code} reason=${errorName}`,
    )
    return { ok: false, skipped: false, attempts: 1, reason: errorName }
  }
}

/**
 * Schedules a non-blocking post-save Telegram alert for Contact/Complaint requests.
 * Failures never interrupt saving or bubble up to the HTTP response.
 */
export function scheduleContactRequestTelegramNotification(
  event: ContactRequestTelegramEvent,
  options?: NotifyRegistrationTelegramOptions,
): void {
  if (!isTelegramConfigured(options)) {
    return
  }

  const runTask = async (): Promise<void> => {
    await notifyContactRequestViaTelegram(event, options)
  }

  const scheduleTracked = (): Promise<void> => {
    const promise = runTask()
      .catch(() => {})
      .finally(() => {
        pendingNotifications.delete(promise)
      })
    pendingNotifications.add(promise)
    return promise
  }

  try {
    after(() => scheduleTracked())
  } catch {
    const promise = Promise.resolve()
      .then(() => runTask())
      .catch(() => {})
      .finally(() => {
        pendingNotifications.delete(promise)
      })
    pendingNotifications.add(promise)
  }
}

/**
 * Awaits any in-flight background Telegram notifications (intended for deterministic tests).
 */
export async function flushPendingTelegramNotifications(): Promise<void> {
  while (pendingNotifications.size > 0) {
    await Promise.allSettled(Array.from(pendingNotifications))
  }
}

export interface SendTelegramTestMessageOptions {
  token?: string
  chatId?: string
  siteName?: string | null
  timeoutMs?: number
  maxRetries?: number
  retryDelayMs?: number
  fetchImpl?: typeof fetch
  now?: Date
}

/**
 * E8-03: Sends a fixed, strictly PII-free Vietnamese connectivity test message to the configured
 * internal Telegram group and records the delivery outcome for the Admin status dashboard.
 */
export async function sendTelegramTestMessage(
  options?: SendTelegramTestMessageOptions,
): Promise<SendTelegramMessageResult> {
  const now = options?.now ?? new Date()
  const brand = escapeTelegramHtml(resolveSiteName(options?.siteName))
  const vnTime = escapeTelegramHtml(formatVnDateTime(now))
  const text = [
    `🔔 <b>[${brand}] Tin nhắn kiểm tra kết nối Telegram</b>`,
    `• Thời điểm (VN): ${vnTime}`,
    '• Trạng thái: Kênh thông báo nội bộ đang hoạt động bình thường.',
    '• Lưu ý: Đây là tin nhắn thử từ trang Tình trạng hệ thống (không chứa dữ liệu khách hàng).',
  ].join('\n')

  const result = await sendTelegramMessage({
    text,
    token: options?.token,
    chatId: options?.chatId,
    timeoutMs: options?.timeoutMs,
    maxRetries: options?.maxRetries ?? 0,
    retryDelayMs: options?.retryDelayMs,
    fetchImpl: options?.fetchImpl,
  })

  recordTelegramDelivery(result, 'test', now)
  return result
}
