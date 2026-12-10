const PHASE_PRODUCTION_BUILD = 'phase-production-build'

export const MIN_SECRET_LENGTH = 32

export interface ProductionEnvLogger {
  warn: (message: string) => void
  error: (message: string) => void
}

export interface ProductionEnvCheckResult {
  skipped: boolean
  ok: boolean
  errors: string[]
  warnings: string[]
}

function isTruthyFlag(raw: string | undefined): boolean {
  const normalized = raw?.trim().toLowerCase()
  return normalized === 'true' || normalized === '1'
}

/**
 * Production config validation runs ONLY during real production runtime
 * (`NODE_ENV=production`) and is skipped during `next build` and CI runs.
 */
export function shouldValidateProductionEnv(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (env.NODE_ENV !== 'production') {
    return false
  }
  if (env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) {
    return false
  }
  if (isTruthyFlag(env.CI) || isTruthyFlag(env.GITHUB_ACTIONS)) {
    return false
  }
  return true
}

function isValidPostgresUri(value: string): boolean {
  const lower = value.toLowerCase()
  if (!lower.startsWith('postgres://') && !lower.startsWith('postgresql://')) {
    return false
  }
  try {
    const parsed = new URL(value)
    return parsed.hostname.length > 0
  } catch {
    return false
  }
}

function isValidHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'https:' && parsed.hostname.length > 0
  } catch {
    return false
  }
}

/**
 * Validates required and recommended production environment variables.
 * Never includes any raw secret or credential value in returned messages.
 */
export function validateProductionEnv(
  env: Record<string, string | undefined> = process.env,
): ProductionEnvCheckResult {
  if (!shouldValidateProductionEnv(env)) {
    return {
      skipped: true,
      ok: true,
      errors: [],
      warnings: [],
    }
  }

  const errors: string[] = []
  const warnings: string[] = []

  const payloadSecret = env.PAYLOAD_SECRET?.trim() ?? ''
  if (!payloadSecret) {
    errors.push(`PAYLOAD_SECRET: bắt buộc cấu hình (tối thiểu ${MIN_SECRET_LENGTH} ký tự)`)
  } else if (payloadSecret.length < MIN_SECRET_LENGTH) {
    errors.push(`PAYLOAD_SECRET: quá ngắn (cần tối thiểu ${MIN_SECRET_LENGTH} ký tự)`)
  }

  const databaseUri = env.DATABASE_URI?.trim() ?? ''
  if (!databaseUri) {
    errors.push('DATABASE_URI: bắt buộc cấu hình chuỗi kết nối PostgreSQL')
  } else if (!isValidPostgresUri(databaseUri)) {
    errors.push('DATABASE_URI: phải là chuỗi kết nối postgres:// hoặc postgresql:// hợp lệ')
  }

  const siteUrl = env.NEXT_PUBLIC_SITE_URL?.trim() ?? ''
  if (!siteUrl) {
    errors.push('NEXT_PUBLIC_SITE_URL: bắt buộc cấu hình URL HTTPS của website')
  } else if (!isValidHttpsUrl(siteUrl)) {
    errors.push('NEXT_PUBLIC_SITE_URL: phải là URL HTTPS hợp lệ (ví dụ: https://bayacademy.com.vn)')
  }

  const siteEnv = env.SITE_ENV?.trim() ?? ''
  if (!siteEnv) {
    errors.push('SITE_ENV: bắt buộc cấu hình (ví dụ: production hoặc staging)')
  }

  const privacyHashSalt = env.PRIVACY_HASH_SALT?.trim() ?? ''
  if (!privacyHashSalt) {
    errors.push(`PRIVACY_HASH_SALT: bắt buộc cấu hình (tối thiểu ${MIN_SECRET_LENGTH} ký tự)`)
  } else if (privacyHashSalt.length < MIN_SECRET_LENGTH) {
    errors.push(`PRIVACY_HASH_SALT: quá ngắn (cần tối thiểu ${MIN_SECRET_LENGTH} ký tự)`)
  }

  const missingTelegram: string[] = []
  if (!env.TELEGRAM_BOT_TOKEN?.trim()) {
    missingTelegram.push('TELEGRAM_BOT_TOKEN')
  }
  if (!env.TELEGRAM_CHAT_ID?.trim()) {
    missingTelegram.push('TELEGRAM_CHAT_ID')
  }
  if (missingTelegram.length > 0) {
    warnings.push(
      `Thiếu ${missingTelegram.join(', ')} — thông báo phiếu đăng ký mới qua Telegram đang tắt (không chặn khởi động).`,
    )
  }

  return {
    skipped: false,
    ok: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Fail-fast startup guard for production runtime.
 * Logs clear diagnostics (never printing secret values) and throws if any required var is invalid.
 */
export function assertProductionEnv(
  env: Record<string, string | undefined> = process.env,
  logger: ProductionEnvLogger = console,
): ProductionEnvCheckResult {
  const result = validateProductionEnv(env)
  if (result.skipped) {
    return result
  }

  for (const warning of result.warnings) {
    logger.warn(`[env] Cảnh báo cấu hình production: ${warning}`)
  }

  if (!result.ok) {
    const summary = [
      '[env] Khởi động bị chặn do cấu hình môi trường production chưa hợp lệ:',
      ...result.errors.map((err) => `  - ${err}`),
    ].join('\n')
    logger.error(summary)
    throw new Error(summary)
  }

  return result
}
