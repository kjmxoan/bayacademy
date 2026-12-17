import type { Metadata } from 'next'
import Image from 'next/image'
import React from 'react'

import { ListingPage } from '@/components/listing'
import { RichText } from '@/components/ui'
import { loadAboutPageData } from '@/lib/about-data'
import { buildListingCanonicalUrl, shouldNoindexListingPage } from '@/lib/listing-query'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateMetadata(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}): Promise<Metadata> {
  const searchParams = await props.searchParams
  const [data, siteSeo] = await Promise.all([
    loadAboutPageData(searchParams),
    loadSiteSeoSettings(),
  ])

  const pageTitle = data.introPage?.title || 'Về BAY'
  const canonicalUrl = buildListingCanonicalUrl({
    pathname: '/about/',
    term: null,
    page: data.team.pagination.currentPage,
  })
  const noindex = shouldNoindexListingPage({
    searchParams,
    validTermSlug: null,
  })

  return buildPublicPageMetadata({
    pageTitle,
    metaTitle: data.introPage?.metaTitle,
    metaDescription: data.introPage?.metaDescription,
    summary: data.introPage?.summary,
    metaImage: data.introPage?.metaImage,
    pathname: '/about/',
    canonicalUrl,
    siteSeo,
    ogType: 'website',
    noindex,
    nofollow: false,
  })
}

export default async function AboutPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const searchParams = await props.searchParams
  const data = await loadAboutPageData(searchParams)
  const { introPage, team, siteName } = data

  const introSection = introPage ? (
    <article
      data-testid="about-intro-section"
      className="bay-home-card p-6 sm:p-8 lg:p-10"
    >
      <p className="bay-mono-tag uppercase">Giới thiệu</p>
      <h2 className="mt-2 font-heading text-2xl font-bold leading-snug text-text sm:text-3xl">
        {introPage.title}
      </h2>
      {introPage.summary ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-muted">{introPage.summary}</p>
      ) : null}
      {introPage.body ? (
        <div data-testid="about-intro-body" className="mt-6 border-t border-border pt-6">
          <RichText content={introPage.body} />
        </div>
      ) : null}
    </article>
  ) : null

  return (
    <ListingPage
      eyebrow="Về BAY"
      title={introPage?.title || `Về ${siteName}`}
      description={
        introPage?.summary ||
        `Đội ngũ giảng viên, phi công và chuyên gia đồng hành tại ${siteName}.`
      }
      breadcrumbs={[{ label: 'Trang chủ', href: '/' }, { label: 'Về BAY' }]}
      introSection={introSection}
      contentHeading={`Đội ngũ ${siteName}`}
      filter={{
        action: '/about/',
        query: team.activeQuery,
        searchLabel: 'Tìm thành viên',
        searchPlaceholder: 'Tìm theo tên hoặc vai trò...',
        submitLabel: 'Tìm kiếm',
        clearLabel: 'Xóa lọc',
        clearHref: '/about/',
        hasActiveFilters: team.hasActiveFilters,
        resultCountLabel: `${team.totalItems} thành viên`,
        resultCountTestId: 'about-team-count',
      }}
      isEmpty={team.items.length === 0}
      emptyTestId="about-empty-state"
      emptyTitle={
        team.hasActiveFilters
          ? 'Không tìm thấy thành viên phù hợp với từ khóa.'
          : 'Danh sách đội ngũ đang được cập nhật.'
      }
      emptyDescription={
        team.hasActiveFilters
          ? 'Vui lòng thử từ khóa khác hoặc xóa lọc để xem toàn bộ đội ngũ.'
          : 'Thông tin giảng viên và chuyên gia sẽ hiển thị ngay khi được xuất bản.'
      }
      emptyClearHref={team.hasActiveFilters ? '/about/' : null}
      emptyClearLabel="Xóa lọc"
      pagination={team.pagination}
      renderGrid={
        <div
          data-testid="about-team-grid"
          className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
        >
          {team.items.map((person, index) => (
            <article
              key={person.id}
              data-testid="about-person-card"
              className="bay-home-card flex flex-col overflow-hidden"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-surface">
                {person.avatar ? (
                  <Image
                    src={person.avatar.url}
                    alt={person.avatar.alt || person.name}
                    fill
                    loading={index === 0 ? 'eager' : undefined}
                    fetchPriority={index === 0 ? 'high' : undefined}
                    sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover object-top"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="grid h-full w-full place-items-center bg-surface text-text"
                  >
                    <span className="font-heading text-4xl font-bold tracking-wider">
                      {person.initials}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col gap-2.5 p-5">
                {person.kindLabels.length > 0 ? (
                  <p className="bay-mono-tag uppercase">{person.kindLabels.join(' · ')}</p>
                ) : null}

                <h3 className="font-heading text-xl font-bold leading-snug text-text">
                  {person.name}
                </h3>

                {person.roleTitle ? (
                  <p className="text-sm font-semibold text-text">{person.roleTitle}</p>
                ) : null}

                {person.bioExcerpt ? (
                  <p className="mt-1 line-clamp-3 text-sm leading-relaxed text-muted">
                    {person.bioExcerpt}
                  </p>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      }
    />
  )
}
