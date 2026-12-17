import React from 'react'

import { Button, ClassStatusBadge, Price } from '@/components/ui'
import type { CourseDetailProps } from '@/lib/course-props'

import { CourseConsultButton } from './CourseConsultButton'
import { RegistrationCta } from './RegistrationCta'

export interface CourseTuitionCardProps {
  course: CourseDetailProps
  className?: string
}

/**
 * Sticky tuition, upcoming classes (UI-02 status pills), and quick-consult CTA card (UX-01 / UI-04):
 * - Desktop (`lg+`): sticky right column (`lg:sticky lg:top-[128px]`).
 * - Mobile (`< lg`): placed ABOVE the curriculum (`order-first lg:order-last`).
 * - Displays "Học phí tham chiếu" + "Học phí từ" price, quick facts, compact "Lớp học sắp tới"
 *   list with BAY Return Home status pills, and "Tư vấn khóa học" smooth-scroll/focus button.
 */
export function CourseTuitionCard({ course, className = '' }: CourseTuitionCardProps) {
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

  const canRegisterOrConsultForm = course.hasAcceptingClasses || course.acceptsWaitlist
  const consultTargetId = course.hasDisplayedClasses ? 'dang-ky-khoa-hoc' : 'lich-khai-giang'
  const consultHref = course.contact.zaloUrl || course.contact.hotlineHref || '#lich-khai-giang'
  const isExternalConsult = consultHref.startsWith('http://') || consultHref.startsWith('https://')
  const previewClasses = course.classes.slice(0, 3)

  return (
    <aside
      data-testid="course-tuition-card"
      aria-label="Thông tin học phí và đăng ký khóa học"
      className={`bay-home-card p-5 sm:p-6 ${className}`.trim()}
    >
      <div className="border-b border-border pb-4">
        <p className="bay-mono-tag uppercase">Học phí tham chiếu</p>
        <span className="mt-1 block text-xs font-semibold text-muted">
          {isFromPrice ? 'Học phí từ' : 'Học phí khóa học'}
        </span>
        <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-text sm:text-3xl">
          <Price value={displayPriceValue} dataTestId="course-tuition-price" />
        </p>
      </div>

      <dl className="divide-y divide-border py-1 text-sm">
        {course.durationLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Thời lượng</dt>
            <dd className="text-right font-semibold text-text">{course.durationLabel}</dd>
          </div>
        ) : null}

        {course.levelLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Trình độ</dt>
            <dd className="text-right font-semibold text-text">{course.levelLabel}</dd>
          </div>
        ) : null}

        {course.learningModeLabel ? (
          <div className="flex items-center justify-between gap-3 py-2.5">
            <dt className="text-muted">Hình thức</dt>
            <dd className="text-right font-semibold text-text">{course.learningModeLabel}</dd>
          </div>
        ) : null}

        <div className="flex items-center justify-between gap-3 py-2.5">
          <dt className="text-muted">Lịch khai giảng</dt>
          <dd className="text-right font-semibold text-text">{openClassesLabel}</dd>
        </div>
      </dl>

      {previewClasses.length > 0 ? (
        <div
          data-testid="course-tuition-upcoming-classes"
          className="mt-3 border-t border-border pt-4"
        >
          <p className="bay-mono-tag uppercase">Lớp học sắp tới</p>
          <ul className="mt-2.5 space-y-2">
            {previewClasses.map((cls) => (
              <li
                key={cls.id}
                className="flex items-center justify-between gap-2 rounded-[2px] border border-border bg-surface/40 px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="font-mono text-xs font-bold text-text">{cls.startDateLabel}</p>
                  <p className="truncate text-xs text-muted">{cls.locationLabel}</p>
                </div>
                <ClassStatusBadge
                  variant="schedule"
                  status={cls.enrollmentStatus}
                  seatsLeft={cls.enrollmentStatus === 'almost_full' ? cls.seatsLeft : null}
                  postponed={cls.postponed}
                  className="shrink-0"
                />
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-5 space-y-2.5">
        {canRegisterOrConsultForm ? (
          <>
            <CourseConsultButton targetId={consultTargetId} label="Tư vấn khóa học" />

            <Button
              variant="secondary"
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
                variant="ghost"
                size="sm"
                fullWidth
                contact={course.contact}
              />
            ) : null}
          </>
        ) : (
          <Button
            variant="primary"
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
            className="inline-flex min-h-[44px] items-center font-bold text-text hover:underline sm:min-h-0"
          >
            {course.contact.hotline}
          </a>
        </p>
      ) : null}
    </aside>
  )
}
