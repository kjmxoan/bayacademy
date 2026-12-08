import type { UIFieldServerProps } from 'payload'
import React from 'react'

import { type ClassCancelPanelState, getClassCancelPanelState } from '@/lib/class-cancellation'

import { ClassCancelClient } from './ClassCancelClient'

export async function ClassCancelField({ id, payload, req }: UIFieldServerProps) {
  if (id === undefined || id === null || id === '') {
    return null
  }

  let initialState: ClassCancelPanelState | null = null
  try {
    initialState = await getClassCancelPanelState(payload, {
      classId: id,
      user: req.user,
    })
  } catch {
    initialState = null
  }

  if (!initialState) {
    return null
  }

  return <ClassCancelClient initialDocId={id} initialState={initialState} />
}

export default ClassCancelField
