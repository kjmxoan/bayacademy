import type { Metadata } from 'next'
import localFont from 'next/font/local'
import React from 'react'

import { FloatingContacts, SiteFooter, SiteHeader } from '@/components/layout'
import { JsonLd } from '@/components/seo/JsonLd'
import { resolveFaviconMetadata } from '@/lib/branding'
import { buildOrganizationJsonLd } from '@/lib/jsonld'
import { getPublicSiteUrl, resolveOgImage } from '@/lib/seo'
import { resolvePublicRobotsMetadata } from '@/lib/site-env'
import { loadSiteLayoutProps } from '@/lib/site-layout'
import { loadSiteSeoSettings } from '@/lib/site-seo'

import './styles.css'

// Self-hosted Be Vietnam Pro (SIL OFL 1.1) — 2 ultra-compact merged Latin+Vietnamese woff2 files
// (~39 KB total vs 12 Google Fonts subset files ~103 KB) with preload + swap for zero CLS.
const beVietnamPro = localFont({
  src: [
    {
      path: './fonts/be-vietnam-pro-400.woff2',
      weight: '400',
      style: 'normal',
    },
    {
      path: './fonts/be-vietnam-pro-700.woff2',
      weight: '700',
      style: 'normal',
    },
  ],
  display: 'swap',
  preload: true,
  fallback: ['system-ui', '-apple-system', 'sans-serif'],
  variable: '--font-be-vietnam-pro',
})

export async function generateMetadata(): Promise<Metadata> {
  const siteSeo = await loadSiteSeoSettings()
  const siteUrl = getPublicSiteUrl()
  const robots = resolvePublicRobotsMetadata()
  const defaultOgImage = resolveOgImage({
    defaultOgImage: siteSeo.defaultOgImage,
    fallbackAlt: siteSeo.siteName,
    siteUrl,
  })

  const favicon = resolveFaviconMetadata(
    siteSeo.favicon
      ? {
          ...siteSeo.favicon,
          mimeType: siteSeo.favicon.mimeType ?? null,
        }
      : null,
  )

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: siteSeo.siteName,
      template: `%s | ${siteSeo.siteName}`,
    },
    description: siteSeo.defaultDescription,
    ...(robots ? { robots } : {}),
    icons: {
      icon: [{ url: favicon.url, type: favicon.type }],
      apple: [{ url: favicon.url }],
    },
    openGraph: {
      title: siteSeo.siteName,
      description: siteSeo.defaultDescription,
      siteName: siteSeo.siteName,
      type: 'website',
      locale: 'vi_VN',
      ...(defaultOgImage
        ? {
            images: [
              {
                url: defaultOgImage.url,
                width: defaultOgImage.width,
                height: defaultOgImage.height,
                alt: defaultOgImage.alt || siteSeo.siteName,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: defaultOgImage ? 'summary_large_image' : 'summary',
      title: siteSeo.siteName,
      description: siteSeo.defaultDescription,
      ...(defaultOgImage ? { images: [defaultOgImage.url] } : {}),
    },
  }
}

export default async function SiteLayout(props: { children: React.ReactNode }) {
  const { children } = props
  const [layoutProps, siteSeo] = await Promise.all([loadSiteLayoutProps(), loadSiteSeoSettings()])
  const organizationJsonLd = buildOrganizationJsonLd({ siteSeo })

  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} scroll-pb-[calc(5rem+env(safe-area-inset-bottom))] md:scroll-pb-0`}
    >
      <body className="flex min-h-screen flex-col bg-bg pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-text antialiased md:pb-0">
        <JsonLd data={organizationJsonLd} />
        <SiteHeader {...layoutProps.header} />
        <main className="flex-1">{children}</main>
        <SiteFooter {...layoutProps.footer} />
        <FloatingContacts {...layoutProps.floating} />
      </body>
    </html>
  )
}
