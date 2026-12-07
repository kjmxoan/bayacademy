/**
 * Standardized Vietnamese Admin menu groups organized by the 5 architectural layers
 * in docs/02-domain-model.md plus System.
 */
export const ADMIN_GROUPS = {
  CONTENT: 'Nội dung',
  TAXONOMY: 'Phân loại',
  PLACEMENT: 'Hiển thị',
  NAVIGATION: 'Điều hướng',
  COMMERCE_CRM: 'Đăng ký & CRM',
  SYSTEM: 'Hệ thống',
} as const

export type AdminGroup = (typeof ADMIN_GROUPS)[keyof typeof ADMIN_GROUPS]

export const ADMIN_GROUP_LIST: readonly AdminGroup[] = Object.values(ADMIN_GROUPS)
