import type { Payload } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { DbTransactionUnavailableError, getTxDb, requireTxDb } from '@/lib/db-tx'
import { acquireDedupeAdvisoryLock } from '@/lib/registration-submission'
import {
  countClassSeatsTakenInTx,
  LOCK_UNAVAILABLE_MESSAGE,
  lockClassRowsForUpdate,
  lockRegistrationRowForUpdate,
  RegistrationTransitionError,
} from '@/lib/registration-transition'

function createFakePayload(sessions: unknown, countSpy?: ReturnType<typeof vi.fn>): Payload {
  return {
    db: { sessions },
    count: countSpy ?? vi.fn(),
  } as unknown as Payload
}

describe('E5-05 — Shared db-tx helper & fail-closed locking guarantees', () => {
  it('returns undefined from getTxDb and throws DbTransactionUnavailableError from requireTxDb when Payload sessions/execute are missing', () => {
    const brokenCases = [
      createFakePayload(undefined),
      createFakePayload({}),
      createFakePayload({ 'tx-1': {} }),
      createFakePayload({ 'tx-1': { db: {} } }),
      createFakePayload({ 'tx-1': { db: { execute: 'not-a-function' } } }),
    ]

    for (const fakePayload of brokenCases) {
      expect(getTxDb(fakePayload, 'tx-1')).toBeUndefined()
      expect(() => requireTxDb(fakePayload, 'tx-1')).toThrow(DbTransactionUnavailableError)
    }

    const execute = vi.fn().mockResolvedValue({ rows: [{ ok: 1 }] })
    const validPayload = createFakePayload({ '42': { db: { execute } } })
    expect(getTxDb(validPayload, 42)?.execute).toBe(execute)
    expect(requireTxDb(validPayload, 42).execute).toBe(execute)
  })

  it('fails closed with LOCK_UNAVAILABLE (and never falls back to payload.count) in lockClassRowsForUpdate, lockRegistrationRowForUpdate, and countClassSeatsTakenInTx', async () => {
    const countSpy = vi.fn()
    const brokenPayload = createFakePayload({ 'tx-1': { db: {} } }, countSpy)

    await expect(lockClassRowsForUpdate(brokenPayload, 'tx-1', [10, 5])).rejects.toMatchObject({
      name: 'RegistrationTransitionError',
      code: 'LOCK_UNAVAILABLE',
      statusCode: 503,
      message: LOCK_UNAVAILABLE_MESSAGE,
    })

    await expect(lockRegistrationRowForUpdate(brokenPayload, 'tx-1', 99)).rejects.toMatchObject({
      name: 'RegistrationTransitionError',
      code: 'LOCK_UNAVAILABLE',
      statusCode: 503,
      message: LOCK_UNAVAILABLE_MESSAGE,
    })

    await expect(countClassSeatsTakenInTx(brokenPayload, 'tx-1', 10)).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof RegistrationTransitionError &&
        err.code === 'LOCK_UNAVAILABLE' &&
        err.statusCode === 503 &&
        err.message === LOCK_UNAVAILABLE_MESSAGE,
    )

    // Must NEVER silently fall back to unlocked payload.count
    expect(countSpy).not.toHaveBeenCalled()
  })

  it('fails closed in acquireDedupeAdvisoryLock when transactional Drizzle execute is unavailable', async () => {
    const brokenPayload = createFakePayload({})

    await expect(
      acquireDedupeAdvisoryLock(brokenPayload, 'tx-missing', '0912345678', 1),
    ).rejects.toThrow(DbTransactionUnavailableError)
  })
})
