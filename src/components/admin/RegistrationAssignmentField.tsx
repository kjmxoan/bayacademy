import type { UIFieldServerProps } from 'payload'
import React from 'react'

import {
  getRegistrationAssignmentPanelState,
  type RegistrationAssignmentPanelState,
} from '@/lib/registration-assignment'

import { RegistrationAssignmentClient } from './RegistrationAssignmentClient'

export async function RegistrationAssignmentField({ id, payload, req }: UIFieldServerProps) {
  if (id === undefined || id === null || id === '') {
    return null
  }

  let initialState: RegistrationAssignmentPanelState | null = null
  try {
    initialState = await getRegistrationAssignmentPanelState(payload, {
      registrationId: id,
      user: req.user,
    })
  } catch {
    initialState = null
  }

  if (!initialState) {
    return null
  }

  return <RegistrationAssignmentClient initialDocId={id} initialState={initialState} />
}

export default RegistrationAssignmentField
