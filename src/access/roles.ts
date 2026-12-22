export const USER_ROLES = ['admin', 'consultant', 'editor'] as const

export type UserRole = (typeof USER_ROLES)[number]

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Quản trị viên',
  consultant: 'Tư vấn viên',
  editor: 'Biên tập viên',
}

export const USER_ROLE_OPTIONS = USER_ROLES.map((value) => ({
  label: USER_ROLE_LABELS[value],
  value,
}))

interface UserLike {
  id?: number | string
  collection?: unknown
  roles?: unknown
  active?: unknown
}

function asUserLike(user: unknown): UserLike | null {
  if (typeof user !== 'object' || user === null) {
    return null
  }
  return user as UserLike
}

function isUserRole(value: unknown): value is UserRole {
  return typeof value === 'string' && (USER_ROLES as readonly string[]).includes(value)
}

export function isActiveUser(user: unknown): boolean {
  const candidate = asUserLike(user)
  if (!candidate) {
    return false
  }
  return candidate.active !== false
}

export function isStudentUser(user: unknown): boolean {
  const candidate = asUserLike(user)
  if (!candidate || candidate.collection !== 'students') {
    return false
  }
  if (candidate.active === false) {
    return false
  }
  return candidate.id !== undefined && candidate.id !== null
}

export function getUserRoles(user: unknown): UserRole[] {
  const candidate = asUserLike(user)
  if (
    !candidate ||
    candidate.collection === 'students' ||
    !isActiveUser(candidate) ||
    !Array.isArray(candidate.roles)
  ) {
    return []
  }
  return candidate.roles.filter(isUserRole)
}

export function hasRole(user: unknown, role: UserRole): boolean {
  return getUserRoles(user).includes(role)
}

export function hasAnyRole(user: unknown, roles: readonly UserRole[]): boolean {
  const userRoles = getUserRoles(user)
  return roles.some((role) => userRoles.includes(role))
}

export function isAdminUser(user: unknown): boolean {
  return hasRole(user, 'admin')
}

export function isConsultantUser(user: unknown): boolean {
  return hasRole(user, 'consultant')
}

export function isEditorUser(user: unknown): boolean {
  return hasRole(user, 'editor')
}

export function isStaffUser(user: unknown): boolean {
  return hasAnyRole(user, USER_ROLES)
}
