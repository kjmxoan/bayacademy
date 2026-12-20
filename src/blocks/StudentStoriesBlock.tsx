import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, SectionHeader, VideoFacade } from '@/components/ui'
import type { StudentStoriesBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface StudentStoriesBlockComponentProps extends StudentStoriesBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * E3-07 / UI-02 StoryCard grid: showcases student journey ("khóa đã học → job đã làm")
 * in the BAY Return Home card language with click-to-play VideoFacade (BR-VID-02 / AC-VID-03).
 */
export function StudentStoriesBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  stories,
  surfaceTone = 'light',
  deferOffscreen = true,
}: StudentStoriesBlockComponentProps) {
  if (stories.length === 0) {
    return null
  }

  return (
    <section
      id="student-stories"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-lg' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {stories.map((story) => (
            <article
              key={story.id}
              data-testid="student-story-card"
              className="bay-home-card grid grid-cols-1 overflow-hidden sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
            >
              <div className="relative min-h-[220px] bg-surface sm:h-full">
                {story.video ? (
                  <VideoFacade
                    video={story.video}
                    aspectClassName="aspect-video sm:aspect-auto sm:h-full sm:min-h-[260px]"
                  />
                ) : story.fallbackImage ? (
                  <div className="relative aspect-video w-full sm:aspect-auto sm:h-full sm:min-h-[260px]">
                    <Image
                      src={story.fallbackImage.url}
                      alt={story.fallbackImage.alt || story.title}
                      fill
                      sizes="(max-width: 1024px) 100vw, 25vw"
                      className="object-cover"
                    />
                  </div>
                ) : (
                  <MediaPlaceholder
                    alt={story.title}
                    aspectClassName="aspect-video sm:aspect-auto sm:h-full sm:min-h-[260px]"
                  />
                )}
              </div>

              <div className="flex flex-col p-5 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  {story.courseHref ? (
                    <Link
                      href={story.courseHref}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center sm:min-h-0 sm:min-w-0"
                    >
                      <span className="bay-mono-tag inline-flex items-center rounded-btn border border-border px-2.5 py-1 hover:border-border-strong">
                        {story.courseTitle}
                      </span>
                    </Link>
                  ) : (
                    <span className="bay-mono-tag inline-flex items-center rounded-btn border border-border px-2.5 py-1">
                      {story.courseTitle}
                    </span>
                  )}
                  <span className="bay-mono-tag">→ {story.outcomeHeadline}</span>
                </div>

                <h3 className="font-heading text-lg font-bold leading-snug text-text">
                  {story.title}
                </h3>

                {story.summary ? (
                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">
                    {story.summary}
                  </p>
                ) : null}

                <div className="mt-auto flex items-center gap-3 pt-5">
                  {story.avatar ? (
                    <Image
                      src={story.avatar.url}
                      alt={story.avatar.alt || story.studentName}
                      width={40}
                      height={40}
                      className="h-10 w-10 shrink-0 rounded-full object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text font-mono text-xs font-bold text-bg"
                    >
                      {story.studentInitials}
                    </span>
                  )}

                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-text">{story.studentName}</p>
                    {story.studentSubtitle ? (
                      <p className="truncate text-xs text-muted">{story.studentSubtitle}</p>
                    ) : null}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </Container>
    </section>
  )
}
