'use client'

import React, { createContext, useCallback, useContext, useState } from 'react'

import type {
  CourseClassRowProps,
  CourseContactConfig,
  CourseLocationOptionProps,
} from '@/lib/course-props'

import { RegistrationModal, type RegistrationModalMode } from './RegistrationModal'

export interface OpenRegistrationRequest {
  mode: RegistrationModalMode
  courseId: string
  courseTitle: string
  classId?: string
  classNameLabel?: string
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
  contact: CourseContactConfig
  openedAt: number
  utm?: { source?: string; medium?: string; campaign?: string }
}

export function CourseRegistrationProvider({
  courseId,
  courseTitle,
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
        contact: request.contact ?? contact,
        openedAt: Date.now(),
        utm: readUtmFromWindow(),
      })
    },
    [contact],
  )

  const handleClose = useCallback(() => {
    setSession((prev) => ({ ...prev, isOpen: false }))
  }, [])

  return (
    <CourseRegistrationContext.Provider value={{ openRegistration }}>
      {children}
      <RegistrationModal
        isOpen={session.isOpen}
        mode={session.mode}
        courseId={session.courseId}
        courseTitle={session.courseTitle}
        initialClassId={session.classId}
        initialClassNameLabel={session.classNameLabel}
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
    </CourseRegistrationContext.Provider>
  )
}
