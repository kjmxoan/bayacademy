import type { Field } from 'payload'
import { describe, expect, it } from 'vitest'

import { ADMIN_GROUP_LIST, ADMIN_GROUPS } from '@/collections/admin-groups'

/**
 * Payload auto-injected system/auth/upload fields that Payload localizes via @payloadcms/translations/languages/vi.
 */
const PAYLOAD_INTERNAL_FIELD_NAMES = new Set([
  'id',
  'createdAt',
  'updatedAt',
  '_status',
  'deletedAt',
  // Auth built-ins
  'email',
  'password',
  'resetPasswordToken',
  'resetPasswordExpiration',
  'resetPasswordRequestedAt',
  'salt',
  'hash',
  'loginAttempts',
  'lockUntil',
  'sessions',
  // Upload built-ins
  'url',
  'thumbnailURL',
  'filename',
  'mimeType',
  'filesize',
  'width',
  'height',
  'focalX',
  'focalY',
  'sizes',
])

const FORBIDDEN_ENGLISH_LABELS = new Set([
  'title',
  'meta title',
  'meta description',
  'meta image',
  'description',
  'slug',
  'name',
  'summary',
  'body',
  'content',
  'image',
  'author',
  'course',
  'class',
  'location',
  'capacity',
  'price',
  'status',
  'active',
  'roles',
  'question',
  'answer',
  'excerpt',
  'cover',
  'quote',
  'rating',
  'avatar',
  'photo',
  'alt',
  'bio',
  'kind',
  'city',
  'address',
  'faq',
])

interface FieldViolation {
  path: string
  issue: string
}

function getStringLabel(label: unknown): string | undefined {
  if (typeof label === 'string') {
    return label.trim()
  }
  if (typeof label === 'object' && label !== null && 'vi' in label) {
    const viVal = (label as { vi?: unknown }).vi
    if (typeof viVal === 'string') {
      return viVal.trim()
    }
  }
  return undefined
}

function auditFields(fields: Field[], prefix: string, violations: FieldViolation[]): void {
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const tabLabel = getStringLabel(tab.label)
        if (!tabLabel) {
          violations.push({ path: `${prefix}.[tab]`, issue: 'missing tab label' })
        } else if (FORBIDDEN_ENGLISH_LABELS.has(tabLabel.toLowerCase())) {
          violations.push({
            path: `${prefix}.[tab:${tabLabel}]`,
            issue: `untranslated English tab label "${tabLabel}"`,
          })
        }
        auditFields(tab.fields, `${prefix}.${tabLabel ?? 'tab'}`, violations)
      }
      continue
    }

    if (field.type === 'row' || field.type === 'collapsible') {
      auditFields(field.fields, prefix, violations)
      continue
    }

    if (field.type === 'ui') {
      continue
    }

    if (!('name' in field) || !field.name) {
      continue
    }

    if (PAYLOAD_INTERNAL_FIELD_NAMES.has(field.name)) {
      continue
    }

    const fieldPath = `${prefix}.${field.name}`
    const labelText = getStringLabel('label' in field ? field.label : undefined)

    if (!labelText) {
      violations.push({ path: fieldPath, issue: 'missing Vietnamese label' })
    } else if (FORBIDDEN_ENGLISH_LABELS.has(labelText.toLowerCase())) {
      violations.push({
        path: fieldPath,
        issue: `untranslated English label "${labelText}"`,
      })
    }

    const descriptionText = getStringLabel(field.admin?.description)
    if (!descriptionText) {
      violations.push({ path: fieldPath, issue: 'missing Vietnamese admin.description' })
    }

    if (field.type === 'select' && Array.isArray(field.options)) {
      for (const opt of field.options) {
        if (typeof opt === 'string') {
          violations.push({
            path: `${fieldPath}.option(${opt})`,
            issue: 'select option uses raw string instead of Vietnamese label object',
          })
        } else {
          const optLabel = getStringLabel(opt.label)
          if (!optLabel || optLabel.toLowerCase() === String(opt.value).toLowerCase()) {
            violations.push({
              path: `${fieldPath}.option(${String(opt.value)})`,
              issue: `select option missing Vietnamese label (got "${optLabel ?? ''}")`,
            })
          }
        }
      }
    }

    if (field.type === 'group' || field.type === 'array') {
      auditFields(field.fields, fieldPath, violations)
    }
  }
}

