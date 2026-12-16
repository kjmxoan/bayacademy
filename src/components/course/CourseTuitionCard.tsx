import React from 'react'

import { Button, Price } from '@/components/ui'
import type { CourseDetailProps } from '@/lib/course-props'

import { RegistrationCta } from './RegistrationCta'

export interface CourseTuitionCardProps {
  course: CourseDetailProps
}

/**
 * UX-01 #2b: Sticky tuition & quick-facts summary card.
 * - Desktop (`lg+`): sticky right column (`lg:sticky lg:top-[136px]`).
 * - Mobile (`< lg`): placed right below hero (`order-first lg:order-last`).
 * - Shows "Học phí từ", duration, level, learning mode, open classes count,
 *   "Chọn lớp khai giảng" (scrolls to schedule) and "Nhận tư vấn" (opens waitlist/early_bird form).
 */
export function CourseTuitionCard({ course }: CourseTuitionCardProps) {
  const isFromPrice = course.hasDisplayedClasses && course.priceLabel.startsWith('Từ ')
  const displayPriceValue = isFromPrice
    ? course.priceLabel.replace(/^Từ\s+/i, '')
    : course.priceLabel

  const openClassesLabel =
    course.openClassCount > 0
      ? `${course.openClassCount} lớp đang mở`
      : course.hasDisplayedClasses
        ? `${course.classes.length} lớp sắp khai giảng`
        : course.acceptsWaitlist
          ? 'Đang mở đăng ký sớm'
          : 'Chưa có lịch khai giảng'

  const consultHref = course.contact.zaloUrl || course.contact.hotlineHref || '#lich-khai-giang'
  const isExternalConsult = consultHref.startsWith('http://') || consultHref.startsWith('https://')

  return (
    <aside
      data-testid="course-tuition-card"
      aria-label="Thông tin học phí và đăng ký khóa học"
      className="rounded-card border border-border bg-surface p-5 sm:p-6"
    >
      <div className="border-b border-border pb-4">
        <span className="block text-xs font-bold uppercase tracking-wider text-muted">
          {isFromPrice ? 'Học phí từ' : 'Học phí'}
        </span>
        <p className="mt-1 text-2xl font-extrabold tracking-tight text-text sm:text-3xl">
          <Price value={displayPriceValue} dataTestId="course-tuition-price" />
        </p>
      </div>

      <dl className="divide-y divide-border py-1 text-sm">
        {course.durationLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Thời lượng</dt>
            <dd className="text-right font-bold text-text">{course.durationLabel}</dd>
          </div>
        ) : null}

        {course.levelLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Trình độ</dt>
            <dd className="text-right font-bold text-text">{course.levelLabel}</dd>
          </div>
        ) : null}

        {course.learningModeLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Hình thức</dt>
            <dd className="text-right font-bold text-text">{course.learningModeLabel}</dd>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-muted">Lịch khai giảng</dt>
          <dd className="text-right font-bold text-text">{openClassesLabel}</dd>
        </div>
      </dl>

      <div className="mt-4 space-y-2.5">
        <Button
          variant="primary"
          size="md"
          href="#lich-khai-giang"
          ariaLabel={`Chọn lớp khai giảng khóa ${course.title}`}
          className="w-full"
        >
          Chọn lớp khai giảng
        </Button>

        {course.acceptsWaitlist ? (
          <RegistrationCta
            mode={course.hasDisplayedClasses ? 'waitlist' : 'early_bird'}
            courseId={course.id}
            courseSlug={course.slug}
            courseTitle={course.title}
            label="Nhận tư vấn"
            variant="secondary"
            size="md"
            fullWidth
            contact={course.contact}
          />
        ) : (
          <Button
            variant="secondary"
            size="md"
            href={consultHref}
            external={isExternalConsult}
            ariaLabel={`Nhận tư vấn khóa ${course.title}`}
            className="w-full"
          >
            Nhận tư vấn
          </Button>
        )}
      </div>

      {course.contact.hotline && course.contact.hotlineHref ? (
        <p className="mt-3 text-center text-xs text-muted">
          Cần giải đáp nhanh? Gọi{' '}
          <a
            href={course.contact.hotlineHref}
            className="inline-flex min-h-[44px] items-center font-bold text-accent-text hover:underline sm:min-h-0"
          >
            {course.contact.hotline}
          </a>
        </p>
      ) : null}
    </aside>
  )
}
