import type { ServerComponentProps } from 'payload'
import React from 'react'

import { formatUserRoleLabel } from '@/lib/admin-ui-helpers'
import { getAvatarColorForUser, getUserInitials } from '@/lib/branding'

/**
 * Gravatar-free Admin account chip (`admin.avatar.Component`).
 * Renders the circular initials badge (`data-testid="admin-user-avatar"`) paired with
 * the user's display name and Vietnamese role label on every admin page.
 */
export function AdminUserAvatar(props: Partial<ServerComponentProps>) {
  const user = props.user as
    { id?: number | string; name?: unknown; email?: unknown; roles?: unknown } | undefined
  const name = typeof user?.name === 'string' && user.name.trim() ? user.name.trim() : null
  const email = typeof user?.email === 'string' && user.email.trim() ? user.email.trim() : null
  const initials = getUserInitials(name, email)
  const swatch = getAvatarColorForUser(user?.id)
  const displayName = name || (email ? email.split('@')[0] : null) || 'Tài khoản quản trị'
  const roleLabel = formatUserRoleLabel(user?.roles)

  return (
    <span className="bay-admin-account-chip" data-testid="admin-account-chip" title={displayName}>
      <span
        className="bay-admin-user-avatar"
        style={{
          backgroundColor: swatch.bg,
          color: swatch.fg,
        }}
        aria-label={displayName}
        data-testid="admin-user-avatar"
      >
        {initials}
      </span>
      <span className="bay-admin-account-meta">
        <span className="bay-admin-account-name">{displayName}</span>
        <span className="bay-admin-account-role">{roleLabel}</span>
      </span>
    </span>
  )
}

export default AdminUserAvatar
