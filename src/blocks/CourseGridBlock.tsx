import Link from 'next/link'
import React from 'react'

import { ClassStatusBadge, Container, SectionHeader } from '@/components/ui'
import type { CourseGridBlockProps } from '@/lib/home-props'

/**
 * E3-03 CourseGrid block: dynamically groups courses from CMS taxonomy tree
 * with per-course class status badges and BR-CRS-01 "Từ ..." pricing.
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

  return (
    <section data-slot-key={slotKey} className="bg-surface py-14 sm:py-20">
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Tất cả khóa học →', href: '/courses/' }}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
          {groups.map((group) => (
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

              <h3 className="text-lg font-extrabold leading-snug text-text">
                {group.href ? (
                  <Link href={group.href} className="transition-colors hover:text-accent-text">
                    {group.title}
                  </Link>
                ) : (
                  group.title
                )}
              </h3>

              {group.description ? (
                <p className="mt-2 line-clamp-2 text-sm text-muted">{group.description}</p>
              ) : null}

              <ul className="mt-4 flex flex-col gap-2.5">
                {group.courses.map((course) => (
                  <li key={course.id}>
                    <Link
                      href={course.href}
                      title={course.title}
                      className="flex flex-col items-start gap-2 rounded-btn border border-transparent bg-surface px-3.5 py-2.5 text-sm font-semibold text-text transition-colors hover:border-border hover:text-accent-text sm:flex-row sm:items-center sm:justify-between xl:flex-col xl:items-start"
                    >
                      <span className="line-clamp-2 min-w-0 leading-snug">{course.title}</span>
                      {course.status ? (
                        <ClassStatusBadge
                          status={course.status}
                          seatsLeft={course.seatsLeft}
                          postponed={course.postponed}
                          className="shrink-0"
                        />
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>

              <div className="mt-auto border-t border-border pt-4 text-sm text-muted">
                <span className="font-bold text-text">{group.priceLabel}</span>
              </div>
            </article>
          ))}
        </div>
      </Container>
    </section>
  )
}
