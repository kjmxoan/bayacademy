import React from 'react'

import { Button, ClassStatusBadge } from '@/components/ui'
import type {
  CourseClassRowProps,
  CourseContactConfig,
  CourseLocationOptionProps,
} from '@/lib/course-props'

import { RegistrationCta } from './RegistrationCta'
import { RegistrationFormView } from './RegistrationFormView'

export interface CourseClassListProps {
  courseId: string
  courseSlug: string
  courseTitle: string
  acceptsWaitlist: boolean
  classes: readonly CourseClassRowProps[]
  availableLocations?: readonly CourseLocationOptionProps[]
  waitlistThreshold?: number
  consentText?: string
  privacyPolicyHref?: string
  nowIso?: string
  contact: CourseContactConfig
}

/**
 * E4-02 & E4-03: Responsive class schedule list + early-signup fallback for a course detail page.
 * - Desktop (`md+`): structured table showing VN start date, location, schedule, tuition, status badge, CTA.
 * - Mobile (`<md`): stacked cards with zero horizontal overflow at 375px.
 * - Full classes (`AC-CLS-03`): show "Đã đủ chỗ" badge and "Đăng ký chờ đợt sau" waitlist CTA.
 * - No displayed classes & `acceptsWaitlist = true` (`AC-CRS-02` / `BR-CRS-02`): shows
 *   "Chưa có lớp phù hợp — Đăng ký sớm" with embedded reused early-signup form (`type: 'early_bird'`).
 * - No displayed classes & `acceptsWaitlist = false`: shows "Hiện chưa có lịch khai giảng" with
 *   Zalo/Hotline contact actions and no registration form.
 */
export function CourseClassList({
  courseId,
  courseSlug,
  courseTitle,
  acceptsWaitlist,
  classes,
  availableLocations = [],
  waitlistThreshold,
  consentText,
  privacyPolicyHref,
  nowIso,
  contact,
}: CourseClassListProps) {
  if (classes.length === 0) {
    if (acceptsWaitlist) {
      return (
        <div
          data-testid="course-early-signup"
          className="rounded-card border border-border bg-bg shadow-sm"
        >
          <div className="space-y-2 rounded-t-card border-b border-border bg-surface px-5 py-5 sm:px-6">
            <span className="inline-flex h-6 items-center rounded-chip border border-border bg-bg px-2.5 text-xs font-bold uppercase tracking-wider text-muted">
              Đăng ký sớm
            </span>
            <h2 className="text-2xl font-extrabold tracking-tight text-text sm:text-3xl">
              Chưa có lớp phù hợp — Đăng ký sớm
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              Chọn địa điểm, tháng và khung giờ bạn mong muốn cho khóa{' '}
              <strong className="font-semibold text-text">{courseTitle}</strong>. Tư vấn viên BAY sẽ
              ưu tiên thông báo ngay khi có lịch mở lớp mới.
            </p>
          </div>

          <RegistrationFormView
            mode="early_bird"
            layout="inline"
            courseId={courseId}
            courseTitle={courseTitle}
            classes={classes}
            availableLocations={availableLocations}
            waitlistThreshold={waitlistThreshold}
            consentText={consentText}
            privacyPolicyHref={privacyPolicyHref}
            nowIso={nowIso}
            contact={contact}
          />
        </div>
      )
    }

    return (
      <div
        data-testid="course-no-schedule"
        className="flex flex-col items-start justify-between gap-5 rounded-card border border-border bg-surface p-6 sm:flex-row sm:items-center sm:p-7"
      >
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-muted">Lịch khai giảng</p>
          <h2 className="text-xl font-extrabold tracking-tight text-text sm:text-2xl">
            Hiện chưa có lịch khai giảng
          </h2>
          <p className="max-w-xl text-sm leading-relaxed text-muted">
            Khóa học hiện chưa mở lịch khai giảng mới. Liên hệ trực tiếp với đội ngũ tư vấn BAY
            Academy qua Zalo hoặc Hotline để nhận thông tin cập nhật sớm nhất.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {contact.zaloUrl ? (
            <a
              href={contact.zaloUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="course-no-schedule-zalo"
              className="inline-flex h-11 items-center justify-center rounded-btn bg-zalo px-5 text-sm font-bold text-zalo-on transition-opacity hover:opacity-95"
            >
              Nhắn Zalo tư vấn
            </a>
          ) : null}

          {contact.hotlineHref ? (
            <Button
              variant={contact.zaloUrl ? 'secondary' : 'primary'}
              size="md"
              href={contact.hotlineHref}
            >
              {contact.hotline ? `Gọi ${contact.hotline}` : 'Gọi điện tư vấn'}
            </Button>
          ) : null}

          {!contact.zaloUrl && !contact.hotlineHref ? (
            <Button variant="primary" size="md" href="#lien-he">
              Liên hệ tư vấn
            </Button>
          ) : null}
        </div>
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
