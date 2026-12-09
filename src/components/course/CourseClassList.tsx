import React from 'react'

import { Button, ClassStatusBadge } from '@/components/ui'
import type {
  CourseClassRowProps,
  CourseContactConfig,
  CourseLocationOptionProps,
  CoursePastClassRowProps,
} from '@/lib/course-props'

import { RegistrationCta } from './RegistrationCta'
import { RegistrationFormView } from './RegistrationFormView'

export interface CourseClassListProps {
  courseId: string
  courseSlug: string
  courseTitle: string
  acceptsWaitlist: boolean
  classes: readonly CourseClassRowProps[]
  pastClasses?: readonly CoursePastClassRowProps[]
  availableLocations?: readonly CourseLocationOptionProps[]
  waitlistThreshold?: number
  consentText?: string
  privacyPolicyHref?: string
  nowIso?: string
  contact: CourseContactConfig
}

const PROGRESS_TONE_CLASSES: Record<CourseClassRowProps['seatProgressTone'], string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
}

function SeatProgressBar({ cls }: { cls: CourseClassRowProps }) {
  if (cls.capacity <= 0) {
    return null
  }
  const fillClass = PROGRESS_TONE_CLASSES[cls.seatProgressTone]
  return (
    <div data-testid="course-class-seat-progress" className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-muted">{cls.seatProgressLabel}</span>
        <span className="font-bold tabular-nums text-text">{cls.occupancyPercent}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={cls.occupancyPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Tình trạng chỗ lớp ${cls.name}: ${cls.seatProgressLabel}`}
        className="h-2 w-full overflow-hidden rounded-chip bg-surface"
      >
        <div
          className={`h-full rounded-chip transition-all ${fillClass}`}
          style={{ width: `${cls.occupancyPercent}%` }}
        />
      </div>
    </div>
  )
}

function PastClassesAccordion({
  pastClasses,
}: {
  pastClasses: readonly CoursePastClassRowProps[]
}) {
  if (pastClasses.length === 0) {
    return null
  }

  return (
    <details
      data-testid="course-past-classes"
      className="mt-5 rounded-card border border-border bg-surface"
    >
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-text transition-colors hover:text-accent-text sm:px-5">
        <span>Xem {pastClasses.length} lớp đã khai giảng</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          className="h-4 w-4 shrink-0 text-muted"
        >
          <path d="M5 7.5L10 12.5L15 7.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </summary>

      <div className="divide-y divide-border border-t border-border px-4 py-2 sm:px-5">
        {pastClasses.map((past) => (
          <div
            key={past.id}
            data-testid="course-past-class-item"
            className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-btn border border-border bg-bg text-center">
                <span className="text-sm font-extrabold leading-none text-text">
                  {past.startDayNumber}
                </span>
                <span className="mt-0.5 text-[10px] font-bold uppercase tracking-wider text-muted">
                  {past.startMonthShort}
                </span>
              </div>
              <div className="min-w-0">
                <p className="font-bold text-text">{past.name}</p>
                <p className="text-xs text-muted">
                  {past.locationLabel} · Khai giảng {past.startDateLabel}
                  {past.endDateLabel && past.endDateLabel !== past.startDateLabel
                    ? ` – ${past.endDateLabel}`
                    : ''}
                </p>
              </div>
            </div>
            <span className="inline-flex h-7 items-center rounded-chip border border-border bg-bg px-3 text-xs font-bold text-muted">
              {past.statusLabel}
            </span>
          </div>
        ))}
      </div>
    </details>
  )
}

/**
 * E4-02, E4-03 & UX-01 #3: Responsive class schedule cards + seat occupancy progress bar
 * + collapsible past classes archive + early-signup fallback.
 * - Preserves `course-class-row` (desktop `md+`) and `course-class-card` (mobile `<md`) testids.
 * - Shows ONLY aggregate seat counts ("Còn 10/12 chỗ"), never exposing customer PII.
 */
export function CourseClassList({
  courseId,
  courseSlug,
  courseTitle,
  acceptsWaitlist,
  classes,
  pastClasses = [],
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
        <div>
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
                <strong className="font-semibold text-text">{courseTitle}</strong>. Tư vấn viên sẽ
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

          <PastClassesAccordion pastClasses={pastClasses} />
        </div>
      )
    }

    return (
      <div>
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
              Khóa học hiện chưa mở lịch khai giảng mới. Liên hệ trực tiếp với đội ngũ tư vấn qua
              Zalo hoặc Hotline để nhận thông tin cập nhật sớm nhất.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {contact.zaloUrl ? (
              <a
                href={contact.zaloUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="course-no-schedule-zalo"
                className="inline-flex min-h-[44px] items-center justify-center rounded-btn bg-zalo px-5 text-sm font-bold text-zalo-on transition-opacity hover:opacity-95"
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

        <PastClassesAccordion pastClasses={pastClasses} />
      </div>
    )
  }

  return (
    <div data-testid="course-class-list">
      {/* Desktop card list (md+) — preserves data-testid="course-class-row" */}
      <div className="hidden space-y-3 md:block">
        {classes.map((cls) => (
          <article
            key={cls.id}
            data-testid="course-class-row"
            data-class-status={cls.postponed ? 'postponed' : cls.enrollmentStatus}
            className="flex items-stretch justify-between gap-5 rounded-card border border-border bg-bg p-5 transition-colors hover:border-accent-text/40"
          >
            {/* Big date badge (DD + THMM) */}
            <div className="flex w-[72px] shrink-0 flex-col items-center justify-center rounded-btn border border-border bg-surface px-2 py-2.5 text-center">
              <span className="text-2xl font-extrabold leading-none tabular-nums text-text">
                {cls.startDayNumber}
              </span>
              <span className="mt-1 text-[11px] font-extrabold uppercase tracking-wider text-accent-text">
                {cls.startMonthShort}
              </span>
            </div>

            {/* Class details */}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-extrabold leading-snug text-text">{cls.name}</h3>
                <ClassStatusBadge
                  status={cls.enrollmentStatus}
                  seatsLeft={cls.enrollmentStatus === 'almost_full' ? cls.seatsLeft : null}
                  postponed={cls.postponed}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
                <span className="font-semibold text-text">
                  {cls.startDateLabel} ({cls.weekdayLabel}
                  {cls.endDateLabel && cls.endDateLabel !== cls.startDateLabel
                    ? ` · đến ${cls.endDateLabel}`
                    : ''}
                  )
                </span>
                <span
                  data-testid="course-class-location"
                  title={
                    cls.locationAddress
                      ? `${cls.locationLabel} — ${cls.locationAddress}`
                      : cls.locationLabel
                  }
                  className={
                    cls.locationAddress
                      ? 'cursor-help underline decoration-border decoration-dotted underline-offset-2'
                      : undefined
                  }
                >
                  {cls.locationLabel}
                </span>
              </div>

              <p
                data-testid="course-class-schedule"
                title={cls.scheduleNote ?? 'Theo thông báo lớp'}
                className="line-clamp-2 text-sm text-muted"
              >
                Lịch học: {cls.scheduleNote ?? 'Theo thông báo lớp'}
              </p>

              {cls.postponedNote ? (
                <p className="text-xs font-semibold text-warning">{cls.postponedNote}</p>
              ) : null}
            </div>

            {/* Price, seat progress & CTA */}
            <div className="flex w-52 shrink-0 flex-col justify-between gap-3 border-l border-border pl-5">
              <div className="space-y-2">
                <p className="text-right text-lg font-extrabold tabular-nums text-text">
                  {cls.priceLabel}
                </p>
                <SeatProgressBar cls={cls} />
              </div>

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
            </div>
          </article>
        ))}
      </div>

      {/* Mobile card view (<768px, zero horizontal overflow) */}
      <div className="space-y-4 md:hidden">
        {classes.map((cls) => (
          <article
            key={cls.id}
            data-testid="course-class-card"
            data-class-status={cls.postponed ? 'postponed' : cls.enrollmentStatus}
            className="flex flex-col gap-3.5 rounded-card border border-border bg-bg p-4"
          >
            <div className="flex items-start gap-3">
              <div className="flex w-14 shrink-0 flex-col items-center justify-center rounded-btn border border-border bg-surface px-1.5 py-2 text-center">
                <span className="text-xl font-extrabold leading-none tabular-nums text-text">
                  {cls.startDayNumber}
                </span>
                <span className="mt-1 text-[10px] font-extrabold uppercase tracking-wider text-accent-text">
                  {cls.startMonthShort}
                </span>
              </div>

              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-extrabold leading-snug text-text">{cls.name}</p>
                  <ClassStatusBadge
                    status={cls.enrollmentStatus}
                    seatsLeft={cls.enrollmentStatus === 'almost_full' ? cls.seatsLeft : null}
                    postponed={cls.postponed}
                  />
                </div>
                <p className="text-xs text-muted">
                  {cls.startDateLabel} · {cls.weekdayLabel}
                  {cls.endDateLabel && cls.endDateLabel !== cls.startDateLabel
                    ? ` · đến ${cls.endDateLabel}`
                    : ''}
                </p>
              </div>
            </div>

            <dl className="space-y-1.5 border-y border-border py-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-muted">Địa điểm</dt>
                <dd
                  data-testid="course-class-location"
                  title={
                    cls.locationAddress
                      ? `${cls.locationLabel} — ${cls.locationAddress}`
                      : cls.locationLabel
                  }
                  className="text-right font-semibold text-text"
                >
                  {cls.locationLabel}
                </dd>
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
                <dd className="text-right font-extrabold tabular-nums text-text">
                  {cls.priceLabel}
                </dd>
              </div>
            </dl>

            <SeatProgressBar cls={cls} />

            {cls.postponedNote ? (
              <p className="text-xs font-semibold text-warning">{cls.postponedNote}</p>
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

      <PastClassesAccordion pastClasses={pastClasses} />
    </div>
  )
}
