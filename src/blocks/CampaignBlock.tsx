import Link from 'next/link'
import React from 'react'

import { Button, Container, Price } from '@/components/ui'
import type { CampaignBlockProps } from '@/lib/home-props'

export interface CampaignBlockComponentProps extends CampaignBlockProps {
  deferOffscreen?: boolean
}

/**
 * HOME-01 Block 1 (`home.campaign` — Tuyển sinh chứng chỉ):
 * - High-contrast orange accent band with black ink placed directly after the homepage Hero.
 * - Renders 1–2 black course cards with white text showing course title, short description,
 *   nearest accepting class start date (or "Chờ đủ lớp"), course price (or "Liên hệ"), and orange CTA.
 * - Automatically hidden when no valid published course is configured.
 */
export function CampaignBlock({
  slotKey,
  eyebrow,
  title,
  secondaryCtaLabel,
  secondaryCtaHref,
  footnote,
  courses,
  deferOffscreen = false,
}: CampaignBlockComponentProps) {
  if (courses.length === 0) {
    return null
  }

  return (
    <section
      id="campaign"
      data-slot-key={slotKey}
      data-testid="home-campaign-block"
      className={`bay-campaign-band scroll-mt-20${deferOffscreen ? ' bay-cv-auto-md' : ''} py-12 sm:py-16`}
    >
      <Container>
        <div className="mb-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <p
              data-testid="campaign-eyebrow"
              className="font-mono text-xs font-semibold uppercase tracking-[0.14em]"
            >
              {eyebrow}
            </p>
            <h2
              data-testid="campaign-title"
              className="mt-2 font-heading text-3xl font-bold leading-tight tracking-tight sm:text-4xl lg:text-5xl"
            >
              {title}
            </h2>
          </div>

          <div className="shrink-0">
            <Link
              href={secondaryCtaHref}
              data-testid="campaign-secondary-cta"
              className="bay-campaign-secondary-btn inline-flex min-h-[48px] items-center justify-center rounded-btn px-5 text-sm font-semibold transition-opacity hover:opacity-90"
            >
              {secondaryCtaLabel}
            </Link>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 gap-5 ${courses.length > 1 ? 'md:grid-cols-2' : 'max-w-2xl'}`}
        >
          {courses.map((course) => (
            <article
              key={course.id}
              data-theme="dark"
              data-testid="campaign-course-card"
              data-course-id={course.id}
              className="bay-campaign-card flex flex-col justify-between p-6 text-text sm:p-7"
            >
              <div>
                <h3 className="font-heading text-xl font-bold leading-snug text-text sm:text-2xl">
                  {course.title}
                </h3>

                {course.summary ? (
                  <p className="mt-2.5 text-sm leading-relaxed text-muted">{course.summary}</p>
                ) : null}

                <dl className="mt-6 grid grid-cols-1 gap-4 border-y border-border py-4 sm:grid-cols-2">
                  <div>
                    <dt className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                      Khai giảng
                    </dt>
                    <dd
                      data-testid="campaign-course-start"
                      className="mt-1 font-mono text-base font-bold text-text"
                    >
                      {course.startDateLabel}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[11px] font-medium uppercase tracking-[0.1em] text-muted">
                      Học phí
                    </dt>
                    <dd
                      data-testid="campaign-course-price"
                      className="mt-1 font-mono text-base font-bold text-text"
                    >
                      <Price value={course.priceLabel} />
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6">
                <Button
                  variant="primary"
                  size="md"
                  href={course.ctaHref}
                  dataTestId="campaign-course-cta"
                  floatingAvoid
                  className="w-full justify-center sm:w-auto sm:min-w-[168px]"
                >
                  {course.ctaLabel}
                </Button>
              </div>
            </article>
          ))}
        </div>

        {footnote ? (
          <p
            data-testid="campaign-footnote"
            className="mt-6 text-xs font-medium leading-relaxed sm:text-sm"
          >
            {footnote}
          </p>
        ) : null}
      </Container>
    </section>
  )
}
