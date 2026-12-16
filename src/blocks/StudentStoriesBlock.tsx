import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, MediaPlaceholder, SectionHeader, VideoFacade } from '@/components/ui'
import type { StudentStoriesBlockProps } from '@/lib/home-props'

/**
 * E3-07 StoryCard grid: showcases student journey ("khóa đã học → job đã làm")
 * with click-to-play VideoFacade (BR-VID-02 / AC-VID-03).
 */
export function StudentStoriesBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  stories,
}: StudentStoriesBlockProps) {
  if (stories.length === 0) {
    return null
  }

  return (
    <section id="student-stories" data-slot-key={slotKey} className="bg-surface py-14 sm:py-20">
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
              className="grid grid-cols-1 overflow-hidden rounded-card border border-border bg-bg sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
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
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-bold">
                  {story.courseHref ? (
                    <Link
                      href={story.courseHref}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center sm:min-h-0 sm:min-w-0"
                    >
                      <span className="inline-flex items-center rounded-chip bg-surface px-2.5 py-1 text-text transition-colors hover:text-accent-text">
                        {story.courseTitle}
                      </span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center rounded-chip bg-surface px-2.5 py-1 text-text">
                      {story.courseTitle}
                    </span>
                  )}
                  <span className="text-accent-text">→ {story.outcomeHeadline}</span>
                </div>

                <h3 className="text-lg font-extrabold leading-snug text-text">{story.title}</h3>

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
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-text text-xs font-extrabold text-bg"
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
