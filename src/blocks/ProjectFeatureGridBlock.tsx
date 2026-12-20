import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, SectionHeader, VideoFacade } from '@/components/ui'
import type { ProjectCardProps, ProjectFeatureGridBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface ProjectFeatureGridBlockComponentProps extends ProjectFeatureGridBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

function ProjectMediaFrame({ project, compact }: { project: ProjectCardProps; compact: boolean }) {
  const badgeLabel =
    project.termLabels.length > 0 ? project.termLabels.slice(0, 2).join(' · ') : null

  if (project.video) {
    return (
      <VideoFacade
        video={project.video}
        badgeLabel={badgeLabel}
        compact={compact}
        aspectClassName={compact ? 'aspect-[16/9]' : 'aspect-[16/10] lg:aspect-video'}
      />
    )
  }

  return (
    <Link
      href={project.href}
      className={`relative block w-full overflow-hidden bg-surface ${
        compact ? 'aspect-[16/9]' : 'aspect-[16/10] lg:aspect-video'
      }`}
    >
      {project.cover ? (
        <Image
          src={project.cover.url}
          alt={project.cover.alt || project.title}
          fill
          sizes={compact ? '(max-width: 1024px) 100vw, 33vw' : '(max-width: 1024px) 100vw, 66vw'}
          className="object-cover transition-transform duration-300 hover:scale-105"
        />
      ) : (
        <MediaPlaceholder alt={project.title} compact={compact} />
      )}
      {badgeLabel ? (
        <span className="bay-card-type-badge absolute left-3 top-3 z-10 inline-flex h-7 items-center rounded-btn px-2.5">
          {badgeLabel}
        </span>
      ) : null}
    </Link>
  )
}

/**
 * E3-07 / UI-02 ProjectFeatureGrid block: 1 large featured project + 2 compact cards on dark surface
 * in the BAY Return Home card language. Uses VideoFacade (BR-VID-02 / AC-VID-03).
 */
export function ProjectFeatureGridBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  featured,
  secondary,
  surfaceTone = 'dark',
  deferOffscreen = true,
}: ProjectFeatureGridBlockComponentProps) {
  return (
    <section
      id="projects"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-lg' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Xem tất cả →', href: '/projects/' }}
          className="mb-8"
        />

        <div
          className={
            secondary.length > 0
              ? 'grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:items-stretch'
              : 'grid grid-cols-1 gap-6'
          }
        >
          <article
            data-testid="project-featured-card"
            className="bay-home-card flex h-full flex-col overflow-hidden"
          >
            <ProjectMediaFrame project={featured} compact={false} />
            <div className="flex flex-1 flex-col gap-2.5 p-6">
              <h3 className="font-heading text-xl font-bold leading-snug text-text sm:text-2xl">
                <Link href={featured.href} className="transition-colors hover:text-accent-text">
                  {featured.title}
                </Link>
              </h3>
              {featured.summary ? (
                <p className="line-clamp-2 text-sm text-muted sm:text-base">{featured.summary}</p>
              ) : null}
              {featured.meta ? (
                <p className="mt-auto pt-2 font-mono text-[13px] text-muted">{featured.meta}</p>
              ) : null}
            </div>
          </article>

          {secondary.length > 0 ? (
            <div className="flex flex-col gap-6">
              {secondary.map((project) => (
                <article
                  key={project.id}
                  data-testid="project-secondary-card"
                  className="bay-home-card flex flex-1 flex-col overflow-hidden"
                >
                  <ProjectMediaFrame project={project} compact />
                  <div className="flex flex-1 flex-col gap-1.5 p-4 sm:p-5">
                    <h3 className="line-clamp-2 font-heading text-base font-bold leading-snug text-text">
                      <Link
                        href={project.href}
                        className="transition-colors hover:text-accent-text"
                      >
                        {project.title}
                      </Link>
                    </h3>
                    {project.meta ? (
                      <p className="mt-auto pt-1 font-mono text-xs text-muted">{project.meta}</p>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          ) : null}
        </div>
      </Container>
    </section>
  )
}
