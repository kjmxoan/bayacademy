/* Đã tuỳ biến cho UX-03 (favicon động), kiểm tra lại khi nâng cấp Payload */
import config from '@payload-config'
import { generatePageMetadata, RootPage } from '@payloadcms/next/views'
import type { Metadata } from 'next'

import { resolveFaviconMetadata } from '@/lib/branding'
import { loadSiteSeoSettings } from '@/lib/site-seo'

import { importMap } from '../importMap'

type Args = {
  params: Promise<{
    segments: string[]
  }>
  searchParams: Promise<{
    [key: string]: string | string[]
  }>
}

export const generateMetadata = async ({ params, searchParams }: Args): Promise<Metadata> => {
  const [baseMeta, siteSeo] = await Promise.all([
    generatePageMetadata({ config, params, searchParams }),
    loadSiteSeoSettings(),
  ])
  const favicon = resolveFaviconMetadata(
    siteSeo.favicon
      ? {
          ...siteSeo.favicon,
          mimeType: siteSeo.favicon.mimeType ?? null,
        }
      : null,
  )

  return {
    ...baseMeta,
    icons: {
      icon: [{ url: favicon.url, type: favicon.type }],
      apple: [{ url: favicon.url }],
    },
  }
}

const Page = ({ params, searchParams }: Args) =>
  RootPage({ config, params, searchParams, importMap })

export default Page
