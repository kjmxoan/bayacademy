import type { UIFieldServerProps } from 'payload'
import React from 'react'

import { getClassStudentsPanelData } from '@/lib/class-progress'

import { ClassStudentsClient } from './ClassStudentsClient'

/**
 * OPS-02: Server component for the "Học viên của lớp" UI field inside Class edit Tab 1.
 * - Hidden on `/classes/create` (unsaved).
 * - Hidden (`null`) for Editors and unauthorized users.
 * - Consultants see only registrations permitted by `registrationAccess` (`overrideAccess: false`).
 * - Admins see all class registrations + "Chốt hoàn thành cả lớp" when `progressStatus === 'finished'`.
 */
export async function ClassStudentsField({ id, payload, req }: UIFieldServerProps) {
  const user = req?.user
  if (!user || user.active === false) {
    return null
  }

  if (id === undefined || id === null || id === '') {
    return null
  }

  const initialData = await getClassStudentsPanelData(payload, {
    classId: id,
    user,
  })

  if (!initialData) {
    return null
  }

  return <ClassStudentsClient initialData={initialData} />
}

export default ClassStudentsField
