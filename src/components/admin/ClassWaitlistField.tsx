import type { UIFieldServerProps } from 'payload'
import React from 'react'

import { isAdminUser } from '@/access'
import { getClassWaitlistCallList } from '@/lib/waitlist-class'

import { ClassWaitlistCallListClient } from './ClassWaitlistCallListClient'
import { ClassWaitlistPrefillClient } from './ClassWaitlistPrefillClient'

export async function ClassWaitlistField({ id, payload, req }: UIFieldServerProps) {
  const user = req?.user
  if (!user || user.active === false) {
    return null
  }

  // On Class create screen: only Admins may initialize verified waitlist prefill + origin token
  if (id === undefined || id === null || id === '') {
    if (!isAdminUser(user)) {
      return null
    }
    return <ClassWaitlistPrefillClient />
  }

  // On Class edit screen: show live calling list for Admin & Consultant (Editor receives null)
  const callList = await getClassWaitlistCallList(payload, {
    classId: id,
    user,
  })

  if (!callList) {
    return null
  }

  return <ClassWaitlistCallListClient initialData={callList} />
}

export default ClassWaitlistField
