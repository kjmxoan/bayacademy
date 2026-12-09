import type { ServerProps } from 'payload'
import React from 'react'

import { getCrmDashboardAlerts } from '@/lib/crm-dashboard'

import { CrmDashboardAlertsClient } from './CrmDashboardAlertsClient'

export async function CrmDashboardAlerts({ payload, user }: ServerProps) {
  if (!user || user.active === false) {
    return null
  }

  const initialData = await getCrmDashboardAlerts(payload, {
    user,
  })

  if (!initialData) {
    return null
  }

  return <CrmDashboardAlertsClient initialData={initialData} />
}

export default CrmDashboardAlerts
