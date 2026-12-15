import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload, type Payload } from 'payload'
import { z } from 'zod'

import {
  ClassCompletionError,
  completeFinishedClass,
  type TransitionRegistrationFn,
} from '@/lib/class-progress'
import { verifySameOriginRequest } from '@/lib/same-origin'

const CompleteClassRequestSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .strict()

export interface ClassCompleteRouteDeps {
  getPayloadInstance?: () => Promise<Payload>
  now?: () => Date
  env?: Record<string, string | undefined>
  transitionFn?: TransitionRegistrationFn
}

async function parseOptionalReasonBody(request: Request): Promise<{ reason?: string }> {
  const rawText = await request.text()
  if (!rawText || rawText.trim().length === 0) {
    return {}
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    throw new ClassCompletionError(
      'INVALID_BODY',
      'Dữ liệu gửi lên không đúng định dạng JSON.',
      400,
    )
  }

  const validated = CompleteClassRequestSchema.safeParse(parsedJson)
  if (!validated.success) {
    throw new ClassCompletionError(
      'INVALID_BODY',
      'Tham số yêu cầu không hợp lệ (chỉ chấp nhận { "reason"?: string } tối đa 500 ký tự).',
      400,
    )
  }

  return { reason: validated.data.reason }
}

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, private',
  'X-Content-Type-Options': 'nosniff',
} as const

export function createClassCompletePostHandler(deps?: ClassCompleteRouteDeps) {
  const getPayloadInstance = deps?.getPayloadInstance ?? (() => getPayload({ config }))

  return async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
  ): Promise<NextResponse> {
    try {
      const originCheck = verifySameOriginRequest(request, deps?.env)
      if (!originCheck.ok) {
        return NextResponse.json(
          {
            ok: false,
            code: 'CSRF_FORBIDDEN',
            error: 'Yêu cầu bị từ chối vì không cùng nguồn gốc (bảo vệ CSRF).',
          },
          {
            status: 403,
            headers: NO_STORE_HEADERS,
          },
        )
      }

      const { id } = await context.params
      const payload = await getPayloadInstance()
      const { user } = await payload.auth({ headers: request.headers })
      const { reason } = await parseOptionalReasonBody(request)

      const result = await completeFinishedClass(payload, {
        classId: id,
        actor: user,
        reason,
        now: deps?.now ? deps.now() : undefined,
        transitionFn: deps?.transitionFn,
      })

      return NextResponse.json(result, {
        status: 200,
        headers: NO_STORE_HEADERS,
      })
    } catch (err) {
      if (err instanceof ClassCompletionError) {
        return NextResponse.json(
          {
            ok: false,
            code: err.code,
            error: err.message,
          },
          {
            status: err.statusCode,
            headers: NO_STORE_HEADERS,
          },
        )
      }

      return NextResponse.json(
        {
          ok: false,
          code: 'COMPLETE_FAILED',
          error: 'Không thể chốt hoàn thành lớp học lúc này. Vui lòng thử lại.',
        },
        {
          status: 500,
          headers: NO_STORE_HEADERS,
        },
      )
    }
  }
}
