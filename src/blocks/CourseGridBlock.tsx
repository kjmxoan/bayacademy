import Link from 'next/link'
import React from 'react'

import { ClassStatusBadge, Container, Price, SectionHeader } from '@/components/ui'
import type { CourseGridBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

const MAX_VISIBLE_GROUP_COURSES = 2

export interface CourseGridBlockComponentProps extends CourseGridBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * E3-03 / UX-09 / UI-02 CourseGrid block: 2-column desktop / 1-column mobile BAY Return Home
 * card grid dynamically grouped from CMS taxonomy tree, with uniform-height sub-course tiles,
 * JetBrains Mono 13px category labels, BR-CRS-01 "Từ ..." pricing, and "Xem chi tiết →" footers.
 */
export function CourseGridBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  groups,
  surfaceTone = 'dark',
  deferOffscreen = true,
}: CourseGridBlockComponentProps) {
  if (groups.length === 0) {
    return null
  }

  const hasAnyDescription = groups.some((group) => Boolean(group.description))

  return (
    <section
      id="courses"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-xl' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Xem tất cả →', href: '/courses/' }}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {groups.map((group, index) => {
            const visibleCourses = group.courses.slice(0, MAX_VISIBLE_GROUP_COURSES)
            const hiddenCount = Math.max(0, group.courses.length - visibleCourses.length)
            const detailHref = group.href ?? '/courses/'

            return (
              <article
                key={group.id}
                data-testid="course-group-card"
                className="bay-home-card flex flex-col p-6 sm:p-7"
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="bay-mono-tag uppercase">
                    {String(index + 1).padStart(2, '0')} · {group.courses.length} khóa học
                  </span>
                  {hiddenCount > 0 ? (
                    <span className="font-mono text-xs text-muted">+{hiddenCount} khóa</span>
                  ) : null}
                </div>

                <h3 className="line-clamp-2 font-heading text-xl font-bold leading-snug text-text sm:text-2xl">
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

                <ul className="mb-5 mt-5 flex flex-col gap-2.5">
                  {visibleCourses.map((course) => (
                    <li key={course.id}>
                      <Link
                        href={course.href}
                        title={course.title}
                        data-testid="course-group-item"
                        className="bay-home-subtile flex flex-col items-start justify-between gap-2.5 px-4 py-3 text-sm font-semibold text-text hover:text-accent-text"
                      >
                        <span className="line-clamp-2 h-[2.5rem] w-full leading-5">
                          {course.title}
                        </span>
                        <div className="mt-auto flex h-7 w-full items-center">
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

                <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 text-sm">
                  <Price value={group.priceLabel} className="font-mono font-bold text-text" />
                  <Link
                    href={detailHref}
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-end whitespace-nowrap font-mono text-[13px] font-medium text-accent-text hover:underline sm:min-h-0 sm:min-w-0"
                  >
                    Xem chi tiết →
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
      </Container>
    </section>
  )
}
