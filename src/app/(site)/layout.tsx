import type { Metadata } from 'next'
import { Be_Vietnam_Pro } from 'next/font/google'
import { connection } from 'next/server'
import React from 'react'

import { FloatingContacts, SiteFooter, SiteHeader } from '@/components/layout'
import { JsonLd } from '@/components/seo/JsonLd'
import { buildOrganizationJsonLd } from '@/lib/jsonld'
import { getPublicSiteUrl, resolveOgImage } from '@/lib/seo'
import { loadSiteLayoutProps } from '@/lib/site-layout'
import { loadSiteSeoSettings } from '@/lib/site-seo'

import './styles.css'

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-be-vietnam-pro',
})

export async function generateMetadata(): Promise<Metadata> {
  await connection()
  const siteSeo = await loadSiteSeoSettings()
  const siteUrl = getPublicSiteUrl()
  const defaultOgImage = resolveOgImage({
    defaultOgImage: siteSeo.defaultOgImage,
    fallbackAlt: siteSeo.siteName,
    siteUrl,
  })

  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: siteSeo.siteName,
      template: `%s | ${siteSeo.siteName}`,
    },
    description: siteSeo.defaultDescription,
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
  await connection()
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
