import config from '@payload-config'
import { draftMode } from 'next/headers'
import { type NextRequest, NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { isStaffUser } from '@/access'
import { buildPreviewDestinationPath, isPreviewableCollection } from '@/lib/preview'
import { NO_STORE_CACHE_CONTROL } from '@/lib/public-cache-headers'
import { isValidSlug } from '@/lib/slug'

export const dynamic = 'force-dynamic'

const NO_STORE_HEADERS = {
  'Cache-Control': NO_STORE_CACHE_CONTROL,
} as const

/**
 * Authenticated Admin Draft Preview entrypoint (E4-01 / E4-06).
 * Strictly requires an active staff session (`admin`, `editor`, or `consultant`) with read access
 * to the target document (`courses`, `posts`, `pages`, `services`) before enabling `draftMode()`.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const collection = request.nextUrl.searchParams.get('collection')?.trim() ?? ''
  const slug = request.nextUrl.searchParams.get('slug')?.trim() ?? ''

  if (!isPreviewableCollection(collection) || !isValidSlug(slug)) {
    return NextResponse.json(
      { error: 'Tham số xem trước không hợp lệ.' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const payload = await getPayload({ config })
  const { user } = await payload.auth({ headers: request.headers })

  if (!isStaffUser(user)) {
    return NextResponse.json(
      { error: 'Bạn cần đăng nhập tài khoản quản trị để xem trước bản nháp.' },
      { status: 403, headers: NO_STORE_HEADERS },
    )
  }

  const found = await payload.find({
    collection,
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    draft: true,
    user,
    overrideAccess: false,
  })

  if (found.docs.length === 0) {
    return NextResponse.json(
      { error: 'Không tìm thấy nội dung cần xem trước.' },
      { status: 404, headers: NO_STORE_HEADERS },
    )
  }

  const draft = await draftMode()
  draft.enable()

  const destinationPath = buildPreviewDestinationPath(collection, slug)
  return NextResponse.redirect(new URL(destinationPath, request.url), {
    status: 307,
    headers: NO_STORE_HEADERS,
  })
}
