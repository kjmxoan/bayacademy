import type { NextRequest } from 'next/server'

import { handleSearchSuggestRequest } from '@/lib/search-suggest-handler'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  return handleSearchSuggestRequest({
    requestUrl: request.url,
    headers: request.headers,
  })
}
