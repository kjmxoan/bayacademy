import { OPEN_REGISTRATION_STATUSES, type RegistrationStatus } from './constants'

export type TransitionActorRole = 'admin' | 'consultant' | 'editor' | 'system'

export type TransitionErrorCode =
  'INVALID_TRANSITION' | 'FORBIDDEN_TRANSITION' | 'NOT_IMPLEMENTED_YET'

export type TransitionReasonMode = 'required' | 'required_without_call' | 'optional'

export interface TransitionRule {
  from: RegistrationStatus
  to: RegistrationStatus
  allowedRoles: readonly TransitionActorRole[]
  reasonMode: TransitionReasonMode
  requiresPreferredLocation?: boolean
  requiresClass?: boolean
  requiresFinishedClass?: boolean
  implemented: boolean
  buttonLabel: string
  buttonTone: 'primary' | 'secondary' | 'danger'
  reasonPlaceholder: string
  conditionHint: string
}

export type CanTransitionResult =
  { ok: true; rule: TransitionRule } | { ok: false; code: TransitionErrorCode; message: string }

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  NEW: 'Mới tiếp nhận',
  CONTACTED: 'Đã liên hệ',
  WAITING: 'Đang chờ lớp',
  HELD: 'Đã giữ chỗ',
  PAID: 'Đã thanh toán',
  COMPLETED: 'Hoàn thành khóa học',
  CANCELLED: 'Đã hủy',
}

/**
 * BR-REG-04 authoritative transition table (docs/03-business-rules.md).
 * COMPLETED and CANCELLED are terminal states with no outgoing transitions.
 * HELD (E5-05) and PAID (E5-07) targets are declared as valid edges but flagged
 * `implemented: false` so `canTransition` returns `NOT_IMPLEMENTED_YET` for authorized roles.
 */
