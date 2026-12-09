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

  const stateKey = initialState
    ? [
        String(initialState.registrationId),
        initialState.currentStatus,
        String(initialState.canAct),
        String(initialState.currentClassId ?? ''),
        String(initialState.paymentSummary?.totalPaidVnd ?? ''),
        String(initialState.paymentSummary?.remainingVnd ?? ''),
      ].join(':')
    : String(id)

  return (
    <RegistrationTransitionClient key={stateKey} initialDocId={id} initialState={initialState} />
  )
}

export default RegistrationTransitionField
