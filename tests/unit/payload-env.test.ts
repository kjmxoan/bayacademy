import { describe, expect, it } from 'vitest'

import { resolvePayloadRuntimeEnv } from '@/lib/payload-env'

describe('Payload production environment guard', () => {
  it('throws a clear error in production when PAYLOAD_SECRET is missing or blank', () => {
    expect(() =>
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        DATABASE_URI: 'postgres://bay:secret@db:5432/bay',
      }),
    ).toThrow(/PAYLOAD_SECRET/)

    expect(() =>
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        PAYLOAD_SECRET: '   ',
        DATABASE_URI: 'postgres://bay:secret@db:5432/bay',
      }),
    ).toThrow(/PAYLOAD_SECRET/)
  })

  it('throws a clear error in production when DATABASE_URI is missing or blank', () => {
    expect(() =>
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        PAYLOAD_SECRET: 'super-secret-value',
      }),
    ).toThrow(/DATABASE_URI/)

    expect(() =>
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        PAYLOAD_SECRET: 'super-secret-value',
        DATABASE_URI: '   ',
      }),
    ).toThrow(/DATABASE_URI/)
  })

  it('lists both variables when both are missing in production', () => {
    expect(() =>
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
      }),
    ).toThrow(/PAYLOAD_SECRET.*DATABASE_URI/)
  })

  it('succeeds in production when both PAYLOAD_SECRET and DATABASE_URI are provided', () => {
    expect(
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        PAYLOAD_SECRET: 'prod-secret',
        DATABASE_URI: 'postgres://bay:pass@db:5432/bay',
      }),
    ).toEqual({
      secret: 'prod-secret',
      databaseUri: 'postgres://bay:pass@db:5432/bay',
    })
  })

  it('allows empty env during Next.js production build phase and in non-production environments', () => {
    expect(
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'production',
        NEXT_PHASE: 'phase-production-build',
      }),
    ).toEqual({ secret: '', databaseUri: '' })

    expect(
      resolvePayloadRuntimeEnv({
        NODE_ENV: 'development',
      }),
    ).toEqual({ secret: '', databaseUri: '' })
  })
})
