import Link from 'next/link'
import React from 'react'

import { ClassStatusBadge, Container, Price, SectionHeader } from '@/components/ui'
import type { CourseGridBlockProps } from '@/lib/home-props'

const MAX_VISIBLE_GROUP_COURSES = 2

/**
 * E3-03 / UX-09 CourseGrid block: dynamically groups courses from CMS taxonomy tree
 * with uniform-height sub-course tiles (max 2 per group card, 2-line clamped titles,
 * bottom-aligned status badges) and BR-CRS-01 "Từ ..." pricing pinned to card bottom.
 */
export function CourseGridBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  groups,
}: CourseGridBlockProps) {
  if (groups.length === 0) {
    return null
  }

  const hasAnyDescription = groups.some((group) => Boolean(group.description))

  return (
    <section id="courses" data-slot-key={slotKey} className="bg-surface py-14 sm:py-20">
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Tất cả khóa học →', href: '/courses/' }}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          {groups.map((group) => {
            const visibleCourses = group.courses.slice(0, MAX_VISIBLE_GROUP_COURSES)
            const hiddenCount = Math.max(0, group.courses.length - visibleCourses.length)

            return (
              <article
                key={group.id}
                data-testid="course-group-card"
                className="flex flex-col rounded-card border border-border bg-bg p-5 sm:p-6"
              >
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-card border border-border bg-surface text-accent-text">
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 2L2 7l10 5 10-5-10-5z" />
                    <path d="M2 17l10 5 10-5" />
                    <path d="M2 12l10 5 10-5" />
                  </svg>
                </div>

                <h3 className="line-clamp-2 text-lg font-extrabold leading-snug text-text">
                  {group.href ? (
                    <Link
                      href={group.href}
                      className="inline-flex min-h-[44px] items-center transition-colors hover:text-accent-text sm:inline sm:min-h-0"
                    >
                      {group.title}
                    </Link>
                  ) : (
                    group.title
                  )}
                </h3>

                {hasAnyDescription ? (
                  <p className="mt-2 line-clamp-2 min-h-[2.5rem] text-sm leading-5 text-muted">
                    {group.description ?? ''}
                  </p>
                ) : null}

                <ul className="mb-4 mt-4 flex flex-col gap-2.5">
                  {visibleCourses.map((course) => (
                    <li key={course.id}>
                      <Link
                        href={course.href}
                        title={course.title}
                        data-testid="course-group-item"
                        className="flex flex-col items-start justify-between gap-2.5 rounded-btn border border-transparent bg-surface px-3.5 py-3 text-sm font-semibold text-text transition-colors hover:border-border hover:text-accent-text"
                      >
                        <span className="line-clamp-2 min-h-[2.5rem] w-full leading-5">
                          {course.title}
                        </span>
                        <div className="mt-auto flex min-h-7 w-full items-end">
                          {course.status ? (
                            <ClassStatusBadge
                              status={course.status}
                              seatsLeft={course.seatsLeft}
                              postponed={course.postponed}
                              className="shrink-0"
                            />
                          ) : null}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-4 text-sm text-muted">
                  <Price value={group.priceLabel} className="font-bold text-text" />
                  {hiddenCount > 0 && group.href ? (
                    <Link
                      href={group.href}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-end whitespace-nowrap text-xs font-bold text-accent-text hover:underline sm:min-h-0 sm:min-w-0"
                    >
                      +{hiddenCount} khóa →
                    </Link>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      </Container>
    </section>
  )
}
