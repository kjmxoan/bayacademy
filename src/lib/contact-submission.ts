import { NextResponse } from 'next/server'
import { getPayload, type Payload } from 'payload'

import {
  type ContactRequestFieldName,
  type ContactSubmissionResult,
  publicContactRequestSchema,
  type PublicContactRequestInput,
} from '@/domain/contact'
import { formatMaskedPhoneForAudit } from '@/domain/privacy/types'
import {
  evaluateAntiSpamSignals,
  extractClientIp,
  GENERIC_ANTI_SPAM_MESSAGE,
  IP_RATE_LIMIT_MAX,
  IP_RATE_LIMIT_WINDOW_MS,
  SlidingWindowRateLimiter,
} from '@/domain/registration'
import {
  type NotifyRegistrationTelegramOptions,
  scheduleContactRequestTelegramNotification,
} from '@/lib/notify/telegram'
import { toUtcIso } from '@/lib/time'
import config from '@/payload.config'

const defaultContactIpRateLimiter = new SlidingWindowRateLimiter({
  maxRequests: IP_RATE_LIMIT_MAX,
  windowMs: IP_RATE_LIMIT_WINDOW_MS,
})

const CONTACT_SUCCESS_MESSAGE =
  'Chúng tôi đã tiếp nhận yêu cầu của bạn và sẽ phản hồi trong giờ làm việc.'
const COMPLAINT_SUCCESS_MESSAGE =
  'Chúng tôi đã tiếp nhận phản ánh/khiếu nại của bạn. Bộ phận chăm sóc học viên sẽ liên hệ xử lý sớm nhất.'

export function resetContactIpRateLimiter(): void {
  defaultContactIpRateLimiter.reset()
}

function extractContactFieldErrors(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
): Partial<Record<ContactRequestFieldName, string>> {
  const fieldErrors: Partial<Record<ContactRequestFieldName, string>> = {}
  const allowedFields = new Set<ContactRequestFieldName>([
    'type',
    'fullName',
    'phone',
    'email',
    'subject',
    'message',
    'relatedRegistrationCode',
    'consentConfirmed',
  ])

  for (const issue of issues) {
    const firstKey = issue.path[0]
    if (typeof firstKey === 'string' && allowedFields.has(firstKey as ContactRequestFieldName)) {
      const fieldKey = firstKey as ContactRequestFieldName
      if (!fieldErrors[fieldKey]) {
        fieldErrors[fieldKey] = issue.message
      }
    }
  }

  return fieldErrors
}

/**
 * Server-authoritative submission core for `POST /api/contact-requests` (UI-06):
 * - Enforces IP sliding-window rate limit, honeypot + minimum fill time anti-spam,
 *   Zod validation & VN phone normalization, and mandatory consent.
 * - Uses scoped `overrideAccess: true` strictly inside this handler (anonymous REST/GraphQL
 *   access to `contact-requests` stays completely blocked).
 * - Triggers non-blocking Telegram notification with masked phone (`09xx xxx 683`) only;
 *   Telegram failures never break persistence.
 */
