import type { Metadata } from 'next'
import { connection } from 'next/server'
import React from 'react'

import {
  CommunityBlock,
  CourseGridBlock,
  HeroBlock,
  HotTrendBlock,
  ProjectFeatureGridBlock,
  ScheduleListBlock,
  StudentStoriesBlock,
  WhyBayBlock,
} from '@/blocks'
import { TrustStrip } from '@/components/layout'
import { type HomeRenderSection, loadHomePageData } from '@/lib/home-data'
import { loadSiteLayoutProps } from '@/lib/site-layout'

export const revalidate = 300

export async function generateMetadata(): Promise<Metadata> {
  await connection()
  const home = await loadHomePageData()
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL ?? 'https://bayacademy.com.vn').replace(
    /\/+$/,
    '',
  )
  const title = home.hero?.title ? `${home.hero.title} | ${home.siteName}` : home.siteName
  const description =
    home.hero?.subtitle || `${home.siteName} — Học viện đào tạo bay thực chiến tại Việt Nam.`

  return {
    title,
    description,
    alternates: {
      canonical: `${siteUrl}/`,
    },
    openGraph: {
      title,
      description,
      url: `${siteUrl}/`,
      type: 'website',
      locale: 'vi_VN',
      ...(home.hero?.poster
        ? {
            images: [{ url: home.hero.poster.url, alt: home.hero.poster.alt || title }],
          }
        : {}),
    },
  }
}

function renderSection(section: HomeRenderSection): React.ReactNode {
  switch (section.kind) {
    case 'hot_trend':
      return <HotTrendBlock key={section.key} {...section.props} />
    case 'courses':
      return <CourseGridBlock key={section.key} {...section.props} />
    case 'schedule':
      return <ScheduleListBlock key={section.key} {...section.props} />
    case 'projects':
      return <ProjectFeatureGridBlock key={section.key} {...section.props} />
    case 'student_stories':
      return <StudentStoriesBlock key={section.key} {...section.props} />
    case 'why_bay':
      return <WhyBayBlock key={section.key} {...section.props} />
    case 'community':
      return <CommunityBlock key={section.key} {...section.props} />
    case 'hero':
      return <HeroBlock key={section.key} {...section.props} />
  }
}

export default async function HomePage() {
  await connection()
  const [layoutProps, homeData] = await Promise.all([loadSiteLayoutProps(), loadHomePageData()])

  return (
    <>
      {homeData.hero ? <HeroBlock {...homeData.hero} /> : null}
      <TrustStrip {...layoutProps.trustStrip} />
      {homeData.sections.map((section) => renderSection(section))}
    </>
  )
}
