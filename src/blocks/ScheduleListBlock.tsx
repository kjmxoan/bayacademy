import Link from 'next/link'
import React from 'react'

import { Button, ClassStatusBadge, Container, SectionHeader } from '@/components/ui'
import type { ScheduleListBlockProps } from '@/lib/home-props'

/**
 * E3-03 ScheduleList block: upcoming classes ordered by startDate asc (VN timezone),
 * with Đăng ký / Đăng ký đợt sau CTAs pointing to course pages until E5-02.
 */
export function ScheduleListBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  rows,
}: ScheduleListBlockProps) {
  if (rows.length === 0) {
    return null
  }

  return (
    <section data-slot-key={slotKey} className="bg-bg py-14 sm:py-20">
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Xem tất cả khóa học →', href: '/courses/' }}
          className="mb-8"
        />

        <div className="overflow-hidden rounded-card border border-border bg-bg">
          <div className="hidden grid-cols-[96px_minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_136px_156px] items-center gap-4 border-b border-border bg-surface px-6 py-3 text-xs font-bold uppercase tracking-wider text-muted lg:grid">
            <span>Ngày</span>
            <span>Lớp học</span>
            <span>Địa điểm</span>
            <span>Lịch học</span>
            <span>Trạng thái</span>
            <span className="sr-only">Hành động</span>
          </div>

          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li
                key={row.id}
                data-testid="schedule-row"
                className="flex flex-col gap-4 p-4 sm:p-5 lg:grid lg:grid-cols-[96px_minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_136px_156px] lg:items-center lg:gap-4 lg:px-6 lg:py-4"
              >
                <div className="flex items-baseline justify-between gap-2 lg:block">
                  <div>
                    <span className="block text-xl font-extrabold leading-tight text-text">
                      {row.dayMonth}
                    </span>
                    <span className="text-xs font-medium text-muted">{row.weekday}</span>
                  </div>
                  <div className="lg:hidden">
                    <ClassStatusBadge
                      status={row.status}
                      seatsLeft={row.seatsLeft}
                      postponed={row.postponed}
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <Link
                    href={row.ctaHref}
                    className="block font-bold text-text transition-colors hover:text-accent-text"
                  >
                    {row.className}
                  </Link>
                  <p className="mt-0.5 text-sm text-muted">
                    {row.courseTitle ? `${row.courseTitle} · ` : ''}
                    <span className="font-semibold text-text">{row.priceLabel}</span>
                  </p>
                </div>

                <div className="text-sm text-text">
                  <span className="font-semibold text-muted lg:hidden">Địa điểm: </span>
                  {row.locationLabel}
                </div>

                <div
                  data-testid="schedule-note"
                  title={row.scheduleNote ?? 'Theo thông báo lớp'}
                  className="line-clamp-2 text-sm text-muted lg:line-clamp-1"
                >
                  {row.scheduleNote ? (
                    <>
                      <span className="font-semibold lg:hidden">Lịch học: </span>
                      {row.scheduleNote}
                    </>
                  ) : (
                    'Theo thông báo lớp'
                  )}
                </div>

                <div className="hidden lg:block">
                  <ClassStatusBadge
                    status={row.status}
                    seatsLeft={row.seatsLeft}
                    postponed={row.postponed}
                  />
                </div>

                <div className="lg:flex lg:justify-end">
                  <Button
                    variant={row.ctaVariant}
                    size="sm"
                    href={row.ctaHref}
                    className="w-full lg:w-auto"
                  >
                    {row.ctaLabel}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </section>
  )
}
