import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  assertProductionEnv,
  MIN_SECRET_LENGTH,
  shouldValidateProductionEnv,
  validateProductionEnv,
} from '@/lib/production-env'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

const VALID_PROD_ENV: Record<string, string | undefined> = {
  NODE_ENV: 'production',
  PAYLOAD_SECRET: 'prod-secret-key-with-at-least-32-characters-0123456789',
  DATABASE_URI: 'postgres://bay:super_db_password_999@db:5432/bay',
  NEXT_PUBLIC_SITE_URL: 'https://bayacademy.com.vn',
  SITE_ENV: 'production',
  PRIVACY_HASH_SALT: 'prod-privacy-salt-with-at-least-32-characters-9876543210',
  TELEGRAM_BOT_TOKEN: '123456789:AAH_secret_telegram_bot_token_value',
  TELEGRAM_CHAT_ID: '-1001234567890',
}

describe('E8-01 — Production environment startup validation', () => {
  it('skips validation outside production runtime (dev, test, next build, and CI)', () => {
    expect(shouldValidateProductionEnv({ NODE_ENV: 'development' })).toBe(false)
    expect(shouldValidateProductionEnv({ NODE_ENV: 'test' })).toBe(false)
    expect(shouldValidateProductionEnv({})).toBe(false)
    expect(
      shouldValidateProductionEnv({
        NODE_ENV: 'production',
        NEXT_PHASE: 'phase-production-build',
      }),
    ).toBe(false)
    expect(
      shouldValidateProductionEnv({
        NODE_ENV: 'production',
        CI: 'true',
      }),
    ).toBe(false)
    expect(
      shouldValidateProductionEnv({
        NODE_ENV: 'production',
        CI: '1',
      }),
    ).toBe(false)
    expect(
      shouldValidateProductionEnv({
        NODE_ENV: 'production',
        GITHUB_ACTIONS: 'true',
      }),
    ).toBe(false)
    expect(shouldValidateProductionEnv({ NODE_ENV: 'production' })).toBe(true)

    const result = validateProductionEnv({
      NODE_ENV: 'production',
      CI: 'true',
    })
    expect(result).toEqual({
      skipped: true,
      ok: true,
      errors: [],
      warnings: [],
    })
  })

  it('passes cleanly with zero warnings when all required and optional Telegram vars are valid', () => {
    const logger = { warn: vi.fn(), error: vi.fn() }
    const result = assertProductionEnv(VALID_PROD_ENV, logger)

    expect(result).toEqual({
      skipped: false,
      ok: true,
      errors: [],
      warnings: [],
    })
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('requires PAYLOAD_SECRET >= 32 characters and never leaks its value', () => {
    const shortSecret = 'too-short-secret-value-123'
    expect(shortSecret.length).toBeLessThan(MIN_SECRET_LENGTH)

    const missing = validateProductionEnv({
      ...VALID_PROD_ENV,
      PAYLOAD_SECRET: undefined,
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => e.includes('PAYLOAD_SECRET'))).toBe(true)

    const tooShort = validateProductionEnv({
      ...VALID_PROD_ENV,
      PAYLOAD_SECRET: shortSecret,
    })
    expect(tooShort.ok).toBe(false)
    expect(tooShort.errors.some((e) => e.includes('PAYLOAD_SECRET') && e.includes('32'))).toBe(true)
    expect(tooShort.errors.join('\n')).not.toContain(shortSecret)
  })

  it('requires DATABASE_URI with a postgres:// or postgresql:// scheme without leaking credentials', () => {
    const badUri = 'mysql://bay:super_secret_pw@db:3306/bay'

    const missing = validateProductionEnv({
      ...VALID_PROD_ENV,
      DATABASE_URI: '   ',
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => e.includes('DATABASE_URI'))).toBe(true)

    const wrongScheme = validateProductionEnv({
      ...VALID_PROD_ENV,
      DATABASE_URI: badUri,
    })
    expect(wrongScheme.ok).toBe(false)
    expect(wrongScheme.errors.some((e) => e.includes('DATABASE_URI'))).toBe(true)
    expect(wrongScheme.errors.join('\n')).not.toContain('super_secret_pw')
    expect(wrongScheme.errors.join('\n')).not.toContain(badUri)

    const postgresLongScheme = validateProductionEnv({
      ...VALID_PROD_ENV,
      DATABASE_URI: 'postgresql://bay:pass@db:5432/bay',
    })
    expect(postgresLongScheme.ok).toBe(true)
  })

  it('requires NEXT_PUBLIC_SITE_URL to be a valid HTTPS URL', () => {
    const missing = validateProductionEnv({
      ...VALID_PROD_ENV,
      NEXT_PUBLIC_SITE_URL: '',
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => e.includes('NEXT_PUBLIC_SITE_URL'))).toBe(true)

    const httpUrl = validateProductionEnv({
      ...VALID_PROD_ENV,
      NEXT_PUBLIC_SITE_URL: 'http://bayacademy.com.vn',
    })
    expect(httpUrl.ok).toBe(false)
    expect(
      httpUrl.errors.some(
        (e) => e.includes('NEXT_PUBLIC_SITE_URL') && e.toLowerCase().includes('https'),
      ),
    ).toBe(true)

    const invalidUrl = validateProductionEnv({
      ...VALID_PROD_ENV,
      NEXT_PUBLIC_SITE_URL: 'not-a-url',
    })
    expect(invalidUrl.ok).toBe(false)
    expect(invalidUrl.errors.some((e) => e.includes('NEXT_PUBLIC_SITE_URL'))).toBe(true)
  })

  it('requires SITE_ENV to be set and non-empty', () => {
    const missing = validateProductionEnv({
      ...VALID_PROD_ENV,
      SITE_ENV: undefined,
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => e.includes('SITE_ENV'))).toBe(true)

    const stagingOk = validateProductionEnv({
      ...VALID_PROD_ENV,
      SITE_ENV: 'staging',
    })
    expect(stagingOk.ok).toBe(true)
  })

  it('requires PRIVACY_HASH_SALT >= 32 characters and never leaks its value', () => {
    const shortSalt = 'short-salt-secret-value'
    const missing = validateProductionEnv({
      ...VALID_PROD_ENV,
      PRIVACY_HASH_SALT: '',
    })
    expect(missing.ok).toBe(false)
    expect(missing.errors.some((e) => e.includes('PRIVACY_HASH_SALT'))).toBe(true)

    const tooShort = validateProductionEnv({
      ...VALID_PROD_ENV,
      PRIVACY_HASH_SALT: shortSalt,
    })
    expect(tooShort.ok).toBe(false)
    expect(tooShort.errors.some((e) => e.includes('PRIVACY_HASH_SALT') && e.includes('32'))).toBe(
      true,
    )
    expect(tooShort.errors.join('\n')).not.toContain(shortSalt)
  })

  it('warns without blocking startup when TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing', () => {
    const logger = { warn: vi.fn(), error: vi.fn() }
    const noTelegram = assertProductionEnv(
      {
        ...VALID_PROD_ENV,
        TELEGRAM_BOT_TOKEN: undefined,
        TELEGRAM_CHAT_ID: undefined,
      },
      logger,
    )

    expect(noTelegram.ok).toBe(true)
    expect(noTelegram.errors).toEqual([])
    expect(noTelegram.warnings.length).toBeGreaterThan(0)
    expect(noTelegram.warnings.join('\n')).toContain('TELEGRAM_BOT_TOKEN')
    expect(noTelegram.warnings.join('\n')).toContain('TELEGRAM_CHAT_ID')
    expect(logger.warn).toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()

    const partialLogger = { warn: vi.fn(), error: vi.fn() }
    const partialTelegram = assertProductionEnv(
      {
        ...VALID_PROD_ENV,
        TELEGRAM_CHAT_ID: '',
      },
      partialLogger,
    )
    expect(partialTelegram.ok).toBe(true)
    expect(partialTelegram.warnings.join('\n')).toContain('TELEGRAM_CHAT_ID')
    expect(partialTelegram.warnings.join('\n')).not.toContain(VALID_PROD_ENV.TELEGRAM_BOT_TOKEN!)
  })

  it('fails fast with all missing/invalid variable names logged and thrown without leaking any secret value', () => {
    const logger = { warn: vi.fn(), error: vi.fn() }
    const badEnv: Record<string, string | undefined> = {
      NODE_ENV: 'production',
      PAYLOAD_SECRET: 'weak-secret-1234',
      DATABASE_URI: 'invalid://secret_pw@host/db',
      NEXT_PUBLIC_SITE_URL: 'http://insecure.local',
      SITE_ENV: '',
      PRIVACY_HASH_SALT: 'weak-salt-5678',
    }

    let caughtError: unknown
    try {
      assertProductionEnv(badEnv, logger)
    } catch (error) {
      caughtError = error
    }

    expect(caughtError).toBeInstanceOf(Error)
    const message = (caughtError as Error).message
    expect(message).toContain('PAYLOAD_SECRET')
    expect(message).toContain('DATABASE_URI')
    expect(message).toContain('NEXT_PUBLIC_SITE_URL')
    expect(message).toContain('SITE_ENV')
    expect(message).toContain('PRIVACY_HASH_SALT')
    expect(message).not.toContain('weak-secret-1234')
    expect(message).not.toContain('secret_pw')
    expect(message).not.toContain('weak-salt-5678')

    expect(logger.error).toHaveBeenCalledTimes(1)
    const loggedError = String(logger.error.mock.calls[0]?.[0] ?? '')
    expect(loggedError).not.toContain('weak-secret-1234')
    expect(loggedError).not.toContain('secret_pw')
    expect(loggedError).not.toContain('weak-salt-5678')
  })

  it('invokes assertProductionEnv() at server startup in src/instrumentation.ts', () => {
    const instrumentation = fs.readFileSync(path.join(ROOT_DIR, 'src/instrumentation.ts'), 'utf8')
    expect(instrumentation).toContain('assertProductionEnv')
  })
})
