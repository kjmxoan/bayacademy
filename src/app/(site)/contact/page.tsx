import type { Metadata } from 'next'
import React from 'react'

import { ContactPageClient } from '@/components/contact/ContactPageClient'
import { DetailHero } from '@/components/detail'
import { JsonLd } from '@/components/seo/JsonLd'
import { loadContactPageData, resolveInitialContactTab } from '@/lib/contact-page-data'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { buildPublicPageMetadata } from '@/lib/seo'

export async function generateMetadata(): Promise<Metadata> {
  const { siteSeo } = await loadContactPageData()
  return buildPublicPageMetadata({
    pageTitle: 'Liên hệ & Khiếu nại',
    summary:
      'Gửi yêu cầu liên hệ tư vấn khóa học hoặc phản ánh khiếu nại trực tuyến tới đội ngũ hỗ trợ BAY Academy.',
    pathname: '/contact/',
    siteSeo,
    ogType: 'website',
  })
}

export default async function ContactPage(props: {
  searchParams?: Promise<{ type?: string | string[]; tab?: string | string[] }>
}) {
  const [resolvedSearchParams, { companyInfo }] = await Promise.all([
    props.searchParams
      ? props.searchParams
      : Promise.resolve({} as { type?: string | string[]; tab?: string | string[] }),
    loadContactPageData(),
  ])

  const initialTab = resolveInitialContactTab(resolvedSearchParams)

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Liên hệ', path: '/contact/' },
  ])

  return (
    <>
      <JsonLd data={breadcrumbJsonLd} />

      <DetailHero
        backHref="/"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / LIÊN HỆ"
        title="Liên hệ & Khiếu nại"
        summary="Kết nối trực tiếp với đội ngũ tư vấn đào tạo hoặc gửi phản ánh dịch vụ để nhận mã theo dõi và phản hồi kịp thời."
      />

      <ContactPageClient initialTab={initialTab} companyInfo={companyInfo} />
    </>
  )
}