describe('E1-05 / UX-06 / ACC-01 — Vietnamese Admin UI localization, usage-frequency menu groups, and field labels/descriptions', () => {
  it('defines the Vietnamese ADMIN_GROUPS in usage-frequency order (including Học viên & Đăng ký for ACC-01)', () => {
    expect(ADMIN_GROUPS).toEqual({
      ENROLLMENT: 'Tuyển sinh',
      STUDENTS: 'Học viên & Đăng ký',
      COURSES_CLASSES: 'Khóa học & Lớp',
      WEBSITE_CONTENT: 'Nội dung website',
      SETTINGS: 'Cài đặt',
      ADVANCED: 'Nâng cao',
    })
    expect(ADMIN_GROUP_LIST).toEqual([
      'Tuyển sinh',
      'Học viên & Đăng ký',
      'Khóa học & Lớp',
      'Nội dung website',
      'Cài đặt',
      'Nâng cao',
    ])
  })

  it('configures Payload Admin i18n with Vietnamese as default language', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    expect(config.i18n.fallbackLanguage).toBe('vi')
    expect(config.i18n.supportedLanguages).toHaveProperty('vi')
  })

  it('ensures every collection and every custom field has a Vietnamese label, description, and valid Admin group', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    const allowedGroups = new Set<string>(ADMIN_GROUP_LIST)
    const userCollections = config.collections.filter((c) => !c.slug.startsWith('payload-'))
    expect(userCollections.length).toBeGreaterThanOrEqual(10)

    const violations: FieldViolation[] = []

    for (const collection of userCollections) {
      const singular = getStringLabel(collection.labels?.singular)
      const plural = getStringLabel(collection.labels?.plural)
      if (!singular || singular.toLowerCase() === collection.slug.toLowerCase()) {
        violations.push({
          path: `collection:${collection.slug}`,
          issue: `missing/untranslated singular label "${singular ?? ''}"`,
        })
      }
      if (!plural || plural.toLowerCase() === collection.slug.toLowerCase()) {
        violations.push({
          path: `collection:${collection.slug}`,
          issue: `missing/untranslated plural label "${plural ?? ''}"`,
        })
      }

      const group = getStringLabel(collection.admin?.group)
      if (!group || !allowedGroups.has(group)) {
        violations.push({
          path: `collection:${collection.slug}`,
          issue: `invalid admin.group "${group ?? ''}" (must be one of ${ADMIN_GROUP_LIST.join(', ')})`,
        })
      }

      const desc = getStringLabel(collection.admin?.description)
      if (!desc) {
        violations.push({
          path: `collection:${collection.slug}`,
          issue: 'missing Vietnamese admin.description',
        })
      }

      auditFields(collection.fields, `collection:${collection.slug}`, violations)
    }

    expect(violations).toEqual([])
  })

  it('ensures every global and every global field has a Vietnamese label, description, and valid Admin group', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const config = await configPromise

    const allowedGroups = new Set<string>(ADMIN_GROUP_LIST)
    expect(config.globals.length).toBeGreaterThanOrEqual(1)

    const violations: FieldViolation[] = []

    for (const globalConfig of config.globals) {
      const label = getStringLabel(globalConfig.label)
      if (!label || label.toLowerCase() === globalConfig.slug.toLowerCase()) {
        violations.push({
          path: `global:${globalConfig.slug}`,
          issue: `missing/untranslated label "${label ?? ''}"`,
        })
      }

      const group = getStringLabel(globalConfig.admin?.group)
      if (!group || !allowedGroups.has(group)) {
        violations.push({
          path: `global:${globalConfig.slug}`,
          issue: `invalid admin.group "${group ?? ''}"`,
        })
      }

      const desc = getStringLabel(globalConfig.admin?.description)
      if (!desc) {
        violations.push({
          path: `global:${globalConfig.slug}`,
          issue: 'missing Vietnamese admin.description',
        })
      }

      auditFields(globalConfig.fields, `global:${globalConfig.slug}`, violations)
    }

    expect(violations).toEqual([])
  })
})
