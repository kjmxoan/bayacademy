import {
  REST_DELETE,
  REST_GET,
  REST_OPTIONS,
  REST_PATCH,
  REST_POST,
  REST_PUT,
} from '@payloadcms/next/routes'

import { handleContactRequestPost } from '@/lib/contact-submission'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

const CONTACT_REQUESTS_ROUTE_ARGS = {
  params: Promise.resolve({ slug: ['contact-requests'] }),
}

const payloadGet = REST_GET(config)
const payloadPost = REST_POST(config)
const payloadPatch = REST_PATCH(config)
const payloadDelete = REST_DELETE(config)
const payloadPut = REST_PUT(config)
const payloadOptions = REST_OPTIONS(config)

/**
 * Public `POST /api/contact-requests` JSON endpoint (UI-06).
 * - JSON submissions go through `handleContactRequestPost` (Zod, IP rate limit, anti-spam, consent, masked Telegram).
 * - Multipart form submissions (Payload Admin UI create view) delegate to Payload REST `REST_POST`,
 *   which strictly enforces `contactRequestAccess.create` (`isAdminOrConsultant`, rejecting guests with 403).
 * - All other HTTP verbs (`GET`, `PATCH`, `DELETE`, `PUT`, `OPTIONS`) delegate to Payload REST so
 *   Admin UI & staff API continue working seamlessly while anonymous guests are denied with 403.
 */
export async function POST(request: Request): Promise<Response> {
  const contentType = request.headers.get('content-type')?.toLowerCase() ?? ''
  if (contentType.includes('multipart/form-data')) {
    return payloadPost(request, CONTACT_REQUESTS_ROUTE_ARGS)
  }
  return handleContactRequestPost(request)
}

export async function GET(request: Request): Promise<Response> {
  return payloadGet(request, CONTACT_REQUESTS_ROUTE_ARGS)
}

export async function PATCH(request: Request): Promise<Response> {
  return payloadPatch(request, CONTACT_REQUESTS_ROUTE_ARGS)
}

export async function DELETE(request: Request): Promise<Response> {
  return payloadDelete(request, CONTACT_REQUESTS_ROUTE_ARGS)
}

export async function PUT(request: Request): Promise<Response> {
  return payloadPut(request, CONTACT_REQUESTS_ROUTE_ARGS)
}

export async function OPTIONS(request: Request): Promise<Response> {
  return payloadOptions(request, CONTACT_REQUESTS_ROUTE_ARGS)
}
