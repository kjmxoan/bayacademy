import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

import {
  hasAnyRole,
  isAdminUser,
  isConsultantUser,
  isEditorUser,
  isStaffUser,
  isStudentUser,
} from './roles'

export const anyone: Access = () => true

export const nobody: Access = () => false

export const nobodyField: FieldAccess = () => false

export const isAdmin: Access = ({ req }) => isAdminUser(req.user)

export const isAdminField: FieldAccess = ({ req }) => isAdminUser(req.user)

export const isStaffField: FieldAccess = ({ req }) => isStaffUser(req.user)

export const isEditorOrAdminField: FieldAccess = ({ req }) =>
  hasAnyRole(req.user, ['admin', 'editor'])

export const isAdminOrConsultantField: FieldAccess = ({ req }) =>
  hasAnyRole(req.user, ['admin', 'consultant'])

export const isAdminOrConsultant: Access = ({ req }) =>
  hasAnyRole(req.user, ['admin', 'consultant'])

export const isEditorOrAdmin: Access = ({ req }) => hasAnyRole(req.user, ['admin', 'editor'])

export const isStaff: Access = ({ req }) => isStaffUser(req.user)

export const canAccessAdmin = ({ req }: { req: PayloadRequest }): boolean => isStaffUser(req.user)

export const isAdminOrSelf: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isStaffUser(req.user) && req.user?.id !== undefined) {
    return {
      id: {
        equals: req.user.id,
      },
    }
  }
  return false
}

export const publishedOnly: Access = () => ({
  _status: {
    equals: 'published',
  },
})

export const publishedOrStaff: Access = ({ req }) => {
  if (isStaffUser(req.user)) {
    return true
  }
  return {
    _status: {
      equals: 'published',
    },
  }
}

export const visibleOrStaff: Access = ({ req }) => {
  if (isStaffUser(req.user)) {
    return true
  }
  return {
    visible: {
      equals: true,
    },
  }
}

export const activeOrStaff: Access = ({ req }) => {
  if (isStaffUser(req.user)) {
    return true
  }
  return {
    active: {
      equals: true,
    },
  }
}

export const canDeleteDraftOrAdmin: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isEditorUser(req.user)) {
    return {
      _status: {
        equals: 'draft',
      },
    }
  }
  return false
}

export const isStaffOrSelfStudent: Access = ({ req }) => {
  if (isStaffUser(req.user)) {
    return true
  }
  if (isStudentUser(req.user) && req.user?.id !== undefined) {
    return {
      id: {
        equals: req.user.id,
      },
    }
  }
  return false
}

export const isAdminOrSelfStudent: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isStudentUser(req.user) && req.user?.id !== undefined) {
    return {
      id: {
        equals: req.user.id,
      },
    }
  }
  return false
}

/**
 * Contact requests are strictly staff CRM records (admin/consultant only; never accessible to students).
 */
export const canAccessContactRequest: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isConsultantUser(req.user) && req.user?.id !== undefined) {
    return {
      or: [
        {
          assignedTo: {
            equals: req.user.id,
          },
        },
        {
          assignedTo: {
            exists: false,
          },
        },
      ],
    }
  }
  return false
}

/**
 * BR-REG-07 / AC-REG-11 / ACC-01:
 * - Admin: full read access.
 * - Consultants: own assigned registrations and unassigned registrations.
 * - Authenticated Students: strictly their own linked registrations (`student === self.id`), read-only.
 */
export const canAccessRegistration: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isConsultantUser(req.user) && req.user?.id !== undefined) {
    const consultantWhere: Where = {
      or: [
        {
          assignedTo: {
            equals: req.user.id,
          },
        },
        {
          assignedTo: {
            exists: false,
          },
        },
      ],
    }
    return consultantWhere
  }
  if (isStudentUser(req.user) && req.user?.id !== undefined) {
    const studentWhere: Where = {
      student: {
        equals: req.user.id,
      },
    }
    return studentWhere
  }
  return false
}

/**
 * BR-REG-07 / AC-REG-11 / E5-06: Consultants may ONLY EDIT registrations assigned to themselves.
 * Unassigned registrations remain read-only until claimed via "Nhận phiếu".
 */
export const canEditRegistration: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isConsultantUser(req.user) && req.user?.id !== undefined) {
    return {
      assignedTo: {
        equals: req.user.id,
      },
    }
  }
  return false
}

export const canAccessRelatedRegistrationRecord: Access = ({ req }) => {
  if (isAdminUser(req.user)) {
    return true
  }
  if (isConsultantUser(req.user) && req.user?.id !== undefined) {
    return {
      or: [
        {
          'registration.assignedTo': {
            equals: req.user.id,
          },
        },
        {
          'registration.assignedTo': {
            exists: false,
          },
        },
      ],
    }
  }
  return false
}
