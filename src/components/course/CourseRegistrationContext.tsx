'use client'

import React, {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react'

import {
  OPEN_COURSE_REGISTRATION_EVENT,
  type OpenCourseRegistrationEventDetail,
} from '@/components/layout/FloatingContacts'
import type { RegistrationFormMode } from '@/domain/registration/public-form-helpers'
import type {
  CourseClassRowProps,
  CourseContactConfig,
  CourseLocationOptionProps,
} from '@/lib/course-props'

export type RegistrationModalMode = RegistrationFormMode

const RegistrationModal = lazy(() =>
  import('./RegistrationModal').then((mod) => ({ default: mod.RegistrationModal })),
)

export interface OpenRegistrationRequest {
  mode: RegistrationModalMode
  courseId: string
  courseTitle: string
  classId?: string
  classNameLabel?: string
  preferredLocationId?: string
  preferredMonth?: string
  contact?: CourseContactConfig
}

interface CourseRegistrationContextValue {
  openRegistration: (request: OpenRegistrationRequest) => void
}

const CourseRegistrationContext = createContext<CourseRegistrationContextValue | null>(null)

export function useCourseRegistration(): CourseRegistrationContextValue | null {
  return useContext(CourseRegistrationContext)
}

function readUtmFromWindow(): { source?: string; medium?: string; campaign?: string } | undefined {
  if (typeof window === 'undefined') {
    return undefined
  }
  const params = new URLSearchParams(window.location.search)
  const source = params.get('utm_source')?.trim() || undefined
  const medium = params.get('utm_medium')?.trim() || undefined
  const campaign = params.get('utm_campaign')?.trim() || undefined
  if (!source && !medium && !campaign) {
    return undefined
  }
  return { source, medium, campaign }
}

export interface CourseRegistrationProviderProps {
  courseId: string
  courseTitle: string
  acceptsWaitlist?: boolean
  classes: readonly CourseClassRowProps[]
  availableLocations: readonly CourseLocationOptionProps[]
  waitlistThreshold: number
  consentText: string
  privacyPolicyHref: string
  nowIso?: string
  contact: CourseContactConfig
  children: React.ReactNode
}

interface ModalSessionState {
  isOpen: boolean
  mode: RegistrationModalMode
  courseId: string
  courseTitle: string
  classId?: string
  classNameLabel?: string
  preferredLocationId?: string
  preferredMonth?: string
  contact: CourseContactConfig
  openedAt: number
  utm?: { source?: string; medium?: string; campaign?: string }
}

export function CourseRegistrationProvider({
  courseId,
  courseTitle,
  acceptsWaitlist = true,
  classes,
  availableLocations,
  waitlistThreshold,
  consentText,
  privacyPolicyHref,
  nowIso,
  contact,
  children,
}: CourseRegistrationProviderProps) {
  const [session, setSession] = useState<ModalSessionState>({
    isOpen: false,
    mode: 'course',
    courseId,
    courseTitle,
    contact,
    openedAt: 0,
  })

  const openRegistration = useCallback(
    (request: OpenRegistrationRequest) => {
      setSession({
        isOpen: true,
        mode: request.mode,
        courseId: request.courseId,
        courseTitle: request.courseTitle,
        classId: request.classId,
        classNameLabel: request.classNameLabel,
        preferredLocationId: request.preferredLocationId,
        preferredMonth: request.preferredMonth,
        contact: request.contact ?? contact,
        openedAt: Date.now(),
        utm: readUtmFromWindow(),
      })
    },
    [contact],
  )

  // UX-01 #1: Allow mobile bottom contact bar's "Đăng ký" button to open this course's contextual modal
  useEffect(() => {
    const hasAccepting = classes.some((cls) => cls.canRegister)
    const hasDisplayed = classes.length > 0

    const handleGlobalOpen = (rawEvent: Event) => {
      const event = rawEvent as CustomEvent<OpenCourseRegistrationEventDetail>
      if (!hasAccepting && !acceptsWaitlist) {
        return
      }
      if (event.detail) {
        event.detail.handled = true
      }
      openRegistration({
        mode: hasAccepting ? 'course' : hasDisplayed ? 'waitlist' : 'early_bird',
        courseId,
        courseTitle,
        contact,
      })
    }

    window.addEventListener(OPEN_COURSE_REGISTRATION_EVENT, handleGlobalOpen)
    return () => {
      window.removeEventListener(OPEN_COURSE_REGISTRATION_EVENT, handleGlobalOpen)
    }
  }, [acceptsWaitlist, classes, contact, courseId, courseTitle, openRegistration])

  const handleClose = useCallback(() => {
    setSession((prev) => ({ ...prev, isOpen: false }))
  }, [])

  return (
    <CourseRegistrationContext.Provider value={{ openRegistration }}>
      {children}
      {session.isOpen ? (
        <Suspense fallback={null}>
          <RegistrationModal
            isOpen={session.isOpen}
            mode={session.mode}
            courseId={session.courseId}
            courseTitle={session.courseTitle}
            initialClassId={session.classId}
            initialClassNameLabel={session.classNameLabel}
            initialPreferredLocationId={session.preferredLocationId}
            initialPreferredMonth={session.preferredMonth}
            classes={classes}
            availableLocations={availableLocations}
            waitlistThreshold={waitlistThreshold}
            consentText={consentText}
            privacyPolicyHref={privacyPolicyHref}
            contact={session.contact}
            openedAt={session.openedAt}
            nowIso={nowIso}
            utm={session.utm}
            onClose={handleClose}
          />
        </Suspense>
      ) : null}
    </CourseRegistrationContext.Provider>
  )
}
