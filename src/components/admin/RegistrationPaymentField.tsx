import type { UIFieldServerProps } from 'payload'
import React from 'react'

import {
  getRegistrationPaymentPanelState,
  type RegistrationPaymentPanelState,
} from '@/lib/registration-payments'
import { getVnDateParts } from '@/lib/time'

import { RegistrationPaymentClient } from './RegistrationPaymentClient'

function formatVnDateTimeLocalInput(date: Date): string {
  const parts = getVnDateParts(date)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${String(parts.year).padStart(4, '0')}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export async function RegistrationPaymentField({ id, payload, req }: UIFieldServerProps) {
  const defaultPaidAtVn = formatVnDateTimeLocalInput(new Date())

  if (id === undefined || id === null || id === '') {
    return (
      <RegistrationPaymentClient
        initialDocId={null}
        initialState={null}
        defaultPaidAtVn={defaultPaidAtVn}
      />
    )
  }

  let initialState: RegistrationPaymentPanelState | null = null
  try {
    initialState = await getRegistrationPaymentPanelState(payload, {
      registrationId: id,
      user: req.user,
    })
  } catch {
    initialState = null
  }

  const stateKey = initialState
    ? [
        String(initialState.registrationId),
        initialState.status,
        String(initialState.summary.amountDueVnd),
        String(initialState.canRecordPayment),
        String(initialState.bankConfigured),
      ].join(':')
    : String(id)

  return (
    <RegistrationPaymentClient
      key={stateKey}
      initialDocId={id}
      initialState={initialState}
      defaultPaidAtVn={defaultPaidAtVn}
    />
  )
}

export default RegistrationPaymentField
