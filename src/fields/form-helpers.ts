import type { UIField } from 'payload'

export const PUBLISHED_SLUG_WARNING_MESSAGE =
  'Đổi đường dẫn sẽ làm link cũ hỏng nếu chưa tạo chuyển hướng'

/**
 * UX-07: Shared UI-only sidebar metadata card showing publish status and Vietnam timestamps.
 * Never affects database schema.
 */
export function createDocumentMetaSidebarField(): UIField {
  return {
    name: 'documentMetaSidebar',
    type: 'ui',
    label: 'Thông tin xuất bản',
    admin: {
      position: 'sidebar',
      disableListColumn: true,
      components: {
        Field: './components/admin/DocumentMetaSidebarField#DocumentMetaSidebarField',
      },
    },
  }
}

/**
 * UX-07: Shared UI-only warning placed directly under `slug` in the right sidebar
 * when editing a published document.
 */
export function createPublishedSlugWarningField(): UIField {
  return {
    name: 'publishedSlugWarning',
    type: 'ui',
    label: 'Cảnh báo đổi đường dẫn',
    admin: {
      position: 'sidebar',
      disableListColumn: true,
      components: {
        Field: './components/admin/PublishedSlugWarningField#PublishedSlugWarningField',
      },
    },
  }
}

/**
 * UX-07: Subtle helper box inside tabs that hold mostly conditional or internal settings.
 */
export function createTabHintField(params: {
  name: string
  title?: string
  description: string
  linkHref?: string
  linkLabel?: string
}): UIField {
  return {
    name: params.name,
    type: 'ui',
    label: params.title ?? params.description,
    admin: {
      disableListColumn: true,
      custom: {
        ...(params.title ? { title: params.title } : {}),
        description: params.description,
        ...(params.linkHref ? { linkHref: params.linkHref } : {}),
        ...(params.linkLabel ? { linkLabel: params.linkLabel } : {}),
      },
      components: {
        Field: './components/admin/TabHintField#TabHintField',
      },
    },
  }
}

/**
 * OPS-02: Shared UI-only "Học viên của lớp" panel rendered inside Tab 1 of Class edit form.
 * Never creates database columns; enforces RBAC server-side inside ClassStudentsField.
 */
export function createClassStudentsPanelField(): UIField {
  return {
    name: 'classStudentsPanel',
    type: 'ui',
    label: 'Học viên của lớp',
    admin: {
      disableListColumn: true,
      components: {
        Field: './components/admin/ClassStudentsField#ClassStudentsField',
      },
    },
  }
}

export const VIEW_ON_WEB_EDIT_COMPONENTS = {
  PreviewButton: './components/admin/ViewOnWebButton#ViewOnWebButton',
} as const
