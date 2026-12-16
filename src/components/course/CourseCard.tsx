import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Button, ClassStatusBadge, MediaPlaceholder, Price } from '@/components/ui'
import type { CourseCatalogCardProps } from '@/lib/courses-list-props'

import { resolveCourseCardPriceDisplay } from './course-card-price'

export interface CourseCardProps {
  course: CourseCatalogCardProps
  priority?: boolean
}

/**
 * Shared public CourseCard used on `/courses/` and reusable catalog grids (UX-09 #4):
 * - Always renders a price line ("Từ X ₫" / "Học phí tham khảo X ₫" / "Liên hệ").
 * - Uses fixed meta row structure (schedule line -> price + badge -> CTA) so sibling cards align cleanly.
 * - Preserves >= 44x44px tap targets on mobile for clickable links.
 */
export function CourseCard({ course, priority = false }: CourseCardProps) {
  const priceDisplay = resolveCourseCardPriceDisplay({
    hasDisplayedClasses: course.hasDisplayedClasses,
    effectivePriceVnd: course.effectivePriceVnd,
    priceLabel: course.priceLabel,
  })

  const scheduleSummary =
    course.openClassCount > 0 && course.earliestStartDayMonth
      ? {
          text: `Đang mở ${course.openClassCount} lớp · Khai giảng ${course.earliestStartDayMonth}`,
          accent: true,
        }
      : course.hasDisplayedClasses && course.earliestStartDayMonth
        ? {
            text: `Khai giảng ${course.earliestStartDayMonth}`,
            accent: false,
          }
        : course.acceptsWaitlist
          ? {
              text: 'Đang nhận đăng ký sớm',
              accent: false,
            }
          : {
              text: 'Chưa có lịch khai giảng',
              accent: false,
            }

  return (
    <article
      data-testid="course-catalog-card"
      className="flex flex-col overflow-hidden rounded-card border border-border bg-bg"
    >
      <Link
        href={course.href}
        className="relative block aspect-[16/10] w-full overflow-hidden bg-surface"
      >
        {course.heroImage ? (
          <Image
            src={course.heroImage.url}
            alt={course.heroImage.alt || course.title}
            fill
            loading={priority ? 'eager' : undefined}
            fetchPriority={priority ? 'high' : undefined}
            sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover transition-transform duration-300 hover:scale-[1.02]"
          />
        ) : (
          <MediaPlaceholder alt={course.title} aspectClassName="aspect-[16/10] w-full" compact />
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div
          className={
            course.terms.length > 0 || course.learningModeLabel
              ? 'flex min-h-[28px] flex-wrap items-center gap-1.5'
              : 'hidden min-h-[28px] md:flex'
          }
        >
          {course.terms.slice(0, 2).map((term) => (
            <Link
              key={term.id}
              href={term.href}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center sm:min-h-0 sm:min-w-0"
            >
              <span className="inline-flex h-6 items-center rounded-chip border border-border bg-surface px-2.5 text-xs font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text">
                {term.name}
              </span>
            </Link>
          ))}
          {course.learningModeLabel ? (
            <span className="inline-flex h-6 items-center rounded-chip border border-border bg-surface px-2.5 text-xs font-semibold text-muted">
              {course.learningModeLabel}
            </span>
          ) : null}
        </div>

        <h2 className="line-clamp-2 min-h-[3rem] text-lg font-extrabold leading-6 text-text">
          <Link href={course.href} className="transition-colors hover:text-accent-text">
            {course.title}
          </Link>
        </h2>

        <p
          className={
            course.summary
              ? 'line-clamp-3 min-h-[4.125rem] text-sm leading-[1.375rem] text-muted'
              : 'hidden min-h-[4.125rem] md:block'
          }
        >
          {course.summary ?? ''}
        </p>

        {/* Fixed-structure meta footer: schedule line -> price + status badge -> CTA */}
        <div className="mt-auto flex flex-col gap-3 border-t border-border pt-4">
          <p
            data-testid="course-card-schedule-summary"
            className={`min-h-[1.25rem] truncate text-xs leading-5 ${
              scheduleSummary.accent ? 'font-bold text-accent-text' : 'font-semibold text-muted'
            }`}
          >
            {scheduleSummary.text}
          </p>

          <div className="flex min-h-[44px] items-center justify-between gap-2">
            <span data-testid="course-card-price" className="min-w-0 leading-tight">
              {priceDisplay.prefix ? (
                <>
                  <span className="block text-[11px] font-semibold leading-tight text-muted">
                    {priceDisplay.prefix}{' '}
                  </span>
                  <Price
                    value={priceDisplay.amountText}
                    dataTestId="course-card-price-amount"
                    className="text-base font-extrabold text-text"
                  />
                </>
              ) : (
                <Price
                  value={priceDisplay.amountText}
                  dataTestId="course-card-price-amount"
                  className="text-base font-extrabold text-text"
                />
              )}
            </span>

            {course.badgeState ? (
              <ClassStatusBadge
                status={course.badgeState.status}
                seatsLeft={course.badgeState.seatsLeft}
                postponed={course.badgeState.postponed}
                className="shrink-0"
              />
            ) : null}
          </div>

          <Button variant="primary" size="sm" href={course.href} className="w-full">
            Xem chi tiết
          </Button>
        </div>
      </div>
    </article>
  )
}