export async function submitContactRequestCore(params: {
  payload: Payload
  input: PublicContactRequestInput
  clientIp: string
  now?: Date
  ipRateLimiter?: SlidingWindowRateLimiter
  telegramOptions?: NotifyRegistrationTelegramOptions
}): Promise<ContactSubmissionResult> {
  const { payload, input, clientIp } = params
  const now = params.now ?? new Date()
  const nowMs = now.getTime()
  const ipLimiter = params.ipRateLimiter ?? defaultContactIpRateLimiter

  // 1. Pre-check IP rate limit
  if (!ipLimiter.check(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 2. Anti-spam checks: honeypot + minimum 3-second fill time
  const antiSpam = evaluateAntiSpamSignals({
    honeypot: input.honeypot,
    startedAt: input.startedAt,
    nowMs,
  })
  if (!antiSpam.ok) {
    ipLimiter.consume(clientIp, nowMs)
    return { ok: false, statusCode: 400, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 3. Full server-side Zod validation & VN phone normalization
  const parsedResult = publicContactRequestSchema.safeParse(input)
  if (!parsedResult.success) {
    const fieldErrors = extractContactFieldErrors(parsedResult.error.issues)
    const firstMessage =
      parsedResult.error.issues[0]?.message ?? 'Vui lòng kiểm tra lại thông tin đã nhập.'
    return {
      ok: false,
      statusCode: 400,
      error: firstMessage,
      fieldErrors,
    }
  }

  const parsed = parsedResult.data

  // 4. Consume IP sliding-window quota
  if (!ipLimiter.consume(clientIp, nowMs).allowed) {
    return { ok: false, statusCode: 429, error: GENERIC_ANTI_SPAM_MESSAGE }
  }

  // 5. Persist record via scoped overrideAccess
  const consentAt = toUtcIso(now)
  const created = await payload.create({
    collection: 'contact-requests',
    data: {
      type: parsed.type,
      status: 'new',
      fullName: parsed.fullName,
      phone: parsed.phone,
      ...(parsed.email ? { email: parsed.email } : {}),
      subject: parsed.subject,
      message: parsed.message,
      ...(parsed.relatedRegistrationCode
        ? { relatedRegistrationCode: parsed.relatedRegistrationCode }
        : {}),
      consentConfirmed: true,
      consentAt,
      source: 'web',
      ...(parsed.utm ? { utm: parsed.utm } : {}),
    } as never,
    overrideAccess: true,
  })

  // 6. Schedule non-blocking Telegram notification with masked phone ONLY
  try {
    const siteSettings = await payload
      .findGlobal({
        slug: 'site-settings',
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => null)

    scheduleContactRequestTelegramNotification(
      {
        contactRequestId: created.id,
        code: created.code,
        type: parsed.type,
        maskedPhone: formatMaskedPhoneForAudit(parsed.phone),
        subject: parsed.subject,
        relatedRegistrationCode: parsed.relatedRegistrationCode ?? null,
        siteName: siteSettings?.siteName ?? null,
      },
      params.telegramOptions,
    )
  } catch {
    // Notification errors must never disrupt successful persistence
  }

  // 7. Return non-PII confirmation payload
  return {
    ok: true,
    statusCode: 201,
    code: created.code,
    type: parsed.type,
    message: parsed.type === 'complaint' ? COMPLAINT_SUCCESS_MESSAGE : CONTACT_SUCCESS_MESSAGE,
  }
}

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Robots-Tag': 'noindex, nofollow',
} as const

export async function handleContactRequestPost(
  request: Request,
  options?: {
    payload?: Payload
    ipRateLimiter?: SlidingWindowRateLimiter
    telegramOptions?: NotifyRegistrationTelegramOptions
    now?: Date
  },
): Promise<Response> {
  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return NextResponse.json(
      { ok: false, error: 'Dữ liệu gửi lên không hợp lệ.' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  try {
    const payload = options?.payload ?? (await getPayload({ config }))
    const clientIp = extractClientIp(request.headers)
    const result = await submitContactRequestCore({
      payload,
      input: rawBody as PublicContactRequestInput,
      clientIp,
      now: options?.now,
      ipRateLimiter: options?.ipRateLimiter,
      telegramOptions: options?.telegramOptions,
    })

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          ...(result.fieldErrors ? { fieldErrors: result.fieldErrors } : {}),
        },
        { status: result.statusCode, headers: NO_STORE_HEADERS },
      )
    }

    return NextResponse.json(
      {
        ok: true,
        code: result.code,
        type: result.type,
        message: result.message,
      },
      { status: 201, headers: NO_STORE_HEADERS },
    )
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error:
          'Hệ thống đang tạm gián đoạn. Vui lòng thử lại sau ít phút hoặc liên hệ qua Hotline/Zalo.',
      },
      { status: 500, headers: NO_STORE_HEADERS },
    )
  }
}
