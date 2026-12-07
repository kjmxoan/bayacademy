import {
  activeOrStaff,
  anyone,
  canAccessAdmin,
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
  read: isAdminOrConsultant,
  create: isAdminOrConsultant,
  update: canEditRegistration,
  delete: isAdmin,
}

export const registrationActivityAccess = {
  read: isAdminOrConsultant,
  create: isAdminOrConsultant,
  update: nobody,
  delete: nobody,
}

export const paymentAccess = {
  read: isAdminOrConsultant,
  create: isAdminOrConsultant,
  update: isAdmin,
  delete: isAdmin,
}

export const userAccess = {
  admin: canAccessAdmin,
  read: isAdminOrSelf,
  create: isAdmin,
  update: isAdminOrSelf,
  delete: isAdmin,
}