export const REGISTRATION_TRANSITION_RULES: readonly TransitionRule[] = [
  {
    from: 'NEW',
    to: 'CONTACTED',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'required_without_call',
    implemented: true,
    buttonLabel: 'Đánh dấu Đã liên hệ',
    buttonTone: 'primary',
    reasonPlaceholder: 'Ghi chú kết quả cuộc gọi hoặc trao đổi với khách...',
    conditionHint: 'Cần có ghi chú cuộc gọi hoặc nhật ký gọi điện.',
  },
  {
    from: 'NEW',
    to: 'CANCELLED',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Hủy phiếu',
    buttonTone: 'danger',
    reasonPlaceholder: 'Nhập lý do hủy (ví dụ: tin rác, sai số điện thoại)...',
    conditionHint: 'Bắt buộc nhập lý do hủy phiếu.',
  },
  {
    from: 'CONTACTED',
    to: 'WAITING',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'optional',
    requiresPreferredLocation: true,
    implemented: true,
    buttonLabel: 'Chuyển sang Chờ lớp',
    buttonTone: 'secondary',
    reasonPlaceholder: 'Ghi chú mong muốn lịch học của khách (tùy chọn)...',
    conditionHint: 'Cần có địa điểm học mong muốn.',
  },
  {
    from: 'CONTACTED',
    to: 'HELD',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'optional',
    requiresClass: true,
    implemented: true,
    buttonLabel: 'Giữ chỗ lớp học',
    buttonTone: 'primary',
    reasonPlaceholder: 'Ghi chú giữ chỗ lớp học (tùy chọn)...',
    conditionHint:
      'Chọn lớp còn chỗ thuộc khóa học của phiếu; hệ thống khóa dòng để đảm bảo không giữ quá số chỗ.',
  },
  {
    from: 'CONTACTED',
    to: 'CANCELLED',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Hủy phiếu',
    buttonTone: 'danger',
    reasonPlaceholder: 'Nhập lý do khách không tham gia học...',
    conditionHint: 'Bắt buộc nhập lý do hủy phiếu.',
  },
  {
    from: 'WAITING',
    to: 'CONTACTED',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'optional',
    implemented: true,
    buttonLabel: 'Chuyển lại Đã liên hệ',
    buttonTone: 'primary',
    reasonPlaceholder: 'Ghi chú khi có lớp mới và gọi lại cho khách (tùy chọn)...',
    conditionHint: 'Chuyển lại khi có đợt mở lớp mới để tư vấn giữ chỗ.',
  },
  {
    from: 'WAITING',
    to: 'CANCELLED',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Hủy phiếu chờ',
    buttonTone: 'danger',
    reasonPlaceholder: 'Nhập lý do hủy phiếu chờ...',
    conditionHint: 'Bắt buộc nhập lý do hủy phiếu.',
  },
  {
    from: 'HELD',
    to: 'PAID',
    allowedRoles: ['admin', 'consultant'],
    reasonMode: 'optional',
    implemented: false,
    buttonLabel: 'Xác nhận Đã thanh toán',
    buttonTone: 'primary',
    reasonPlaceholder: 'Ghi chú thanh toán...',
    conditionHint: 'Luồng xác nhận thanh toán sẽ được mở ở E5-07.',
  },
  {
    from: 'HELD',
    to: 'CONTACTED',
    allowedRoles: ['admin'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Trả chỗ (về Đã liên hệ)',
    buttonTone: 'secondary',
    reasonPlaceholder: 'Nhập lý do trả chỗ lớp học...',
    conditionHint: 'Chỉ Quản trị viên được trả chỗ; bắt buộc ghi rõ lý do.',
  },
  {
    from: 'HELD',
    to: 'CANCELLED',
    allowedRoles: ['admin'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Trả chỗ & Hủy phiếu',
    buttonTone: 'danger',
    reasonPlaceholder: 'Nhập lý do trả chỗ và hủy phiếu...',
    conditionHint: 'Chỉ Quản trị viên được trả chỗ và hủy phiếu; bắt buộc ghi rõ lý do.',
  },
  {
    from: 'PAID',
    to: 'COMPLETED',
    allowedRoles: ['admin', 'system'],
    reasonMode: 'optional',
    requiresFinishedClass: true,
    implemented: true,
    buttonLabel: 'Đánh dấu Hoàn thành',
    buttonTone: 'primary',
    reasonPlaceholder: 'Ghi chú hoàn thành khóa học (tùy chọn)...',
    conditionHint: 'Chỉ chuyển khi lớp học đã kết thúc (progressStatus = finished).',
  },
  {
    from: 'PAID',
    to: 'CANCELLED',
    allowedRoles: ['admin'],
    reasonMode: 'required',
    implemented: true,
    buttonLabel: 'Hủy phiếu & Hoàn tiền',
    buttonTone: 'danger',
    reasonPlaceholder: 'Nhập lý do hủy và ghi chú xử lý hoàn tiền...',
    conditionHint: 'Chỉ Quản trị viên; bắt buộc ghi lý do và thông tin hoàn tiền.',
  },
] as const

export function isOpenRegistrationStatus(status: RegistrationStatus): boolean {
  return (OPEN_REGISTRATION_STATUSES as readonly string[]).includes(status)
}

export function findTransitionRule(
  from: RegistrationStatus,
  to: RegistrationStatus,
): TransitionRule | undefined {
  return REGISTRATION_TRANSITION_RULES.find((rule) => rule.from === from && rule.to === to)
}

/**
 * BR-REG-04, AC-REG-06, AC-REG-09:
 * Evaluates whether `role` may transition a registration from `from` to `to`.
 * Order of checks:
 * 1. Edge exists in BR-REG-04 -> otherwise INVALID_TRANSITION
 * 2. Role is authorized on that edge -> otherwise FORBIDDEN_TRANSITION
 * 3. Transition flow is implemented in current epic -> otherwise NOT_IMPLEMENTED_YET
 */
export function canTransition(
  from: RegistrationStatus,
  to: RegistrationStatus,
  role: TransitionActorRole,
): CanTransitionResult {
  const rule = findTransitionRule(from, to)
  if (!rule) {
    return {
      ok: false,
      code: 'INVALID_TRANSITION',
      message: `Không thể chuyển trạng thái từ ${REGISTRATION_STATUS_LABELS[from]} sang ${REGISTRATION_STATUS_LABELS[to]}.`,
    }
  }

  if (!rule.allowedRoles.includes(role)) {
    return {
      ok: false,
      code: 'FORBIDDEN_TRANSITION',
      message: `Vai trò hiện tại không có quyền chuyển từ ${REGISTRATION_STATUS_LABELS[from]} sang ${REGISTRATION_STATUS_LABELS[to]}.`,
    }
  }

  if (!rule.implemented) {
    return {
      ok: false,
      code: 'NOT_IMPLEMENTED_YET',
      message:
        to === 'HELD'
          ? 'Chức năng giữ chỗ an toàn (HELD) sẽ được mở ở bước E5-05.'
          : 'Chức năng xác nhận thanh toán (PAID) sẽ được mở ở bước E5-07.',
    }
  }

  return { ok: true, rule }
}

/**
 * Lists only the executable transitions available from `from` for `role` (used by Admin UI panel).
 */
export function getAvailableTransitions(
  from: RegistrationStatus,
  role: TransitionActorRole,
): TransitionRule[] {
  return REGISTRATION_TRANSITION_RULES.filter(
    (rule) => rule.from === from && canTransition(from, rule.to, role).ok,
  )
}
