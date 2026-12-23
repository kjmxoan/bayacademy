import type { Metadata } from 'next'
import { connection } from 'next/server'
import React from 'react'

import {
  CampaignBlock,
  ClosingCtaBand,
  CommunityBlock,
  CourseGridBlock,
  ExploreBlock,
  HeroBlock,
  HotTrendBlock,
  ProjectFeatureGridBlock,
  ProofBlock,
  ScheduleListBlock,
  StudentStoriesBlock,
  WhyBayBlock,
} from '@/blocks'
import { TrustStrip } from '@/components/layout'
import { JsonLd } from '@/components/seo/JsonLd'
import type { BayWorldZone } from '@/lib/bay-world'
import { type HomeRenderSection, loadHomePageData } from '@/lib/home-data'
import {
  assignHomepageSectionThemes,
  type HomepageSectionThemeInput,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'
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

function renderSection(
  section: HomeRenderSection,
  surfaceTone: HomepageSurfaceTone,
  deferOffscreen: boolean,
  bayWorld: { enabled: boolean; zones: readonly BayWorldZone[] },
): React.ReactNode {
  switch (section.kind) {
    case 'campaign':
      return <CampaignBlock key={section.key} {...section.props} deferOffscreen={deferOffscreen} />
    case 'hot_trend':
      return (
        <HotTrendBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'courses':
      return (
        <CourseGridBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'explore':
      return (
        <ExploreBlock
          key={section.key}
          {...section.props}
          bayWorldEnabled={bayWorld.enabled}
          zones={bayWorld.zones}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'schedule':
      return (
        <ScheduleListBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'projects':
      return (
        <ProjectFeatureGridBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'student_stories':
      return (
        <StudentStoriesBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'proof':
      return (
        <ProofBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'why_bay':
      return (
        <WhyBayBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'community':
      return (
        <CommunityBlock
          key={section.key}
          {...section.props}
          surfaceTone={surfaceTone}
          deferOffscreen={deferOffscreen}
        />
      )
    case 'hero':
      return <HeroBlock key={section.key} {...section.props} />
  }
}

export default async function HomePage() {
  await connection()
  const [layoutProps, homeData] = await Promise.all([loadSiteLayoutProps(), loadHomePageData()])

  const hasTrustStrip = layoutProps.trustStrip.stats.length > 0
  const embedTrustStripInHero = Boolean(homeData.hero && hasTrustStrip)

  const themeSequenceInput: HomepageSectionThemeInput[] = []
  if (homeData.hero) {
    themeSequenceInput.push({ key: homeData.hero.slotKey, kind: 'hero' })
  } else if (hasTrustStrip) {
    themeSequenceInput.push({ key: 'trust-strip', kind: 'trust_strip' })
  }
  for (const section of homeData.sections) {
    themeSequenceInput.push({ key: section.key, kind: section.kind })
  }
  themeSequenceInput.push({ key: 'home.closing_cta', kind: 'closing_cta' })

  const assignedThemes = assignHomepageSectionThemes(themeSequenceInput)
  const toneByKey = new Map(assignedThemes.map((item) => [item.key, item.tone]))

  return (
    <>
      {homeData.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`home-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {homeData.hero ? (
        <HeroBlock
          {...homeData.hero}
          bayWorldEnabled={layoutProps.header.bayWorld?.enabled === true}
          bottomSlot={
            embedTrustStripInHero ? <TrustStrip {...layoutProps.trustStrip} embedded /> : null
          }
        />
      ) : hasTrustStrip ? (
        <TrustStrip
          {...layoutProps.trustStrip}
          surfaceTone={toneByKey.get('trust-strip') ?? 'dark-alt'}
        />
      ) : null}
      {homeData.sections.map((section, index) =>
        renderSection(
          section,
          toneByKey.get(section.key) ?? 'light',
          Boolean(homeData.hero) || index > 0,
          {
            enabled: layoutProps.header.bayWorld?.enabled === true,
            zones: layoutProps.header.zones ?? [],
          },
        ),
      )}
      <ClosingCtaBand
        eyebrow={homeData.siteName}
        surfaceTone={toneByKey.get('home.closing_cta') ?? 'dark-alt'}
        deferOffscreen={Boolean(homeData.hero) || homeData.sections.length > 0}
      />
    </>
  )
}
