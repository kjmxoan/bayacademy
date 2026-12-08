import React from 'react'

import { Button, ClassStatusBadge } from '@/components/ui'
import type { CourseClassRowProps, CourseContactConfig } from '@/lib/course-props'

import { RegistrationCta } from './RegistrationCta'

export interface CourseClassListProps {
  courseId: string
  courseSlug: string
  courseTitle: string
  acceptsWaitlist: boolean
  classes: readonly CourseClassRowProps[]
  contact: CourseContactConfig
}

/**
 * E4-02: Responsive class schedule list for a course detail page.
 * - Desktop (`md+`): structured table showing VN start date, location, schedule, tuition, status badge, CTA.
 * - Mobile (`<md`): stacked cards with zero horizontal overflow at 375px.
 * - Full classes (`AC-CLS-03`): show "Đã đủ chỗ" badge and "Đăng ký chờ đợt sau" waitlist CTA, never a class register CTA.
 */
export function CourseClassList({
  courseId,
  courseSlug,
  courseTitle,
  acceptsWaitlist,
  classes,
  contact,
}: CourseClassListProps) {
  if (classes.length === 0) {
    return (
      <div
        data-testid="course-classes-empty"
        className="flex flex-col items-start justify-between gap-4 rounded-card border border-border bg-surface p-6 sm:flex-row sm:items-center"
      >
        <div className="space-y-1">
          <p className="text-base font-bold text-text">
            {acceptsWaitlist
              ? 'Hiện chưa có đợt khai giảng phù hợp — Đăng ký sớm để giữ ưu tiên'
              : 'Hiện chưa có đợt khai giảng mới cho khóa học này'}
          </p>
          <p className="text-sm text-muted">
            Liên hệ đội ngũ tư vấn để nhận thông báo ngay khi có lịch mở lớp tiếp theo.
          </p>
        </div>

        {acceptsWaitlist ? (
          <RegistrationCta
            mode="waitlist"
            courseId={courseId}
            courseSlug={courseSlug}
            courseTitle={courseTitle}
            label="Đăng ký chờ đợt sau"
            variant="primary"
            size="md"
            contact={contact}
          />
        ) : (
          <Button
            variant="primary"
            size="md"
            href={contact.zaloUrl ?? contact.hotlineHref ?? '#lien-he'}
            external={Boolean(contact.zaloUrl?.startsWith('http'))}
          >
            Liên hệ tư vấn
          </Button>
        )}
      </div>
    )
  }

  return (
    <div data-testid="course-class-list">
      {/* Desktop table view */}
      <div className="hidden overflow-hidden rounded-card border border-border bg-bg md:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-surface text-xs font-bold uppercase tracking-wider text-muted">
              <th scope="col" className="px-5 py-3.5">
                Khai giảng
              </th>
              <th scope="col" className="px-5 py-3.5">
                Địa điểm
              </th>
              <th scope="col" className="px-5 py-3.5">
                Lịch học
              </th>
              <th scope="col" className="px-5 py-3.5">
                Học phí
              </th>
              <th scope="col" className="px-5 py-3.5">
                Trạng thái
              </th>
              <th scope="col" className="px-5 py-3.5 text-right">
                <span className="sr-only">Hành động</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {classes.map((cls) => (
              <tr
                key={cls.id}
                data-testid="course-class-row"
                data-class-status={cls.postponed ? 'postponed' : cls.enrollmentStatus}
                className="align-middle"
              >
                <td className="whitespace-nowrap px-5 py-4">
                  <div className="font-bold text-text">{cls.startDateLabel}</div>
                  <div className="text-xs text-muted">
                    {cls.weekdayLabel}
                    {cls.endDateLabel && cls.endDateLabel !== cls.startDateLabel
                      ? ` · đến ${cls.endDateLabel}`
                      : ''}
                  </div>
                </td>

                <td className="px-5 py-4">
                  <div className="text-sm font-semibold text-text">{cls.locationLabel}</div>
                  {cls.locationAddress ? (
                    <div
                      title={cls.locationAddress}
                      className="mt-0.5 line-clamp-1 max-w-[220px] text-xs text-muted"
                    >
                      {cls.locationAddress}
                    </div>
                  ) : null}
                </td>

                <td className="px-5 py-4">
                  <div
                    data-testid="course-class-schedule"
                    title={cls.scheduleNote ?? 'Theo thông báo lớp'}
                    className="line-clamp-2 max-w-[220px] text-sm text-muted"
                  >
                    {cls.scheduleNote ?? 'Theo thông báo lớp'}
                  </div>
                  {cls.postponedNote ? (
                    <p className="mt-1 text-xs font-medium text-warning">{cls.postponedNote}</p>
                  ) : null}
                </td>

                <td className="whitespace-nowrap px-5 py-4 text-sm font-extrabold text-text">
                  {cls.priceLabel}
                </td>

                <td className="whitespace-nowrap px-5 py-4">
                  <ClassStatusBadge
                    status={cls.enrollmentStatus}
                    seatsLeft={cls.enrollmentStatus === 'almost_full' ? cls.seatsLeft : null}
                    postponed={cls.postponed}
                  />
                </td>

                <td className="whitespace-nowrap px-5 py-4 text-right">
                  <RegistrationCta
                    mode={cls.ctaMode}
                    courseId={courseId}
                    courseSlug={courseSlug}
                    courseTitle={courseTitle}
                    classId={cls.id}
                    classNameLabel={cls.name}
                    label={cls.ctaLabel}
                    contact={contact}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile card view (<768px, zero horizontal overflow) */}
      <div className="space-y-4 md:hidden">
        {classes.map((cls) => (
          <article
            key={cls.id}
            data-testid="course-class-card"
            data-class-status={cls.postponed ? 'postponed' : cls.enrollmentStatus}
            className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-base font-extrabold text-text">{cls.startDateLabel}</p>
                <p className="text-xs text-muted">
                  {cls.weekdayLabel}
                  {cls.endDateLabel && cls.endDateLabel !== cls.startDateLabel
                    ? ` · đến ${cls.endDateLabel}`
                    : ''}
                </p>
              </div>
              <ClassStatusBadge
                status={cls.enrollmentStatus}
                seatsLeft={cls.enrollmentStatus === 'almost_full' ? cls.seatsLeft : null}
                postponed={cls.postponed}
              />
            </div>

            <dl className="space-y-1.5 border-y border-border py-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-muted">Địa điểm</dt>
                <dd className="text-right font-semibold text-text">{cls.locationLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-muted">Lịch học</dt>
                <dd
                  title={cls.scheduleNote ?? 'Theo thông báo lớp'}
                  className="line-clamp-2 text-right text-text"
                >
                  {cls.scheduleNote ?? 'Theo thông báo lớp'}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-muted">Học phí</dt>
                <dd className="text-right font-extrabold text-text">{cls.priceLabel}</dd>
              </div>
            </dl>

            {cls.postponedNote ? (
              <p className="text-xs font-medium text-warning">{cls.postponedNote}</p>
            ) : null}

            <RegistrationCta
              mode={cls.ctaMode}
              courseId={courseId}
              courseSlug={courseSlug}
              courseTitle={courseTitle}
              classId={cls.id}
              classNameLabel={cls.name}
              label={cls.ctaLabel}
              fullWidth
              contact={contact}
            />
          </article>
        ))}
      </div>
    </div>
  )
}
