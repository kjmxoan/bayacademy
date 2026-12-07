import { describe, expect, it } from 'vitest'

import { assertCanRunSeed, canRunSeed, hasForceFlag } from '@/seed/guard'

describe('E1-06 — seed production guard', () => {
  it('detects --force flag in CLI arguments', () => {
    expect(hasForceFlag([])).toBe(false)
    expect(hasForceFlag(['--dry-run'])).toBe(false)
    expect(hasForceFlag(['--force'])).toBe(true)
    expect(hasForceFlag(['--', '--force'])).toBe(true)
    expect(hasForceFlag(['--verbose', '--force'])).toBe(true)
  })

  it('blocks running seed in production unless --force is set', () => {
    expect(canRunSeed({ nodeEnv: 'production', force: false })).toBe(false)
    expect(canRunSeed({ nodeEnv: 'production' })).toBe(false)
    expect(() => assertCanRunSeed({ nodeEnv: 'production', force: false })).toThrow(/production/i)
    expect(() => assertCanRunSeed({ nodeEnv: 'production' })).toThrow(/--force/)
  })

  it('allows running seed in production when --force is explicitly passed', () => {
    expect(canRunSeed({ nodeEnv: 'production', force: true })).toBe(true)
    expect(() => assertCanRunSeed({ nodeEnv: 'production', force: true })).not.toThrow()
  })

  it('allows running seed in non-production environments without --force', () => {
    expect(canRunSeed({ nodeEnv: 'development' })).toBe(true)
    expect(canRunSeed({ nodeEnv: 'test' })).toBe(true)
    expect(canRunSeed({ nodeEnv: undefined })).toBe(true)
    expect(() => assertCanRunSeed({ nodeEnv: 'development' })).not.toThrow()
    expect(() => assertCanRunSeed({ nodeEnv: 'test' })).not.toThrow()
    expect(() => assertCanRunSeed({})).not.toThrow()
  })
})
