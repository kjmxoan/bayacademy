import type { Payload } from 'payload'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  assertSafeTestDatabase,
  extractDatabaseName,
  resetDatabase,
} from '../integration/helpers/payload'

describe('resetDatabase safety guard', () => {
  const originalDatabaseUri = process.env.DATABASE_URI
  const originalGithubActions = process.env.GITHUB_ACTIONS

  afterEach(() => {
    if (originalDatabaseUri === undefined) {
      delete process.env.DATABASE_URI
    } else {
      process.env.DATABASE_URI = originalDatabaseUri
    }

    if (originalGithubActions === undefined) {
      delete process.env.GITHUB_ACTIONS
    } else {
      process.env.GITHUB_ACTIONS = originalGithubActions
    }
  })

  it('extracts database name from PostgreSQL connection strings', () => {
    expect(extractDatabaseName('postgres://bay:pass@localhost:5432/bay_test')).toBe('bay_test')
    expect(extractDatabaseName('postgres://bay:pass@localhost:5432/bay?sslmode=disable')).toBe(
      'bay',
    )
    expect(extractDatabaseName('')).toBeUndefined()
    expect(extractDatabaseName(undefined)).toBeUndefined()
  })

  it('throws when database name does not end with _test and GITHUB_ACTIONS is not true', () => {
    expect(() => assertSafeTestDatabase('bay', {})).toThrow(/_test/)
    expect(() => assertSafeTestDatabase('bay_prod', { GITHUB_ACTIONS: 'false' })).toThrow(/_test/)
    expect(() => assertSafeTestDatabase(undefined, {})).toThrow(/_test/)
  })

  it('allows database names ending with _test locally', () => {
    expect(() => assertSafeTestDatabase('bay_test', {})).not.toThrow()
    expect(() =>
      assertSafeTestDatabase('bayacademy_test', { GITHUB_ACTIONS: 'false' }),
    ).not.toThrow()
  })

  it('allows non-_test database names when GITHUB_ACTIONS is true', () => {
    expect(() => assertSafeTestDatabase('bay_ci', { GITHUB_ACTIONS: 'true' })).not.toThrow()
  })

  it('refuses to execute TRUNCATE when DATABASE_URI points to a non-_test DB outside GitHub Actions', async () => {
    process.env.DATABASE_URI = 'postgres://bay:pass@localhost:5432/bay'
    delete process.env.GITHUB_ACTIONS

    const query = vi.fn()
    const fakePayload = { db: { pool: { query } } } as unknown as Payload

    await expect(resetDatabase(fakePayload)).rejects.toThrow(/_test/)
    expect(query).not.toHaveBeenCalled()
  })

  it('refuses to execute TRUNCATE when connected Postgres current_database() is not _test outside GitHub Actions', async () => {
    process.env.DATABASE_URI = 'postgres://bay:pass@localhost:5432/bay_test'
    delete process.env.GITHUB_ACTIONS

    const query = vi.fn().mockResolvedValueOnce({ rows: [{ name: 'bay' }] })
    const fakePayload = { db: { pool: { query } } } as unknown as Payload

    await expect(resetDatabase(fakePayload)).rejects.toThrow(/_test/)
    expect(query).toHaveBeenCalledTimes(1)
    expect(query).toHaveBeenCalledWith('SELECT current_database() AS name')
  })
})
