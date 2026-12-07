import type { Metadata } from 'next'
import React from 'react'

import './styles.css'

export const metadata: Metadata = {
  title: 'BAY Academy',
  description: 'Hệ thống nền tảng BAY Academy 2.0 đang được khởi tạo.',
  openGraph: {
    title: 'BAY Academy',
    description: 'Hệ thống nền tảng BAY Academy 2.0 đang được khởi tạo.',
    type: 'website',
    locale: 'vi_VN',
  },
}

export default function SiteLayout(props: { children: React.ReactNode }) {
  const { children } = props

  return (
    <html lang="vi">
      <body>
        <main>{children}</main>
      </body>
    </html>
  )
}
