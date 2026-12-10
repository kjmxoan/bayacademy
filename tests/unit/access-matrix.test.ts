import type { AccessArgs, Field, FieldAccessArgs, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import {
  activeOrStaff,
  canAccessAdmin,
  canAccessRegistration,
  canDeleteDraftOrAdmin,
  canEditRegistration,
  classAccess,
  contentAccess,
  hasAnyRole,
  hasRole,
  isAdmin,
  isAdminOrConsultant,
  isAdminOrSelf,
  isEditorOrAdmin,
  isStaff,
  locationAccess,
  mediaAccess,
  navigationGlobalAccess,
  paymentAccess,
  placementAccess,
  privacyAuditLogAccess,
  publishedOnly,
  publishedOrStaff,
  redirectAccess,
  registrationAccess,
  registrationActivityAccess,
  siteSettingsAccess,
  taxonomyAccess,
  userAccess,
  USER_ROLES,
  visibleOrStaff,
} from '@/access'
import { MIN_PASSWORD_LENGTH, validatePasswordStrength } from '@/access/password'
import { Payments } from '@/collections/Payments'
import { PrivacyAuditLogs } from '@/collections/PrivacyAuditLogs'
import { RegistrationActivities } from '@/collections/RegistrationActivities'
import { Registrations } from '@/collections/Registrations'
import { StudentStories } from '@/collections/StudentStories'

interface MockUser {
  id: number
  email: string
  roles: string[]
  active: boolean
}

function makeArgs(user: MockUser | null): AccessArgs {
  return { req: { user } as unknown as PayloadRequest }
}

const adminUser: MockUser = {
  id: 1,
  email: 'admin@bayacademy.com.vn',
  roles: ['admin'],
  active: true,
}
const consultantUser: MockUser = {
  id: 2,
  email: 'consultant@bayacademy.com.vn',
  roles: ['consultant'],
  active: true,
}
const editorUser: MockUser = {
  id: 3,
  email: 'editor@bayacademy.com.vn',
  roles: ['editor'],
  active: true,
}
const multiRoleUser: MockUser = {
  id: 4,
  email: 'multi@bayacademy.com.vn',
  roles: ['consultant', 'editor'],
  active: true,
}
const inactiveAdmin: MockUser = {
  id: 5,
  email: 'inactive@bayacademy.com.vn',
  roles: ['admin'],
  active: false,
}

describe('E0-05 — Role helpers & permission matrix (docs/05-roles-permissions.md)', () => {
  it('defines exact phase-1 roles and enforces active status in role checks', () => {
    expect(USER_ROLES).toEqual(['admin', 'consultant', 'editor'])

    expect(hasRole(adminUser, 'admin')).toBe(true)
    expect(hasRole(consultantUser, 'admin')).toBe(false)
    expect(hasRole(multiRoleUser, 'consultant')).toBe(true)
    expect(hasRole(multiRoleUser, 'editor')).toBe(true)
    expect(hasAnyRole(editorUser, ['admin', 'editor'])).toBe(true)
    expect(hasAnyRole(consultantUser, ['admin', 'editor'])).toBe(false)

    // Deactivated users lose all permissions
    expect(hasRole(inactiveAdmin, 'admin')).toBe(false)
    expect(hasAnyRole(inactiveAdmin, USER_ROLES)).toBe(false)
    expect(hasRole(null, 'admin')).toBe(false)
  })

  it('enforces core access predicates across allowed and denied actors', () => {
    expect(isAdmin(makeArgs(adminUser))).toBe(true)
    expect(isAdmin(makeArgs(consultantUser))).toBe(false)
    expect(isAdmin(makeArgs(editorUser))).toBe(false)
    expect(isAdmin(makeArgs(inactiveAdmin))).toBe(false)
    expect(isAdmin(makeArgs(null))).toBe(false)

    expect(isAdminOrConsultant(makeArgs(adminUser))).toBe(true)
    expect(isAdminOrConsultant(makeArgs(consultantUser))).toBe(true)
    expect(isAdminOrConsultant(makeArgs(multiRoleUser))).toBe(true)
    expect(isAdminOrConsultant(makeArgs(editorUser))).toBe(false)
    expect(isAdminOrConsultant(makeArgs(null))).toBe(false)

    expect(isEditorOrAdmin(makeArgs(adminUser))).toBe(true)
    expect(isEditorOrAdmin(makeArgs(editorUser))).toBe(true)
    expect(isEditorOrAdmin(makeArgs(multiRoleUser))).toBe(true)
    expect(isEditorOrAdmin(makeArgs(consultantUser))).toBe(false)
    expect(isEditorOrAdmin(makeArgs(null))).toBe(false)

    expect(isStaff(makeArgs(adminUser))).toBe(true)
    expect(isStaff(makeArgs(consultantUser))).toBe(true)
    expect(isStaff(makeArgs(editorUser))).toBe(true)
    expect(isStaff(makeArgs(inactiveAdmin))).toBe(false)
    expect(isStaff(makeArgs(null))).toBe(false)

    expect(canAccessAdmin({ req: { user: adminUser } as unknown as PayloadRequest })).toBe(true)
    expect(canAccessAdmin({ req: { user: inactiveAdmin } as unknown as PayloadRequest })).toBe(
      false,
    )
    expect(canAccessAdmin({ req: { user: null } as unknown as PayloadRequest })).toBe(false)
  })

  it('returns proper query constraints for scoped access helpers', () => {
    expect(publishedOnly(makeArgs(null))).toEqual({ _status: { equals: 'published' } })

    expect(publishedOrStaff(makeArgs(consultantUser))).toBe(true)
    expect(publishedOrStaff(makeArgs(null))).toEqual({ _status: { equals: 'published' } })

    expect(visibleOrStaff(makeArgs(editorUser))).toBe(true)
    expect(visibleOrStaff(makeArgs(null))).toEqual({ visible: { equals: true } })

    expect(activeOrStaff(makeArgs(consultantUser))).toBe(true)
    expect(activeOrStaff(makeArgs(null))).toEqual({ active: { equals: true } })

    expect(isAdminOrSelf(makeArgs(adminUser))).toBe(true)
    expect(isAdminOrSelf(makeArgs(consultantUser))).toEqual({ id: { equals: 2 } })
    expect(isAdminOrSelf(makeArgs(editorUser))).toEqual({ id: { equals: 3 } })
    expect(isAdminOrSelf(makeArgs(inactiveAdmin))).toBe(false)
    expect(isAdminOrSelf(makeArgs(null))).toBe(false)

    expect(canDeleteDraftOrAdmin(makeArgs(adminUser))).toBe(true)
    expect(canDeleteDraftOrAdmin(makeArgs(editorUser))).toEqual({ _status: { equals: 'draft' } })
    expect(canDeleteDraftOrAdmin(makeArgs(consultantUser))).toBe(false)
    expect(canDeleteDraftOrAdmin(makeArgs(null))).toBe(false)

    expect(canAccessRegistration(makeArgs(adminUser))).toBe(true)
    expect(canAccessRegistration(makeArgs(consultantUser))).toEqual({
      or: [{ assignedTo: { equals: 2 } }, { assignedTo: { exists: false } }],
    })
    expect(canAccessRegistration(makeArgs(editorUser))).toBe(false)
    expect(canAccessRegistration(makeArgs(null))).toBe(false)

    // E5-06: Consultants may only edit registrations assigned to themselves; unassigned are read-only until claimed
    expect(canEditRegistration(makeArgs(adminUser))).toBe(true)
    expect(canEditRegistration(makeArgs(consultantUser))).toEqual({
      assignedTo: { equals: 2 },
    })
    expect(canEditRegistration(makeArgs(editorUser))).toBe(false)
    expect(canEditRegistration(makeArgs(null))).toBe(false)
  })

  it('matches every resource row of docs/05-roles-permissions.md', () => {
    // Content (courses, posts, services, people, testimonials, pages): admin CRUD, consultant R, editor CRU + D draft, guest R published
    expect(contentAccess.read(makeArgs(adminUser))).toBe(true)
    expect(contentAccess.read(makeArgs(consultantUser))).toBe(true)
    expect(contentAccess.read(makeArgs(null))).toEqual({ _status: { equals: 'published' } })
    expect(contentAccess.create(makeArgs(editorUser))).toBe(true)
    expect(contentAccess.create(makeArgs(consultantUser))).toBe(false)
    expect(contentAccess.delete(makeArgs(editorUser))).toEqual({ _status: { equals: 'draft' } })
    expect(contentAccess.delete(makeArgs(adminUser))).toBe(true)

    // Classes: admin CRUD, consultant R, editor CRU, guest R published
    expect(classAccess.delete(makeArgs(adminUser))).toBe(true)
    expect(classAccess.delete(makeArgs(editorUser))).toBe(false)
    expect(classAccess.update(makeArgs(editorUser))).toBe(true)
    expect(classAccess.update(makeArgs(consultantUser))).toBe(false)

    // Media: admin CRUD, consultant R, editor CRU, guest R
    expect(mediaAccess.read(makeArgs(null))).toBe(true)
    expect(mediaAccess.create(makeArgs(editorUser))).toBe(true)
    expect(mediaAccess.create(makeArgs(consultantUser))).toBe(false)
    expect(mediaAccess.delete(makeArgs(adminUser))).toBe(true)
    expect(mediaAccess.delete(makeArgs(editorUser))).toBe(false)

    // Taxonomy & locations: admin CRUD, consultant R, editor CRU, guest R visible/active
    expect(taxonomyAccess.read(makeArgs(null))).toEqual({ visible: { equals: true } })
    expect(taxonomyAccess.delete(makeArgs(editorUser))).toBe(false)
    expect(locationAccess.read(makeArgs(null))).toEqual({ active: { equals: true } })
    expect(locationAccess.create(makeArgs(editorUser))).toBe(true)

    // Placement (slots, placement-items): admin CRUD, editor CRUD, consultant/guest denied
    expect(placementAccess.delete(makeArgs(editorUser))).toBe(true)
    expect(placementAccess.read(makeArgs(consultantUser))).toBe(false)
    expect(placementAccess.read(makeArgs(null))).toBe(false)

    // Navigation & redirects: admin CRUD, editor RU, consultant/guest denied
    expect(navigationGlobalAccess.update(makeArgs(editorUser))).toBe(true)
    expect(navigationGlobalAccess.read(makeArgs(consultantUser))).toBe(false)
    expect(redirectAccess.create(makeArgs(adminUser))).toBe(true)
    expect(redirectAccess.create(makeArgs(editorUser))).toBe(false)
    expect(redirectAccess.update(makeArgs(editorUser))).toBe(true)
    expect(redirectAccess.delete(makeArgs(editorUser))).toBe(false)

    // Site settings: admin RU, consultant R, editor/guest denied
    expect(siteSettingsAccess.read(makeArgs(consultantUser))).toBe(true)
    expect(siteSettingsAccess.update(makeArgs(consultantUser))).toBe(false)
    expect(siteSettingsAccess.update(makeArgs(adminUser))).toBe(true)
    expect(siteSettingsAccess.read(makeArgs(editorUser))).toBe(false)

    // Registrations, activities, payments:
    // - Guest & editor: denied completely (AC-REG-12)
    // - Consultant: scoped read/update to own or unassigned registrations; create allowed; delete denied
    // - Activities: append-only (nobody can update/delete)
    // - Payments: no deletion by anyone (admin voids with reason via update)
    expect(registrationAccess.read(makeArgs(adminUser))).toBe(true)
    expect(registrationAccess.read(makeArgs(consultantUser))).toEqual({
      or: [{ assignedTo: { equals: 2 } }, { assignedTo: { exists: false } }],
    })
    expect(registrationAccess.update(makeArgs(adminUser))).toBe(true)
    expect(registrationAccess.update(makeArgs(consultantUser))).toEqual({
      assignedTo: { equals: 2 },
    })
    expect(registrationAccess.read(makeArgs(editorUser))).toBe(false)
    expect(registrationAccess.read(makeArgs(null))).toBe(false)
    expect(registrationAccess.delete(makeArgs(consultantUser))).toBe(false)
    expect(registrationAccess.delete(makeArgs(adminUser))).toBe(true)

    expect(registrationActivityAccess.read(makeArgs(adminUser))).toBe(true)
    expect(registrationActivityAccess.read(makeArgs(consultantUser))).toEqual({
      or: [
        { 'registration.assignedTo': { equals: 2 } },
        { 'registration.assignedTo': { exists: false } },
      ],
    })
    expect(registrationActivityAccess.read(makeArgs(editorUser))).toBe(false)
    expect(registrationActivityAccess.read(makeArgs(null))).toBe(false)
    expect(registrationActivityAccess.create(makeArgs(consultantUser))).toBe(true)
    expect(registrationActivityAccess.update(makeArgs(adminUser))).toBe(false)
    expect(registrationActivityAccess.delete(makeArgs(adminUser))).toBe(false)

    expect(paymentAccess.read(makeArgs(adminUser))).toBe(true)
    expect(paymentAccess.read(makeArgs(consultantUser))).toEqual({
      or: [
        { 'registration.assignedTo': { equals: 2 } },
        { 'registration.assignedTo': { exists: false } },
      ],
    })
    expect(paymentAccess.read(makeArgs(editorUser))).toBe(false)
    expect(paymentAccess.read(makeArgs(null))).toBe(false)
    expect(paymentAccess.create(makeArgs(consultantUser))).toBe(true)
    expect(paymentAccess.update(makeArgs(consultantUser))).toBe(false)
    expect(paymentAccess.update(makeArgs(adminUser))).toBe(true)
    expect(paymentAccess.delete(makeArgs(consultantUser))).toBe(false)
    expect(paymentAccess.delete(makeArgs(adminUser))).toBe(false)

    // Privacy audit logs (BR-PRV-02): admin read-only; immutable (nobody create/update/delete via API)
    expect(privacyAuditLogAccess.read(makeArgs(adminUser))).toBe(true)
    expect(privacyAuditLogAccess.read(makeArgs(consultantUser))).toBe(false)
    expect(privacyAuditLogAccess.read(makeArgs(editorUser))).toBe(false)
    expect(privacyAuditLogAccess.read(makeArgs(inactiveAdmin))).toBe(false)
    expect(privacyAuditLogAccess.read(makeArgs(null))).toBe(false)
    expect(privacyAuditLogAccess.create(makeArgs(adminUser))).toBe(false)
    expect(privacyAuditLogAccess.update(makeArgs(adminUser))).toBe(false)
    expect(privacyAuditLogAccess.delete(makeArgs(adminUser))).toBe(false)

    // Users: admin CRUD, consultant/editor RU self only (name, password), guest denied
    expect(userAccess.create(makeArgs(adminUser))).toBe(true)
    expect(userAccess.create(makeArgs(consultantUser))).toBe(false)
    expect(userAccess.update(makeArgs(adminUser))).toBe(true)
    expect(userAccess.update(makeArgs(consultantUser))).toEqual({ id: { equals: 2 } })
    expect(userAccess.update(makeArgs(editorUser))).toEqual({ id: { equals: 3 } })
    expect(userAccess.update(makeArgs(inactiveAdmin))).toBe(false)
    expect(userAccess.update(makeArgs(null))).toBe(false)
    expect(userAccess.delete(makeArgs(consultantUser))).toBe(false)
  })

  it('enforces minimum 12-character password policy per .agents/rules/security.md', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12)
    expect(validatePasswordStrength('short123')).toEqual({
      valid: false,
      message: 'Mật khẩu phải có ít nhất 12 ký tự.',
    })
    expect(validatePasswordStrength('12345678901')).toEqual({
      valid: false,
      message: 'Mật khẩu phải có ít nhất 12 ký tự.',
    })
    expect(validatePasswordStrength('StrongPass123!')).toEqual({ valid: true })
  })

  it('locks audit fields (actor, at, recordedBy) against post-create updates for all roles', () => {
    const findNamedField = (fields: Field[], name: string) =>
      fields.find((field) => 'name' in field && field.name === name)

    const actorField = findNamedField(RegistrationActivities.fields, 'actor')
    const atField = findNamedField(RegistrationActivities.fields, 'at')
    const recordedByField = findNamedField(Payments.fields, 'recordedBy')

    const auditFields = [
      { label: 'registration-activities.actor', field: actorField },
      { label: 'registration-activities.at', field: atField },
      { label: 'payments.recordedBy', field: recordedByField },
    ]

    for (const { field } of auditFields) {
      expect(field).toBeDefined()
      expect(field && 'access' in field && field.access?.update).toBeTypeOf('function')
      const updateCheck = field && 'access' in field ? field.access?.update : undefined
      for (const actor of [adminUser, consultantUser, editorUser, null]) {
        expect(
          updateCheck?.({ req: { user: actor } as unknown as PayloadRequest } as FieldAccessArgs),
        ).toBe(false)
      }
    }

    // E5-06: assignedTo field-level update access is restricted strictly to Admin
    const assignedToField = findNamedField(Registrations.fields, 'assignedTo')
    expect(assignedToField).toBeDefined()
    const assignedToUpdate =
      assignedToField && 'access' in assignedToField ? assignedToField.access?.update : undefined
    expect(assignedToUpdate).toBeTypeOf('function')
    expect(
      assignedToUpdate?.({
        req: { user: adminUser } as unknown as PayloadRequest,
      } as FieldAccessArgs),
    ).toBe(true)
    for (const denied of [consultantUser, editorUser, inactiveAdmin, null]) {
      expect(
        assignedToUpdate?.({
          req: { user: denied } as unknown as PayloadRequest,
        } as FieldAccessArgs),
      ).toBe(false)
    }

    // E7-03: PrivacyAuditLogs fields are immutable and StudentStories.studentPhone is never readable publicly
    const auditMaskedPhone = findNamedField(PrivacyAuditLogs.fields, 'maskedPhone')
    expect(
      auditMaskedPhone && 'access' in auditMaskedPhone
        ? auditMaskedPhone.access?.update
        : undefined,
    ).toBeTypeOf('function')
    expect(
      auditMaskedPhone && 'access' in auditMaskedPhone
        ? auditMaskedPhone.access?.update?.({
            req: { user: adminUser } as unknown as PayloadRequest,
          } as FieldAccessArgs)
        : true,
    ).toBe(false)

    const studentPhoneField = findNamedField(StudentStories.fields, 'studentPhone')
    expect(studentPhoneField).toBeDefined()
    const studentPhoneRead =
      studentPhoneField && 'access' in studentPhoneField
        ? studentPhoneField.access?.read
        : undefined
    expect(studentPhoneRead).toBeTypeOf('function')
    expect(
      studentPhoneRead?.({ req: { user: null } as unknown as PayloadRequest } as FieldAccessArgs),
    ).toBe(false)
    expect(
      studentPhoneRead?.({
        req: { user: adminUser } as unknown as PayloadRequest,
      } as FieldAccessArgs),
    ).toBe(true)
  })
})
