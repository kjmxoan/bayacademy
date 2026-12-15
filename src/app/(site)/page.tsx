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
import { JsonLd } from '@/components/seo/JsonLd'
import { type HomeRenderSection, loadHomePageData } from '@/lib/home-data'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteLayoutProps } from '@/lib/site-layout'
import { loadSiteSeoSettings } from '@/lib/site-seo'

// Runtime-rendered on origin (so Docker/CI `next build` without PostgreSQL or SITE_ENV never
// prerenders an empty fallback homepage), while backed by `unstable_cache` (tags + immediate
// `revalidatePublicCache`) and served to Cloudflare with short-term `Cache-Control` via `src/proxy.ts`.
export const revalidate = 60

export async function generateMetadata(): Promise<Metadata> {
  await connection()
  const [home, siteSeo] = await Promise.all([loadHomePageData(), loadSiteSeoSettings()])

  return buildPublicPageMetadata({
    pageTitle: home.hero?.title ?? null,
    summary: home.hero?.subtitle ?? null,
    pathname: '/',
    siteSeo,
    ogType: 'website',
    coverImage: home.hero?.poster
      ? {
          url: home.hero.poster.url,
          alt: home.hero.poster.alt || home.hero.title,
        }
      : null,
  })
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
      {homeData.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`home-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {homeData.hero ? <HeroBlock {...homeData.hero} /> : null}
      <TrustStrip {...layoutProps.trustStrip} />
      {homeData.sections.map((section) => renderSection(section))}
    </>
  )
}
