import type { Metadata } from 'next'
import React from 'react'

import { type ListingBreadcrumbItem, ListingPage } from '@/components/listing'
import { loadCommunityListData } from '@/lib/community-data'
import { COMMUNITY_TERM_OPTIONS } from '@/lib/community-props'
import { buildListingCanonicalUrl, shouldNoindexListingPage } from '@/lib/listing-query'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const searchParams = await props.searchParams
  const [data, siteSeo] = await Promise.all([
    loadCommunityListData(searchParams),
    loadSiteSeoSettings(),
  ])

  const pageTitle = data.activeTermLabel ? `Cộng đồng — ${data.activeTermLabel}` : 'Cộng đồng'
  const summary = data.activeTermLabel
    ? `Tổng hợp nội dung nhóm ${data.activeTermLabel} mới nhất từ cộng đồng học viên và phi công tại ${siteSeo.siteName}.`
    : `Kiến thức bay UAV, câu chuyện học viên và các dự án bay thực tế từ cộng đồng ${siteSeo.siteName}.`

  const canonicalUrl = buildListingCanonicalUrl({
    pathname: '/community/',
    term: data.activeTermSlug,
    page: data.pagination.currentPage,
  })
  const noindex = shouldNoindexListingPage({
    searchParams,
    validTermSlug: data.activeTermSlug,
  })

  return buildPublicPageMetadata({
    pageTitle,
    summary,
    pathname: '/community/',
    canonicalUrl,
    siteSeo,
    ogType: 'website',
    noindex,
    nofollow: false,
  })
}

export default async function CommunityPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadCommunityListData(searchParams)

  const breadcrumbs: ListingBreadcrumbItem[] = [
    { label: 'Trang chủ', href: '/' },
    data.activeTermLabel ? { label: 'Cộng đồng', href: '/community/' } : { label: 'Cộng đồng' },
    ...(data.activeTermLabel ? [{ label: data.activeTermLabel }] : []),
  ]

  return (
    <ListingPage
      eyebrow="Cộng đồng"
      title={data.activeTermLabel ? `Cộng đồng — ${data.activeTermLabel}` : 'Cộng đồng BAY'}
      description={`Tổng hợp kiến thức bay, câu chuyện học viên và dự án thực chiến mới nhất tại ${data.siteName}.`}
      breadcrumbs={breadcrumbs}
      filter={{
        action: '/community/',
        query: data.activeQuery,
        term: data.activeTermSlug,
        categories: COMMUNITY_TERM_OPTIONS,
        categoryLabel: 'Phân loại',
        categoryAllLabel: 'Tất cả phân loại',
        searchLabel: 'Tìm kiếm',
        searchPlaceholder: 'Tìm bài viết, câu chuyện, dự án...',
        submitLabel: 'Tìm kiếm',
        clearLabel: 'Xóa lọc',
        clearHref: '/community/',
        hasActiveFilters: data.hasActiveFilters,
        resultCountLabel: `${data.totalItems} mục`,
        resultCountTestId: 'community-result-count',
      }}
      items={data.items}
      gridTestId="community-grid"
      emptyTestId="community-empty-state"
      emptyTitle="Chưa có nội dung cộng đồng phù hợp."
      emptyDescription="Thử từ khóa khác hoặc xóa bộ lọc để xem toàn bộ kiến thức, câu chuyện và dự án."
      emptyClearHref="/community/"
      emptyClearLabel="Xóa lọc"
      pagination={data.pagination}
    />
  )
}
