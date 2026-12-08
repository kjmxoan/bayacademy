import React from 'react'

import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui'
import type { CourseContactConfig } from '@/lib/course-props'

export type RegistrationCtaMode = 'class' | 'waitlist' | 'course'

export interface RegistrationCtaProps {
  mode: RegistrationCtaMode
  courseId: string
  courseSlug: string
  courseTitle: string
  classId?: string
  classNameLabel?: string
  label?: string
  variant?: ButtonVariant
  size?: ButtonSize
  fullWidth?: boolean
  contact: CourseContactConfig
}

function getDefaultLabel(mode: RegistrationCtaMode): string {
  switch (mode) {
    case 'class':
      return 'Đăng ký'
    case 'waitlist':
      return 'Đăng ký chờ đợt sau'
    case 'course':
      return 'Đăng ký học ngay'
  }
}

function getDefaultVariant(mode: RegistrationCtaMode): ButtonVariant {
  return mode === 'waitlist' ? 'secondary' : 'primary'
}

/**
 * Unified registration CTA wrapper for E4-01 / E4-02.
 * Temporarily routes clicks to Zalo or hotline from `site-settings` until E5-02 replaces
 * its internals with the interactive registration form/modal without touching callers.
 */
export function RegistrationCta({
  mode,
  courseId,
  courseSlug,
  courseTitle,
  classId,
  classNameLabel,
  label,
  variant,
  size = 'sm',
  fullWidth = false,
  contact,
}: RegistrationCtaProps) {
  const resolvedLabel = label ?? getDefaultLabel(mode)
  const resolvedVariant = variant ?? getDefaultVariant(mode)

  let href = '#lich-khai-giang'
  let external = false

  if (contact.zaloUrl) {
    href = contact.zaloUrl
    external = contact.zaloUrl.startsWith('http://') || contact.zaloUrl.startsWith('https://')
  } else if (contact.hotlineHref) {
    href = contact.hotlineHref
    external = false
  }

  const ariaContext = classNameLabel
    ? `${resolvedLabel} — ${classNameLabel}`
    : `${resolvedLabel} — ${courseTitle}`

  return (
    <span
      data-testid="registration-cta"
      data-cta-mode={mode}
      data-course-id={courseId}
      data-course-slug={courseSlug}
      {...(classId ? { 'data-class-id': classId } : {})}
      className={fullWidth ? 'block w-full' : 'inline-flex'}
    >
      <Button
        variant={resolvedVariant}
        size={size}
        href={href}
        external={external}
        ariaLabel={ariaContext}
        className={fullWidth ? 'w-full' : ''}
      >
        {resolvedLabel}
      </Button>
    </span>
  )
}
