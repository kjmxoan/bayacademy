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

// Self-hosted Oswald (SIL OFL 1.1) via next/font/local — variable Latin + Vietnamese subsets
// (~27.6 KB total) used exclusively for the uppercase navigation bar (UI-01).
const oswaldLatin = localFont({
  src: './fonts/oswald-latin-wght.woff2',
  weight: '200 700',
  style: 'normal',
  display: 'swap',
  preload: true,
  fallback: ['Helvetica Neue', 'Arial', 'sans-serif'],
  variable: '--font-oswald-latin',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
    },
  ],
})

const oswaldVietnamese = localFont({
  src: './fonts/oswald-vietnamese-wght.woff2',
  weight: '200 700',
  style: 'normal',
  display: 'swap',
  preload: true,
  fallback: ['Helvetica Neue', 'Arial', 'sans-serif'],
  variable: '--font-oswald-vi',
  declarations: [
    {
      prop: 'unicode-range',
      value:
        'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB',
    },
  ],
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
    <html lang="vi" className={`${oswaldLatin.variable} ${oswaldVietnamese.variable}`}>
      <body className="flex min-h-screen flex-col bg-bg font-sans text-text antialiased">
        <JsonLd data={organizationJsonLd} />
        <SiteHeader {...layoutProps.header} />
        <main className="flex-1 pt-[72px]">{children}</main>
        <SiteFooter {...layoutProps.footer} />
        <FloatingContacts {...layoutProps.floating} />
      </body>
    </html>
  )
}
