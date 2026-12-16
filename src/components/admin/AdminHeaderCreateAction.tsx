import type { ServerProps } from 'payload'
import React from 'react'

import { buildHeaderCreateMenuItems } from '@/lib/admin-ui-helpers'

import { AdminHeaderCreateMenuClient } from './AdminHeaderCreateMenuClient'

type HeaderActionProps = Partial<ServerProps> & {
  viewType?: string
}

/**
 * UX-10: Top-bar navy "+ Thêm mới" dropdown action.
 * Renders strictly on the Dashboard (`viewType === 'dashboard'`) with role-aware links.
 */
export function AdminHeaderCreateAction(props: HeaderActionProps) {
  if (props.viewType !== 'dashboard') {
    return null
  }

  const items = buildHeaderCreateMenuItems(props.user)
  if (items.length === 0) {
    return null
  }

  return <AdminHeaderCreateMenuClient items={items} />
}

export default AdminHeaderCreateAction
