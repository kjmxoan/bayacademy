'use client'

import React, { lazy, Suspense } from 'react'

import type { RegistrationFormViewProps } from './RegistrationFormView'

const LazyRegistrationFormView = lazy(() =>
  import('./RegistrationFormView').then((mod) => ({ default: mod.RegistrationFormView })),
)

/**
 * Keeps the interactive early-signup form code-split out of course detail pages
 * that already have open upcoming classes (zero unnecessary client JS on initial load).
 */
export function EarlySignupLazyForm(props: RegistrationFormViewProps) {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-muted" role="status">
          Đang tải biểu mẫu đăng ký sớm…
        </div>
      }
    >
      <LazyRegistrationFormView {...props} />
    </Suspense>
  )
}
