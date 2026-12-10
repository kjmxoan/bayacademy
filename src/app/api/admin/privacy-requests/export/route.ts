import config from '@payload-config'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'
import { z } from 'zod'

import {
  assertAdminPrivacyAccess,
  exportPrivacyDataByPhone,
  PrivacyRequestError,
} from '@/lib/privacy-requests'

const exportBodySchema = z.object({
  phone: z.string().trim().min(1, 'Vui lòng nhập số điện thoại cần xuất dữ liệu.').max(40),
  format: z.enum(['json', 'csv']),
  reason: z.string().trim().max(1000).optional(),
})

/**
 * BR-PRV-02 / E7-03: Admin-only POST download endpoint for exporting personal data (JSON or UTF-8 BOM CSV).
 * Phone numbers are passed strictly in the POST request body (never in URL/query params).
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    const payload = await getPayload({ config })
    const { user } = await payload.auth({ headers: request.headers })
    // Enforce admin-only access before reading or validating any body payload
    assertAdminPrivacyAccess(user)

    let rawBody: unknown
    try {
      rawBody = await request.json()
    } catch {
      return NextResponse.json(
        { error: 'Nội dung yêu cầu JSON không hợp lệ.', code: 'INVALID_BODY' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const parsed = exportBodySchema.safeParse(rawBody)
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? 'Thông tin xuất dữ liệu không hợp lệ.',
          code: 'INVALID_INPUT',
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const exported = await exportPrivacyDataByPhone(payload, {
      phone: parsed.data.phone,
      format: parsed.data.format,
      reason: parsed.data.reason,
      user,
    })

    return new NextResponse(exported.content, {
      status: 200,
      headers: {
        'Content-Type': exported.mimeType,
        'Content-Disposition': `attachment; filename="${exported.filename}"`,
        'Cache-Control': 'no-store, private',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (err) {
    if (err instanceof PrivacyRequestError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode, headers: { 'Cache-Control': 'no-store' } },
      )
    }
    return NextResponse.json(
      {
        error: 'Không thể xuất dữ liệu cá nhân lúc này. Vui lòng thử lại.',
        code: 'INTERNAL_ERROR',
      },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
