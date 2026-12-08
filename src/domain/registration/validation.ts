import { isValidVnd } from '@/lib/money'

export const PREFERRED_MONTH_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/

export function isValidPreferredMonth(value: string): boolean {
  return PREFERRED_MONTH_REGEX.test(value.trim())
}

export function validateRegistrationFullName(value: unknown): true | string {
  if (typeof value !== 'string') {
    return 'Vui lòng nhập họ tên học viên.'
  }
  const trimmed = value.trim()
  if (trimmed.length < 2) {
    return 'Họ tên học viên phải có ít nhất 2 ký tự.'
  }
  if (trimmed.length > 80) {
    return 'Họ tên học viên không được vượt quá 80 ký tự.'
  }
  return true
}

export function validateRegistrationNote(value: unknown): true | string {
  if (value === null || value === undefined || value === '') {
    return true
  }
  if (typeof value !== 'string') {
    return 'Ghi chú không hợp lệ.'
  }
  if (value.trim().length > 1000) {
    return 'Ghi chú không được vượt quá 1.000 ký tự.'
  }
  return true
}

export function validatePaymentAmountVnd(value: unknown): true | string {
  if (!isValidVnd(value) || value <= 0) {
    return 'Số tiền thanh toán phải là số nguyên dương tính bằng VNĐ.'
  }
  return true
}

export function validatePaymentCancellation(params: {
  status: unknown
  cancelReason: unknown
}): true | string {
  if (params.status !== 'cancelled') {
    return true
  }
  if (typeof params.cancelReason !== 'string' || params.cancelReason.trim().length < 3) {
    return 'Bắt buộc nhập lý do hủy khoản thu (tối thiểu 3 ký tự).'
  }
  return true
}
