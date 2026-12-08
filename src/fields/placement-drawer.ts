import type { UIField } from 'payload'

/**
 * BR-PLC-05: Shared Payload Admin UI field ("Hiển thị ở đâu") mounted in the sidebar of
 * Course, Post, Project, Page, and Service edit views. Reads/writes directly to `placement-items`.
 */
export function createPlacementDrawerField(): UIField {
  return {
    name: 'placementDrawer',
    type: 'ui',
    label: 'Hiển thị ở đâu',
    admin: {
      position: 'sidebar',
      disableListColumn: true,
      components: {
        Field: './components/admin/PlacementDrawerField#PlacementDrawerField',
      },
    },
  }
}
