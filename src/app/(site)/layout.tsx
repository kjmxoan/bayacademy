import type { Metadata } from 'next'
import { Be_Vietnam_Pro, Chakra_Petch, JetBrains_Mono } from 'next/font/google'
import React from 'react'

import {
  BayWorldHomepointToast,
  BayWorldProvider,
  FlightViewTransition,
  FloatingCluster,
  SiteFooter,
  SiteHeader,
} from '@/components/layout'
import { JsonLd } from '@/components/seo/JsonLd'
import { resolveFaviconMetadata } from '@/lib/branding'
import { buildOrganizationJsonLd } from '@/lib/jsonld'
import { getPublicSiteUrl, resolveOgImage } from '@/lib/seo'
import { resolvePublicRobotsMetadata } from '@/lib/site-env'
import { loadSiteLayoutProps } from '@/lib/site-layout'
import { loadSiteSeoSettings } from '@/lib/site-seo'

import './styles.css'

// Self-hosted at build time by next/font/google with full Vietnamese diacritics support (UI-01: BAY Return Home).
// Disable eager font preload hints so mobile slow-4G prioritizes the SSR hero LCP image first;
// keep only essential Be Vietnam Pro weights (400/700) and single-weight JetBrains Mono (500, ~30 KB smaller
// than the full 100-800 variable file) to cut woff2 requests and font-swap reflow cycles while preserving all 3 fonts.
const chakraPetch = Chakra_Petch({
  subsets: ['latin', 'vietnamese'],
  weight: ['600', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-chakra-petch',
})

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '700'],
  display: 'swap',
  preload: false,
  variable: '--font-be-vietnam-pro',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'vietnamese'],
  weight: '500',
  display: 'swap',
  preload: false,
  variable: '--font-jetbrains-mono',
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
  const bayWorldEnabled = layoutProps.bayWorld.enabled === true

  return (
    <html
      lang="vi"
      className={`${chakraPetch.variable} ${beVietnamPro.variable} ${jetbrainsMono.variable}`}
    >
      <body className="flex min-h-screen flex-col bg-bg font-sans text-text antialiased">
        <JsonLd data={organizationJsonLd} />
        <FlightViewTransition />
        {bayWorldEnabled ? (
          <BayWorldProvider bayWorld={layoutProps.bayWorld} zones={layoutProps.zones}>
            <SiteHeader {...layoutProps.header} />
            <main className="site-main flex-1">{children}</main>
            <SiteFooter {...layoutProps.footer} />
            <FloatingCluster
              floating={layoutProps.floating}
              zones={layoutProps.zones}
              bayWorldEnabled
            />
            <BayWorldHomepointToast />
          </BayWorldProvider>
        ) : (
          <>
            <SiteHeader {...layoutProps.header} />
            <main className="site-main flex-1">{children}</main>
            <SiteFooter {...layoutProps.footer} />
            <FloatingCluster floating={layoutProps.floating} />
          </>
        )}
      </body>
    </html>
  )
}
