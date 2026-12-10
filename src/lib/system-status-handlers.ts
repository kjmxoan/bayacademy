import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload, type Payload } from 'payload'

import { isTelegramConfigured, sendTelegramTestMessage } from '@/lib/notify/telegram'
import {
  assertAdminSystemStatusAccess,
  consumeTelegramTestRateLimit,
  loadSystemStatusSnapshot,
  type LoadSystemStatusOptions,
  SystemStatusError,
} from '@/lib/system-status'
import { formatVnDateTime, toUtcIso } from '@/lib/time'

export interface SystemStatusRouteDeps {
  getPayloadInstance?: () => Promise<Payload>
  loadOptions?: LoadSystemStatusOptions
}

export function createSystemStatusGetHandler(deps?: SystemStatusRouteDeps) {
  const getPayloadInstance = deps?.getPayloadInstance ?? (() => getPayload({ config }))

  return async function GET(request: Request): Promise<NextResponse> {
    try {
      const payload = await getPayloadInstance()
      const { user } = await payload.auth({ headers: request.headers })
      assertAdminSystemStatusAccess(user)

      const snapshot = await loadSystemStatusSnapshot(payload, deps?.loadOptions)

      return NextResponse.json(snapshot, {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, private',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    } catch (err) {
      if (err instanceof SystemStatusError) {
        return NextResponse.json(
          { error: err.message, code: err.code },
          { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } },
        )
      }
      return NextResponse.json(
        {
          error: 'Không thể tải tình trạng hệ thống lúc này. Vui lòng thử lại.',
          code: 'INTERNAL_ERROR',
        },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  }
}

export interface TelegramTestRouteDeps {
  getPayloadInstance?: () => Promise<Payload>
  fetchImpl?: typeof fetch
  token?: string
  chatId?: string
  now?: () => Date
}

export function createTelegramTestPostHandler(deps?: TelegramTestRouteDeps) {
  const getPayloadInstance = deps?.getPayloadInstance ?? (() => getPayload({ config }))

  return async function POST(request: Request): Promise<NextResponse> {
    try {
      const payload = await getPayloadInstance()
      const { user } = await payload.auth({ headers: request.headers })
      assertAdminSystemStatusAccess(user)

      const configured = isTelegramConfigured({
        token: deps?.token,
        chatId: deps?.chatId,
      })
      if (!configured) {
        return NextResponse.json(
          {
            ok: false,
            code: 'TELEGRAM_NOT_CONFIGURED',
            error:
              'Chưa cấu hình Telegram Bot (TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID) trên máy chủ.',
          },
          { status: 400, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      const now = deps?.now ? deps.now() : new Date()
      const limit = consumeTelegramTestRateLimit(now.getTime())
      if (!limit.allowed) {
        return NextResponse.json(
          {
            ok: false,
            code: 'RATE_LIMITED',
            error: `Chỉ được gửi tin thử tối đa 1 lần mỗi phút. Vui lòng thử lại sau ${limit.retryAfterSeconds} giây.`,
            retryAfterSeconds: limit.retryAfterSeconds,
          },
          {
            status: 429,
            headers: {
              'Cache-Control': 'no-store',
              'Retry-After': String(limit.retryAfterSeconds),
            },
          },
        )
      }

      let siteName: string | null = null
      try {
        const settings = await payload.findGlobal({
          slug: 'site-settings',
          depth: 0,
          overrideAccess: true,
        })
        siteName = settings.siteName
      } catch {
        // Fallback to default brand name
      }

      const result = await sendTelegramTestMessage({
        token: deps?.token,
        chatId: deps?.chatId,
        siteName,
        fetchImpl: deps?.fetchImpl,
        now,
      })

      if (!result.ok) {
        return NextResponse.json(
          {
            ok: false,
            code: 'TELEGRAM_SEND_FAILED',
            error:
              'Không gửi được tin thử tới nhóm Telegram. Kiểm tra lại bot đã vào nhóm và mã nhóm còn chính xác.',
            reason: result.reason ?? 'unknown_error',
          },
          { status: 502, headers: { 'Cache-Control': 'no-store' } },
        )
      }

      return NextResponse.json(
        {
          ok: true,
          sentAt: toUtcIso(now),
          sentAtVn: formatVnDateTime(now),
          message: 'Đã gửi tin nhắn kiểm tra tới nhóm Telegram thành công.',
        },
        {
          status: 200,
          headers: {
            'Cache-Control': 'no-store, private',
            'X-Content-Type-Options': 'nosniff',
          },
        },
      )
    } catch (err) {
      if (err instanceof SystemStatusError) {
        return NextResponse.json(
          { ok: false, error: err.message, code: err.code },
          { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } },
        )
      }
      return NextResponse.json(
        {
          ok: false,
          error: 'Không thể gửi tin thử Telegram lúc này. Vui lòng thử lại.',
          code: 'INTERNAL_ERROR',
        },
        { status: 500, headers: { 'Cache-Control': 'no-store' } },
      )
    }
  }
}
