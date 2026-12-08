import type { UIFieldServerProps } from 'payload'
import React from 'react'

import {
  getRegistrationTransitionPanelState,
  type RegistrationTransitionPanelState,
} from '@/lib/registration-transition'

import { RegistrationTransitionClient } from './RegistrationTransitionClient'

export async function RegistrationTransitionField({ id, payload, req }: UIFieldServerProps) {
  if (id === undefined || id === null || id === '') {
    return <RegistrationTransitionClient initialDocId={null} initialState={null} />
  }

  let initialState: RegistrationTransitionPanelState | null = null
  try {
    initialState = await getRegistrationTransitionPanelState(payload, {
      registrationId: id,
      user: req.user,
    })
  } catch {
    initialState = null
  }

  return <RegistrationTransitionClient initialDocId={id} initialState={initialState} />
}

export default RegistrationTransitionField
