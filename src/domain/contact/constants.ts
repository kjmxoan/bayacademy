export const CONTACT_REQUEST_TYPES = ['contact', 'complaint'] as const
export type ContactRequestType = (typeof CONTACT_REQUEST_TYPES)[number]

export interface ContactTabSearchParams {
  type?: string | string[]
  tab?: string | string[]
}

/**
 * Resolves the initial Contact/Complaint tab from URL query parameters.
 * Supports `?type=complaint` (UI-07 footer link) as well as legacy `?tab=complaint` (UI-06).
 */
export function resolveInitialContactTab(
  searchParams?: ContactTabSearchParams,
): ContactRequestType {
  const rawType = Array.isArray(searchParams?.type) ? searchParams?.type[0] : searchParams?.type
  const normalizedType = rawType?.trim().toLowerCase()
  if (normalizedType === 'complaint') {
    return 'complaint'
  }
  if (normalizedType === 'contact') {
    return 'contact'
  }

  const rawTab = Array.isArray(searchParams?.tab) ? searchParams?.tab[0] : searchParams?.tab
  return rawTab?.trim().toLowerCase() === 'complaint' ? 'complaint' : 'contact'
}

export type ContactRequestFieldName =
  | 'type'
  | 'fullName'
  | 'phone'
  | 'email'
  | 'subject'
  | 'message'
  | 'relatedRegistrationCode'
  | 'consentConfirmed'

export const CONTACT_REQUEST_STATUSES = ['new', 'in_progress', 'resolved', 'closed'] as const
export type ContactRequestStatus = (typeof CONTACT_REQUEST_STATUSES)[number]

export const CONTACT_REQUEST_SOURCES = [
  'web',
  'phone',
  'zalo',
  'facebook',
  'manual',
  'walk_in',
  'other',
] as const
export type ContactRequestSource = (typeof CONTACT_REQUEST_SOURCES)[number]

export const CONTACT_REQUEST_CODE_PREFIX = 'LH'
export const CONTACT_FULL_NAME_MIN_LENGTH = 2
export const CONTACT_FULL_NAME_MAX_LENGTH = 80
export const CONTACT_SUBJECT_MIN_LENGTH = 2
export const CONTACT_SUBJECT_MAX_LENGTH = 160
export const CONTACT_MESSAGE_MIN_LENGTH = 5
export const CONTACT_MESSAGE_MAX_LENGTH = 2000
export const CONTACT_RELATED_CODE_MAX_LENGTH = 40

export const CONTACT_REQUEST_TYPE_LABELS: Record<ContactRequestType, string> = {
  contact: 'Liên hệ',
  complaint: 'Khiếu nại',
}

export const CONTACT_REQUEST_TYPE_OPTIONS: ReadonlyArray<{
  label: string
  value: ContactRequestType
}> = [
  { label: 'Liên hệ', value: 'contact' },
  { label: 'Khiếu nại', value: 'complaint' },
]

export const CONTACT_REQUEST_STATUS_LABELS: Record<ContactRequestStatus, string> = {
  new: 'Mới tiếp nhận',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  closed: 'Đã đóng',
}

export const CONTACT_REQUEST_STATUS_OPTIONS: ReadonlyArray<{
  label: string
  value: ContactRequestStatus
}> = [
  { label: 'Mới tiếp nhận', value: 'new' },
  { label: 'Đang xử lý', value: 'in_progress' },
  { label: 'Đã giải quyết', value: 'resolved' },
  { label: 'Đã đóng', value: 'closed' },
]

export const CONTACT_REQUEST_SOURCE_OPTIONS: ReadonlyArray<{
  label: string
  value: ContactRequestSource
}> = [
  { label: 'Biểu mẫu trên website', value: 'web' },
  { label: 'Gọi điện thoại', value: 'phone' },
  { label: 'Tin nhắn Zalo', value: 'zalo' },
  { label: 'Tin nhắn Facebook', value: 'facebook' },
  { label: 'Nhập tay trong quản trị', value: 'manual' },
  { label: 'Trực tiếp tại học viện', value: 'walk_in' },
  { label: 'Nguồn khác', value: 'other' },
]
