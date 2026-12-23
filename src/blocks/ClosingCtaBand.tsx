import React from 'react'

import { Button, Container } from '@/components/ui'
import {
  getHomepageSectionSurfaceClass,
  getHomepageSectionThemeProps,
  type HomepageSurfaceTone,
} from '@/lib/home-theme'

export interface ClosingCtaBandProps {
  eyebrow?: string | null
  title?: string | null
  subtitle?: string | null
  ctaLabel?: string | null
  ctaHref?: string | null
  surfaceTone?: HomepageSurfaceTone
  deferOffscreen?: boolean
}

const DEFAULT_EYEBROW = 'BAY ACADEMY'
const DEFAULT_TITLE = 'Sẵn sàng cất cánh?'
const DEFAULT_SUBTITLE =
  'Chọn khóa học phù hợp với mục tiêu bay thực tế hoặc xem lịch khai giảng sắp tới tại BAY Academy.'
const DEFAULT_CTA_LABEL = 'Khám phá khóa học'
const DEFAULT_CTA_HREF = '/courses/'

/**
 * UI-02 Closing CTA band on light surface at the bottom of the homepage.
 * Accepts CMS-provided title/button overrides when available, falling back to
 * "Sẵn sàng cất cánh?" and `/courses/`.
 */
export function ClosingCtaBand({
  eyebrow,
  title,
  subtitle,
  ctaLabel,
  ctaHref,
  surfaceTone = 'light',
  deferOffscreen = true,
}: ClosingCtaBandProps) {
  const resolvedEyebrow = eyebrow?.trim() || DEFAULT_EYEBROW
  const resolvedTitle = title?.trim() || DEFAULT_TITLE
  const resolvedSubtitle = subtitle === undefined ? DEFAULT_SUBTITLE : subtitle?.trim() || null
  const resolvedCtaLabel = ctaLabel?.trim() || DEFAULT_CTA_LABEL
  const resolvedCtaHref = ctaHref?.trim() || DEFAULT_CTA_HREF

  return (
    <section
      id="closing-cta"
      data-testid="closing-cta"
      {...getHomepageSectionThemeProps(surfaceTone)}
      className={`${getHomepageSectionSurfaceClass(surfaceTone)}${deferOffscreen ? ' bay-cv-auto-sm' : ''} border-t border-border py-16 text-text sm:py-24`}
    >
      <Container>
        <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-end">
          <div className="max-w-2xl space-y-3">
            <p className="bay-mono-tag uppercase tracking-[0.14em]">{resolvedEyebrow}</p>
            <h2 className="font-heading text-display font-bold tracking-tight text-text">
              {resolvedTitle}
            </h2>
            {resolvedSubtitle ? (
              <p className="text-base leading-relaxed text-muted sm:text-lg">{resolvedSubtitle}</p>
            ) : null}
          </div>

          <div className="shrink-0">
            <Button variant="primary" size="lg" href={resolvedCtaHref} floatingAvoid>
              <span>{resolvedCtaLabel}</span>
              <span aria-hidden="true">→</span>
            </Button>
          </div>
        </div>
      </Container>
    </section>
  )
}
