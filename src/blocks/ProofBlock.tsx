import Image from 'next/image'
import Link from 'next/link'
import React from 'react'

import { Container, SectionHeader, VideoFacade } from '@/components/ui'
import type { ProofBlockProps } from '@/lib/home-props'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface ProofBlockComponentProps extends ProofBlockProps {
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

/**
 * HOME-01 Block 3 (`home.proof` — Bay thật. Người thật.):
 * - 2-column desktop layout: large student story media (video façade or image) on the left;
 *   stacked student quote card + instructor card (linking to `/about/`) on the right.
 * - Mobile stacks cleanly in exact order: media → quote → instructor.
 */
export function ProofBlock({
  slotKey,
  eyebrow,
  title,
  subtitle,
  media,
  quote,
  instructor,
  surfaceTone = 'light',
  deferOffscreen = true,
}: ProofBlockComponentProps) {
  return (
    <section
      id="proof"
      {...getHomepageSectionThemeProps(surfaceTone)}
      data-slot-key={slotKey}
      data-testid="home-proof-block"
      className={`${getHomepageSectionSurfaceClass(surfaceTone)} scroll-mt-20${deferOffscreen ? ' bay-cv-auto-lg' : ''} py-16 text-text sm:py-20`}
    >
      <Container>
        <SectionHeader
          eyebrow={eyebrow}
          title={title}
          subtitle={subtitle ?? undefined}
          className="mb-8"
        />

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* Left column: large story media (video façade or image) */}
          <div
            data-testid="proof-media-column"
            className="bay-home-card overflow-hidden lg:col-span-7"
          >
            {media.video ? (
              <VideoFacade
                video={media.video}
                aspectClassName="aspect-[16/10] lg:aspect-auto lg:h-full lg:min-h-[420px]"
              />
            ) : media.image ? (
              <div className="relative aspect-[16/10] w-full lg:aspect-auto lg:h-full lg:min-h-[420px]">
                <Image
                  src={media.image.url}
                  alt={media.image.alt || media.alt}
                  fill
                  loading="lazy"
                  sizes="(max-width: 1023px) 100vw, 58vw"
                  className="object-cover"
                />
              </div>
            ) : null}
          </div>

          {/* Right column: Quote card + Instructor card */}
          <div className="flex flex-col gap-6 lg:col-span-5">
            <article
              data-testid="proof-quote-card"
              className="bay-home-card flex flex-1 flex-col justify-between p-6 sm:p-7"
            >
              <div>
                <span
                  aria-hidden="true"
                  className="bay-proof-quote-mark font-heading text-4xl font-bold leading-none"
                >
                  &ldquo;
                </span>
                <blockquote className="mt-2 text-base font-medium leading-relaxed text-text sm:text-lg">
                  {quote.text}
                </blockquote>
              </div>

              <div className="mt-6 border-t border-border pt-4">
                <p
                  data-testid="proof-quote-student"
                  className="font-heading text-base font-bold text-text"
                >
                  {quote.studentName}
                </p>
                {quote.courseTitle ? (
                  quote.courseHref ? (
                    <Link
                      href={quote.courseHref}
                      data-testid="proof-quote-course"
                      className="mt-1 inline-flex min-h-[44px] items-center font-mono text-xs font-medium text-muted underline-offset-4 transition-colors hover:text-text hover:underline sm:min-h-0"
                    >
                      {quote.courseTitle}
                    </Link>
                  ) : (
                    <p
                      data-testid="proof-quote-course"
                      className="mt-1 font-mono text-xs font-medium text-muted"
                    >
                      {quote.courseTitle}
                    </p>
                  )
                ) : null}
              </div>
            </article>

            <article
              data-testid="proof-instructor-card"
              className="bay-home-card flex flex-col justify-between p-6 sm:p-7"
            >
              <div className="flex items-center gap-4">
                {instructor.avatar ? (
                  <Image
                    src={instructor.avatar.url}
                    alt={instructor.avatar.alt || instructor.name}
                    width={64}
                    height={64}
                    loading="lazy"
                    sizes="64px"
                    className="h-16 w-16 shrink-0 rounded-full border border-border object-cover"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-text font-heading text-base font-bold text-bg"
                  >
                    {instructor.initials}
                  </span>
                )}

                <div className="min-w-0">
                  <p className="bay-mono-tag uppercase">Giảng viên hướng dẫn</p>
                  <h3
                    data-testid="proof-instructor-name"
                    className="mt-1 truncate font-heading text-lg font-bold text-text"
                  >
                    {instructor.name}
                  </h3>
                  {instructor.roleTitle ? (
                    <p
                      data-testid="proof-instructor-role"
                      className="mt-0.5 text-sm leading-snug text-muted"
                    >
                      {instructor.roleTitle}
                    </p>
                  ) : null}
                </div>
              </div>

              {instructor.bioExcerpt ? (
                <p className="mt-4 line-clamp-2 text-sm leading-relaxed text-muted">
                  {instructor.bioExcerpt}
                </p>
              ) : null}

              <div className="mt-5 border-t border-border pt-4">
                <Link
                  href={instructor.teamHref}
                  data-testid="proof-team-link"
                  className="inline-flex min-h-[44px] items-center font-mono text-xs font-semibold uppercase tracking-wider text-text underline-offset-4 transition-colors hover:underline sm:min-h-0"
                >
                  {instructor.teamCtaLabel}
                </Link>
              </div>
            </article>
          </div>
        </div>
      </Container>
    </section>
  )
}
