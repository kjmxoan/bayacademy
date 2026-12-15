import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload, type Payload } from 'payload'
import { z } from 'zod'

import { verifySameOriginRequest } from '@/lib/same-origin'
import {
  assertAdminStarterContentAccess,
  executeStarterContentSeed,
  type ExecuteStarterContentOptions,
  StarterContentError,
} from '@/lib/starter-content'

const StarterContentRequestSchema = z
  .object({
    dryRun: z.boolean().optional(),
  })
  .strict()

export interface StarterContentRouteDeps {
  getPayloadInstance?: () => Promise<Payload>
  now?: () => Date
  env?: Record<string, string | undefined>
  beforeCommit?: ExecuteStarterContentOptions['beforeCommit']
}

async function parseOptionalJsonBody(request: Request): Promise<{ dryRun: boolean }> {
  const rawText = await request.text()
  if (!rawText || rawText.trim().length === 0) {
    return { dryRun: false }
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    throw new StarterContentError('INVALID_BODY', 'Dữ liệu gửi lên không đúng định dạng JSON.', 400)
  }

  const validated = StarterContentRequestSchema.safeParse(parsedJson)
  if (!validated.success) {
    throw new StarterContentError(
      'INVALID_BODY',
      'Tham số yêu cầu không hợp lệ (chỉ chấp nhận { "dryRun": true | false }).',
      400,
    )
  }

  return { dryRun: validated.data.dryRun === true }
}

export function createStarterContentPostHandler(deps?: StarterContentRouteDeps) {
  const getPayloadInstance = deps?.getPayloadInstance ?? (() => getPayload({ config }))

  return async function POST(request: Request): Promise<NextResponse> {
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
            headers: {
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        )
      }

      const payload = await getPayloadInstance()
      const { user } = await payload.auth({ headers: request.headers })
      assertAdminStarterContentAccess(user)

      const { dryRun } = await parseOptionalJsonBody(request)
      const result = await executeStarterContentSeed(payload, {
        actor: user,
        dryRun,
        now: deps?.now ? deps.now() : undefined,
        beforeCommit: deps?.beforeCommit,
      })

      return NextResponse.json(result, {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, private',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    } catch (err) {
      if (err instanceof StarterContentError) {
        return NextResponse.json(
          {
            ok: false,
            code: err.code,
            error: err.message,
            ...(err.existingCounts ? { existingCounts: err.existingCounts } : {}),
          },
          {
            status: err.statusCode,
            headers: {
              'Cache-Control': 'no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          },
        )
      }

      return NextResponse.json(
        {
          ok: false,
          code: 'SEED_FAILED',
          error: 'Không thể xử lý yêu cầu nạp nội dung khởi tạo lúc này. Vui lòng thử lại.',
        },
        {
          status: 500,
          headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
          },
        },
      )
    }
  }
}
