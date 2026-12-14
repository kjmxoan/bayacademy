import type { ServerComponentProps } from 'payload'
import React from 'react'

import { getAvatarColorForUser, getUserInitials } from '@/lib/branding'

/**
 * Gravatar-free Admin account avatar (`admin.avatar.Component`).
 * Renders a circular badge with uppercase initials from the user's Vietnamese full name
 * and a deterministic WCAG AA background color derived from the user's immutable ID.
 */
export function AdminUserAvatar(props: Partial<ServerComponentProps>) {
  const user = props.user as { id?: number | string; name?: unknown; email?: unknown } | undefined
  const name = typeof user?.name === 'string' ? user.name : null
  const email = typeof user?.email === 'string' ? user.email : null
  const initials = getUserInitials(name, email)
  const swatch = getAvatarColorForUser(user?.id)
  const label = name?.trim() || email?.trim() || 'Tài khoản quản trị'

  return (
    <span
      className="bay-admin-user-avatar"
      style={{
        backgroundColor: swatch.bg,
        color: swatch.fg,
      }}
      title={label}
      aria-label={label}
      data-testid="admin-user-avatar"
    >
      {initials}
    </span>
  )
}

export default AdminUserAvatar
