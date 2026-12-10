'use client'

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import {
  type RegistrationFormMode,
  resolveRegistrationSubmissionType,
} from '@/domain/registration/public-form-helpers'
import type {
  CourseClassRowProps,
  CourseContactConfig,
  CourseLocationOptionProps,
} from '@/lib/course-props'

import { RegistrationFormView } from './RegistrationFormView'

export type RegistrationModalMode = RegistrationFormMode

export interface RegistrationModalProps {
  isOpen: boolean
  mode: RegistrationModalMode
  courseId: string
  courseTitle: string
  initialClassId?: string
  initialClassNameLabel?: string
  initialPreferredLocationId?: string
  initialPreferredMonth?: string
  classes?: readonly CourseClassRowProps[]
  availableLocations?: readonly CourseLocationOptionProps[]
  waitlistThreshold?: number
  consentText?: string
  privacyPolicyHref?: string
  contact: CourseContactConfig
  openedAt: number
  nowIso?: string
  utm?: {
    source?: string
    medium?: string
    campaign?: string
  }
  onClose: () => void
}

export function RegistrationModal(props: RegistrationModalProps) {
  if (!props.isOpen || typeof document === 'undefined') {
    return null
  }
  return (
    <RegistrationModalContent
      key={`${props.mode}-${props.initialClassId ?? 'none'}-${props.initialPreferredLocationId ?? 'noloc'}-${props.initialPreferredMonth ?? 'nomonth'}-${props.openedAt}`}
      {...props}
    />
  )
}

function RegistrationModalContent({
  mode,
  courseId,
  courseTitle,
  initialClassId,
  initialClassNameLabel,
  initialPreferredLocationId,
  initialPreferredMonth,
  classes = [],
  availableLocations = [],
  waitlistThreshold,
  consentText,
  privacyPolicyHref,
  contact,
  openedAt,
  nowIso,
  utm,
  onClose,
}: RegistrationModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [hasSuccess, setHasSuccess] = useState(false)

  const acceptingClasses = useMemo(() => classes.filter((cls) => cls.canRegister), [classes])
  const submissionType = resolveRegistrationSubmissionType({
    mode,
    hasAcceptingClasses: acceptingClasses.length > 0,
    hasDisplayedClasses: classes.length > 0,
    initialClassId,
  })

  // Lock background scrolling and handle Escape close while mounted
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isSubmitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [isSubmitting, onClose])

  const headerTitle = hasSuccess
    ? 'Đăng ký học'
    : submissionType === 'early_bird'
      ? 'Đăng ký sớm'
      : submissionType === 'waitlist'
        ? 'Đăng ký đợt sau'
        : 'Đăng ký học'

  const modalNode = (
    <div
      data-testid="registration-backdrop"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[1px] md:items-center md:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose()
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="registration-dialog"
        data-registration-mode={submissionType}
        className="relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-bg text-text shadow-2xl md:max-h-[90dvh] md:max-w-lg md:rounded-card"
      >
        {/* Fixed Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-border bg-bg px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label="Quay lại trang khóa học"
              className="grid h-8 w-8 place-items-center rounded-btn text-text transition-colors hover:bg-surface disabled:opacity-50"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="h-4 w-4"
              >
                <path d="M12.5 4.5 7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            <h2 id={titleId} className="text-base font-extrabold tracking-tight text-text">
              {headerTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng biểu mẫu đăng ký"
            className="grid h-8 w-8 place-items-center rounded-btn text-muted transition-colors hover:bg-surface hover:text-text disabled:opacity-50"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-4 w-4"
            >
              <path d="M5 5l10 10M15 5 5 15" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <RegistrationFormView
          mode={mode}
          layout="modal"
          courseId={courseId}
          courseTitle={courseTitle}
          initialClassId={initialClassId}
          initialClassNameLabel={initialClassNameLabel}
          initialPreferredLocationId={initialPreferredLocationId}
          initialPreferredMonth={initialPreferredMonth}
          classes={classes}
          availableLocations={availableLocations}
          waitlistThreshold={waitlistThreshold}
          consentText={consentText}
          privacyPolicyHref={privacyPolicyHref}
          contact={contact}
          startedAt={openedAt}
          nowIso={nowIso}
          utm={utm}
          onSubmittingChange={setIsSubmitting}
          onSuccessChange={setHasSuccess}
          onClose={onClose}
        />
      </div>
    </div>
  )

  return createPortal(modalNode, document.body)
}
