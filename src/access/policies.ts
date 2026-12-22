import type { AccessArgs } from 'payload'

import {
  activeOrStaff,
  anyone,
  canAccessAdmin,
  canAccessContactRequest,
  canAccessRegistration,
  canAccessRelatedRegistrationRecord,
  canDeleteDraftOrAdmin,
  canEditRegistration,
  isAdmin,
  isAdminOrConsultant,
  isAdminOrSelf,
  isAdminOrSelfStudent,
  isEditorOrAdmin,
  isStaffOrSelfStudent,
  nobody,
  publishedOrStaff,
  visibleOrStaff,
} from './predicates'
import { isStaffUser } from './roles'

/** Access presets aligned with docs/05-roles-permissions.md */
export const contentAccess = {
  read: publishedOrStaff,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: canDeleteDraftOrAdmin,
}

export const classAccess = {
  read: publishedOrStaff,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isAdmin,
}

export const mediaAccess = {
  read: anyone,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isAdmin,
}

/**
 * UX-04 — Background videos (separate from image `media`):
 * Admin & Editor: CRUD; Consultant: read-only; Public: read static video file via URL only.
 */
export const backgroundVideoAccess = {
  read: ({ isReadingStaticFile, req }: AccessArgs) =>
    isReadingStaticFile === true || isStaffUser(req.user),
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isEditorOrAdmin,
}

export const taxonomyAccess = {
  read: visibleOrStaff,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isAdmin,
}

export const locationAccess = {
  read: activeOrStaff,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isAdmin,
}

export const placementAccess = {
  read: isEditorOrAdmin,
  create: isEditorOrAdmin,
  update: isEditorOrAdmin,
  delete: isEditorOrAdmin,
}

export const navigationGlobalAccess = {
  read: isEditorOrAdmin,
  update: isEditorOrAdmin,
}

export const redirectAccess = {
  read: isEditorOrAdmin,
  create: isAdmin,
  update: isEditorOrAdmin,
  delete: isAdmin,
}

export const siteSettingsAccess = {
  read: isAdminOrConsultant,
  update: isAdmin,
}

export const registrationAccess = {
  read: canAccessRegistration,
  create: isAdminOrConsultant,
  update: canEditRegistration,
  delete: isAdmin,
}

export const contactRequestAccess = {
  read: canAccessContactRequest,
  create: isAdminOrConsultant,
  update: canEditRegistration,
  delete: isAdmin,
}

export const registrationActivityAccess = {
  read: canAccessRelatedRegistrationRecord,
  create: isAdminOrConsultant,
  update: nobody,
  delete: nobody,
}

export const paymentAccess = {
  read: canAccessRelatedRegistrationRecord,
  create: isAdminOrConsultant,
  update: isAdmin,
  delete: nobody,
}

export const privacyAuditLogAccess = {
  read: isAdmin,
  create: nobody,
  update: nobody,
  delete: nobody,
}

export const systemAuditLogAccess = {
  read: isAdmin,
  create: nobody,
  update: nobody,
  delete: nobody,
}

export const userAccess = {
  admin: canAccessAdmin,
  read: isAdminOrSelf,
  create: isAdmin,
  update: isAdminOrSelf,
  delete: isAdmin,
}

/**
 * ACC-01: Student accounts are strictly separated from admin `users`:
 * - Students NEVER access `/admin` (`admin: nobody`).
 * - Students read/update ONLY their own profile (sensitive fields locked to admin at field level).
 * - Admin & staff read all students; only Admin creates (via admin) or deletes.
 */
export const studentAccess = {
  admin: (_args: { req: AccessArgs['req'] }): boolean => false,
  read: isStaffOrSelfStudent,
  create: isAdmin,
  update: isAdminOrSelfStudent,
  delete: isAdmin,
}
