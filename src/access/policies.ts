import {
  activeOrStaff,
  anyone,
  canAccessAdmin,
  canAccessRegistration,
  canAccessRelatedRegistrationRecord,
  canDeleteDraftOrAdmin,
  canEditRegistration,
  isAdmin,
  isAdminOrConsultant,
  isAdminOrSelf,
  isEditorOrAdmin,
  nobody,
  publishedOrStaff,
  visibleOrStaff,
} from './predicates'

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

export const userAccess = {
  admin: canAccessAdmin,
  read: isAdminOrSelf,
  create: isAdmin,
  update: isAdminOrSelf,
  delete: isAdmin,
}
