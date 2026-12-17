import Link from 'next/link'
import React from 'react'

import { Button, ClassStatusBadge, Container, Price, SectionHeader } from '@/components/ui'
import type { ScheduleListBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface ScheduleListBlockComponentProps extends ScheduleListBlockProps {
  surfaceTone?: HomepageSurfaceTone
}

/**
 * E3-03 / UX-09 / UI-02 ScheduleList block:
 * - Desktop (`>= 1024px`): semantic table on light surface with columns
 *   (Khóa, Ngày mở, Hình thức, Trạng thái, CTA) and BAY Return Home status pills.
 * - Mobile (`< 1024px`): CSS transforms rows cleanly into stacked white cards with zero horizontal overflow.
 */
export function ScheduleListBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  rows,
  surfaceTone = 'light',
}: ScheduleListBlockComponentProps) {
  if (rows.length === 0) {
    return null
  }

  return (
    <section
      id="schedule"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          action={{ label: 'Xem tất cả →', href: '/courses/' }}
          className="mb-8"
        />

        <div className="lg:overflow-hidden lg:rounded-card lg:border lg:border-border lg:bg-card">
          <table data-testid="schedule-table" className="bay-schedule-table text-left">
            <thead className="border-b border-border bg-surface/60">
              <tr className="font-mono text-xs font-bold uppercase tracking-wider text-muted">
                <th scope="col" className="px-6 py-3.5">
                  Khóa
                </th>
                <th scope="col" className="w-[140px] px-4 py-3.5">
                  Ngày mở
                </th>
                <th scope="col" className="px-4 py-3.5">
                  Hình thức
                </th>
                <th scope="col" className="w-[164px] px-4 py-3.5">
                  Trạng thái
                </th>
                <th scope="col" className="w-[208px] px-6 py-3.5">
                  <span className="sr-only">Hành động</span>
                </th>
              </tr>
            </thead>

            <tbody className="lg:divide-y lg:divide-border">
              {rows.map((row) => (
                <tr key={row.id} data-testid="schedule-row" className="align-middle">
                  <td className="lg:px-6 lg:py-4">
                    <div className="min-w-0">
                      <Link
                        href={row.ctaHref}
                        className="inline-flex min-h-[44px] items-center font-heading text-base font-bold text-text transition-colors hover:underline lg:block lg:min-h-0"
                      >
                        {row.className}
                      </Link>
                      <p className="mt-0.5 text-sm text-muted">
                        {row.courseTitle ? (
                          <>
                            <span>{row.courseTitle}</span>
                            <span aria-hidden="true"> · </span>
                          </>
                        ) : null}
                        <Price
                          value={row.priceLabel}
                          className="font-mono font-semibold text-text"
                        />
                      </p>
                    </div>
                  </td>

                  <td className="lg:px-4 lg:py-4">
                    <div className="flex items-baseline gap-2 lg:block">
                      <span className="font-mono text-xs font-medium uppercase text-muted lg:hidden">
                        Ngày mở:
                      </span>
                      <span className="font-mono text-base font-bold leading-tight text-text lg:block lg:text-lg">
                        {row.dayMonth}
                      </span>
                      <span className="text-xs font-medium text-muted">{row.weekday}</span>
                    </div>
                  </td>

                  <td className="lg:px-4 lg:py-4">
                    <div className="space-y-0.5 text-sm">
                      <div className="font-medium text-text">
                        <span className="font-mono text-xs font-medium uppercase text-muted lg:hidden">
                          Hình thức:{' '}
                        </span>
                        {row.locationLabel}
                      </div>
                      <div
                        data-testid="schedule-note"
                        title={row.scheduleNote ?? 'Theo thông báo lớp'}
                        className="line-clamp-2 text-xs text-muted lg:line-clamp-1"
                      >
                        {row.scheduleNote ?? 'Theo thông báo lớp'}
                      </div>
                    </div>
                  </td>

                  <td className="lg:px-4 lg:py-4">
                    <ClassStatusBadge
                      variant="schedule"
                      status={row.status}
                      seatsLeft={row.seatsLeft}
                      postponed={row.postponed}
                    />
                  </td>

                  <td className="lg:px-6 lg:py-4">
                    <div className="lg:w-[172px]">
                      <Button
                        variant={row.ctaVariant}
                        size="sm"
                        href={row.ctaHref}
                        dataTestId="schedule-row-cta"
                        className="w-full min-w-[164px] justify-center text-center"
                      >
                        {row.ctaLabel}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Container>
    </section>
  )
}
