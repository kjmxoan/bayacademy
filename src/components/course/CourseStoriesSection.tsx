import Image from 'next/image'
import React from 'react'

import { MediaPlaceholder, SectionHeader, VideoFacade } from '@/components/ui'
import type { CourseStoriesSectionProps } from '@/lib/course-props'

export interface CourseStoriesSectionComponentProps {
  section: CourseStoriesSectionProps | null
}

/**
 * E4-05 (AC-STY-02): Slot-backed student stories section (`course.stories`) for course detail pages.
 * Renders published stories linked to the current course with click-to-play VideoFacade (BR-VID-02).
 * Hides cleanly when the slot is disabled or has zero eligible stories (BR-PLC-03).
 */
export function CourseStoriesSection({ section }: CourseStoriesSectionComponentProps) {
  if (!section || section.stories.length === 0) {
    return null
  }

  return (
    <section
      id="cau-chuyen-hoc-vien"
      data-slot-key={section.slotKey}
      className="bay-cv-auto-md scroll-mt-24 space-y-6"
    >
      <SectionHeader
        eyebrow="Câu chuyện học viên"
        title={section.title}
        subtitle={section.subtitle ?? undefined}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {section.stories.map((story) => (
          <article
            key={story.id}
            data-testid="course-story-card"
            className="bay-home-card grid grid-cols-1 overflow-hidden sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
          >
            <div className="relative min-h-[210px] bg-surface sm:h-full">
              {story.video ? (
                <VideoFacade
                  video={story.video}
                  aspectClassName="aspect-video sm:aspect-auto sm:h-full sm:min-h-[240px]"
                />
              ) : story.fallbackImage ? (
                <div className="relative aspect-video w-full sm:aspect-auto sm:h-full sm:min-h-[240px]">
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
                  aspectClassName="aspect-video sm:aspect-auto sm:h-full sm:min-h-[240px]"
                />
              )}
            </div>

            <div className="flex flex-col p-5 sm:p-6">
              <p className="bay-mono-tag mb-2 uppercase">→ {story.outcomeHeadline}</p>

              <h3 className="font-heading text-lg font-bold leading-snug text-text">
                {story.title}
              </h3>

              {story.summary ? (
                <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">
                  {story.summary}
                </p>
              ) : null}

              <div className="mt-auto flex items-center gap-3 border-t border-border pt-4">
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
    </section>
  )
}
