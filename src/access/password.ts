export const MIN_PASSWORD_LENGTH = 12

export type PasswordValidationResult = { valid: true } | { valid: false; message: string }

export function validatePasswordStrength(password: string): PasswordValidationResult {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      message: `Mật khẩu phải có ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`,
    }
  }
  return { valid: true }
}
