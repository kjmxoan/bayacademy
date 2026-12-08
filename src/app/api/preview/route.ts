import config from '@payload-config'
import { draftMode } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import { isValidSlug } from '@/lib/slug'

const PREVIEWABLE_COLLECTIONS = new Set(['courses'])

/**
 * Authenticated Admin Draft Preview entrypoint (E4-01).
 * Strictly requires an active staff session (`admin`, `editor`, or `consultant`) with read access
 * to the target document before enabling Next.js `draftMode()`.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const collection = request.nextUrl.searchParams.get('collection')?.trim() ?? ''
  const slug = request.nextUrl.searchParams.get('slug')?.trim() ?? ''

  if (!PREVIEWABLE_COLLECTIONS.has(collection) || !isValidSlug(slug)) {
    return NextResponse.json({ error: 'Tham số xem trước không hợp lệ.' }, { status: 400 })
  }

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })

  if (!isStaffUser(user)) {
    return NextResponse.json(
      { error: 'Bạn cần đăng nhập tài khoản quản trị để xem trước bản nháp.' },
      { status: 403 },
    )
  }

  const found = await payload.find({
    collection: 'courses',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    draft: true,
    user,
    overrideAccess: false,
  })

  if (found.docs.length === 0) {
    return NextResponse.json({ error: 'Không tìm thấy nội dung cần xem trước.' }, { status: 404 })
  }

  const draft = await draftMode()
  draft.enable()

  return NextResponse.redirect(new URL(`/courses/${encodeURIComponent(slug)}/`, request.url), {
    status: 307,
  })
}
