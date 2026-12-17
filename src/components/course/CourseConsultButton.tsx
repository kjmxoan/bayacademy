'use client'

import React from 'react'

export interface CourseConsultButtonProps {
  targetId: string
  label?: string
  className?: string
}

const FOCUSABLE_FORM_SELECTOR =
  'input[name="fullName"], select[name="classId"], input:not([type="hidden"]):not([tabindex="-1"]):not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled])'

function focusFormTarget(section: HTMLElement, retriesRemaining = 8): void {
  const focusable = section.querySelector<HTMLElement>(FOCUSABLE_FORM_SELECTOR)
  if (focusable) {
    focusable.focus({ preventScroll: true })
    return
  }
  if (retriesRemaining > 0 && typeof window !== 'undefined') {
    window.setTimeout(() => focusFormTarget(section, retriesRemaining - 1), 60)
    return
  }
  if (!section.hasAttribute('tabindex')) {
    section.setAttribute('tabindex', '-1')
  }
  section.focus({ preventScroll: true })
}

/**
 * UI-04 primary CTA inside sticky `CourseTuitionCard`:
 * Smoothly scrolls to the course registration form section (respecting `prefers-reduced-motion`)
 * and shifts keyboard focus directly into the first focusable form input.
 */
export function CourseConsultButton({
  targetId,
  label = 'Tư vấn khóa học',
  className = '',
}: CourseConsultButtonProps) {
  function handleClick() {
    if (typeof document === 'undefined') {
      return
    }
    const section = document.getElementById(targetId) ?? document.getElementById('lich-khai-giang')
    if (!section) {
      return
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    section.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    })

    focusFormTarget(section)
  }

  return (
    <button
      type="button"
      data-testid="course-consult-scroll-btn"
      onClick={handleClick}
      className={`bay-btn-primary inline-flex min-h-[48px] w-full items-center justify-center rounded-[2px] px-5 text-sm font-semibold transition-colors ${className}`.trim()}
    >
      {label}
    </button>
  )
}
