import Link from 'next/link'
import React from 'react'

import { ClassStatusBadge, Container, Price, SectionHeader } from '@/components/ui'
import { type CourseGridColumns, getCourseGridDesktopColumns } from '@/lib/course-grid-layout'
import type { CourseGridBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

const MAX_VISIBLE_GROUP_COURSES = 2

// Keep full literal Tailwind classes inside `src/blocks/` so Tailwind content scanning always emits them.
const COURSE_GRID_CLASS_BY_DESKTOP_COLS: Record<CourseGridColumns, string> = {
  1: 'grid grid-cols-1 items-stretch gap-6 max-w-2xl',
  2: 'grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-2',
  3: 'grid grid-cols-1 items-stretch gap-6 md:grid-cols-2 lg:grid-cols-3',
}

export interface CourseGridBlockComponentProps extends CourseGridBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * E3-03 / UX-09 / UI-02 / FIX-05 CourseGrid block: balanced responsive BAY Return Home card grid
 * dynamically grouped from CMS taxonomy tree (1 col <768px, 2 cols 768-1023px, and group-count
 * balanced columns >=1024px: 1->1 max-w, 2->2, 3->3, 4->2x2, >=5->3), equal row heights,
 * bottom-pinned "Từ ..." + "Xem chi tiết →" footers, and clean line-clamp-2 sub-course tiles.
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
  const desktopCols = getCourseGridDesktopColumns(groups.length)
  const gridClassName = COURSE_GRID_CLASS_BY_DESKTOP_COLS[desktopCols]
  const cardPaddingClass = desktopCols === 3 ? 'p-5 xl:p-6' : 'p-6 sm:p-7'
  const cardHeadingClass =
    desktopCols === 3
      ? 'line-clamp-2 font-heading text-xl font-bold leading-snug text-text xl:text-2xl'
      : 'line-clamp-2 font-heading text-xl font-bold leading-snug text-text sm:text-2xl'
  const footerGapClass = desktopCols === 3 ? 'gap-x-2 gap-y-2' : 'gap-x-3 gap-y-2'
  const footerPriceClass =
    desktopCols === 3
      ? 'font-mono text-[13px] font-bold text-text xl:text-sm'
      : 'font-mono font-bold text-text'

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

        <div
          data-testid="course-groups-grid"
          data-grid-cols-desktop={desktopCols}
          className={gridClassName}
        >
          {groups.map((group, index) => {
            const visibleCourses = group.courses.slice(0, MAX_VISIBLE_GROUP_COURSES)
            const hiddenCount = Math.max(0, group.courses.length - visibleCourses.length)
            const detailHref = group.href ?? '/courses/'

            return (
              <article
                key={group.id}
                data-testid="course-group-card"
                className={`bay-home-card flex h-full min-w-0 flex-col ${cardPaddingClass}`}
              >
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="bay-mono-tag min-w-0 truncate uppercase">
                    {String(index + 1).padStart(2, '0')} · {group.courses.length} khóa học
                  </span>
                  {hiddenCount > 0 ? (
                    <span className="shrink-0 font-mono text-xs text-muted">
                      +{hiddenCount} khóa
                    </span>
                  ) : null}
                </div>

                <h3 className={cardHeadingClass}>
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
                    <li key={course.id} className="min-w-0">
                      <Link
                        href={course.href}
                        title={course.title}
                        data-testid="course-group-item"
                        className="bay-home-subtile flex min-w-0 flex-col items-start justify-between gap-2.5 px-4 py-3 text-sm font-semibold text-text hover:text-accent-text"
                      >
                        <span
                          data-testid="course-group-item-title"
                          className="line-clamp-2 h-[2.5rem] w-full overflow-hidden break-words leading-5"
                        >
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

                <div
                  data-testid="course-group-footer"
                  className={`mt-auto flex flex-wrap items-center justify-between ${footerGapClass} border-t border-border pt-4 text-sm`}
                >
                  <Price value={group.priceLabel} className={footerPriceClass} />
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
