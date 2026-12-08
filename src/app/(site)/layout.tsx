import type { Metadata } from 'next'
import { Be_Vietnam_Pro } from 'next/font/google'
import { connection } from 'next/server'
import React from 'react'

import { FloatingContacts, SiteFooter, SiteHeader } from '@/components/layout'
import { loadSiteLayoutProps } from '@/lib/site-layout'

import './styles.css'

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-be-vietnam-pro',
})

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || 'https://bayacademy.com.vn'

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: 'BAY Academy',
  description: 'Học viện đào tạo bay thực chiến tại Việt Nam.',
  openGraph: {
    title: 'BAY Academy',
    description: 'Học viện đào tạo bay thực chiến tại Việt Nam.',
    type: 'website',
    locale: 'vi_VN',
  },
}

export default async function SiteLayout(props: { children: React.ReactNode }) {
  const { children } = props
  await connection()
  const layoutProps = await loadSiteLayoutProps()

  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="flex min-h-screen flex-col bg-bg font-sans text-text antialiased">
        <SiteHeader {...layoutProps.header} />
        <main className="flex-1">{children}</main>
        <SiteFooter {...layoutProps.footer} />
        <FloatingContacts {...layoutProps.floating} />
      </body>
    </html>
  )
}
