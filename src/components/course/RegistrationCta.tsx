'use client'

import React, { useState } from 'react'

import { Button, type ButtonSize, type ButtonVariant } from '@/components/ui'
import type { CourseContactConfig } from '@/lib/course-props'

import { useCourseRegistration } from './CourseRegistrationContext'
import { RegistrationModal } from './RegistrationModal'

export type RegistrationCtaMode = 'class' | 'waitlist' | 'early_bird' | 'course'

export interface RegistrationCtaProps {
  mode: RegistrationCtaMode
  courseId: string
  courseSlug: string
  courseTitle: string
  classId?: string
  classNameLabel?: string
  preferredLocationId?: string
  preferredMonth?: string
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
    case 'early_bird':
      return 'Đăng ký sớm'
    case 'course':
      return 'Đăng ký học ngay'
  }
}

function getDefaultVariant(mode: RegistrationCtaMode): ButtonVariant {
  return mode === 'waitlist' ? 'secondary' : 'primary'
}

/**
 * E5-02 Unified registration CTA (preserves exact E4-01/E4-02 `RegistrationCtaProps` API).
 * Opens the interactive class or waitlist registration modal / mobile bottom sheet.
 * Uses shared `CourseRegistrationContext` on course pages, or falls back to a self-contained modal.
 */
export function RegistrationCta({
  mode,
  courseId,
  courseSlug,
  courseTitle,
  classId,
  classNameLabel,
  preferredLocationId,
  preferredMonth,
  label,
  variant,
  size = 'sm',
  fullWidth = false,
  contact,
}: RegistrationCtaProps) {
  const courseCtx = useCourseRegistration()
  const [standaloneOpen, setStandaloneOpen] = useState(false)
  const [standaloneOpenedAt, setStandaloneOpenedAt] = useState(0)

  const resolvedLabel = label ?? getDefaultLabel(mode)
  const resolvedVariant = variant ?? getDefaultVariant(mode)

  const ariaContext = classNameLabel
    ? `${resolvedLabel} — ${classNameLabel}`
    : `${resolvedLabel} — ${courseTitle}`

  function handleClick() {
    if (courseCtx) {
      courseCtx.openRegistration({
        mode,
        courseId,
        courseTitle,
        classId,
        classNameLabel,
        preferredLocationId,
        preferredMonth,
        contact,
      })
      return
    }
    setStandaloneOpenedAt(Date.now())
    setStandaloneOpen(true)
  }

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
        type="button"
        variant={resolvedVariant}
        size={size}
        onClick={handleClick}
        ariaLabel={ariaContext}
        className={fullWidth ? 'w-full' : ''}
      >
        {resolvedLabel}
      </Button>

      {!courseCtx && standaloneOpen ? (
        <RegistrationModal
          isOpen={standaloneOpen}
          mode={mode}
          courseId={courseId}
          courseTitle={courseTitle}
          initialClassId={classId}
          initialClassNameLabel={classNameLabel}
          initialPreferredLocationId={preferredLocationId}
          initialPreferredMonth={preferredMonth}
          contact={contact}
          openedAt={standaloneOpenedAt}
          onClose={() => setStandaloneOpen(false)}
        />
      ) : null}
    </span>
  )
}
