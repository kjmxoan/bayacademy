import React from 'react'

import type { CourseContactConfig, CoursePublicWaitlistGroup } from '@/lib/course-props'

import { RegistrationCta } from './RegistrationCta'

export interface CourseWaitlistGroupsProps {
  courseId: string
  courseSlug: string
  courseTitle: string
  groups: readonly CoursePublicWaitlistGroup[]
  contact: CourseContactConfig
}

/**
 * UX-01 #4: Public "Đang gom lớp" cards on the course detail page showing active (non-past VN month)
 * waitlist group progress counts only (strictly zero customer PII). Each card offers an
 * "Đăng ký sớm" CTA that opens the registration form prefilled with course + location + month.
 */
export function CourseWaitlistGroups({
  courseId,
  courseSlug,
  courseTitle,
  groups,
  contact,
}: CourseWaitlistGroupsProps) {
  if (groups.length === 0) {
    return null
  }

  return (
    <section
      data-testid="course-waitlist-groups"
      aria-label="Các nhóm đang gom lớp mở đợt mới"
      className="space-y-4 rounded-card border border-border bg-surface p-5 sm:p-6"
    >
      <div className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-wider text-accent-text">
          Đang gom lớp mở đợt mới
        </p>
        <h3 className="text-lg font-extrabold tracking-tight text-text sm:text-xl">
          Đăng ký sớm để ưu tiên mở lớp theo khu vực
        </h3>
        <p className="text-sm text-muted">
          Khi đủ số lượng học viên cùng địa điểm và thời gian, học viện sẽ chốt lịch khai giảng và
          liên hệ thông báo sớm nhất.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {groups.map((group) => {
          const clampedPercent = Math.min(100, Math.max(0, group.progressPercent))
          const barColorClass = group.isReady
            ? 'bg-success'
            : group.isAlmostReady
              ? 'bg-warning'
              : 'bg-accent'

          return (
            <article
              key={group.groupKey}
              data-testid="course-waitlist-group-card"
              className="flex flex-col justify-between gap-3 rounded-card border border-border bg-bg p-4"
            >
              <div className="space-y-2">
                <p className="text-sm font-extrabold leading-snug text-text">
                  Đang gom lớp · {group.locationName} · {group.monthLabel}:{' '}
                  <span className="text-accent-text">
                    {group.memberCount}/{group.threshold} học viên
                  </span>
                </p>

                <div className="space-y-1">
                  <div
                    role="progressbar"
                    aria-valuenow={clampedPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Tiến độ gom lớp ${group.locationName} ${group.monthLabel}: ${group.memberCount} trên ${group.threshold} học viên`}
                    className="h-2 w-full overflow-hidden rounded-chip bg-surface"
                  >
                    <div
                      className={`h-full rounded-chip transition-all ${barColorClass}`}
                      style={{ width: `${clampedPercent}%` }}
                    />
                  </div>
                  <p className="text-xs text-muted">
                    {group.isReady
                      ? 'Đã đủ số lượng dự kiến mở lớp'
                      : `Cần thêm ${Math.max(1, group.threshold - group.memberCount)} học viên để mở lớp`}
                  </p>
                </div>
              </div>

              <RegistrationCta
                mode="early_bird"
                courseId={courseId}
                courseSlug={courseSlug}
                courseTitle={courseTitle}
                preferredLocationId={group.locationId ?? undefined}
                preferredMonth={group.preferredMonth ?? undefined}
                label="Đăng ký sớm"
                variant="secondary"
                size="sm"
                fullWidth
                contact={contact}
              />
            </article>
          )
        })}
      </div>
    </section>
  )
}
