import { describe, expect, it } from 'vitest'

import {
  canTransition,
  getAvailableTransitions,
  isOpenRegistrationStatus,
  REGISTRATION_STATUSES,
  type RegistrationStatus,
  type TransitionActorRole,
} from '@/domain/registration'

const ALL_ROLES: readonly TransitionActorRole[] = ['admin', 'consultant', 'editor', 'system']

/**
 * Complete truth table derived verbatim from docs/03-business-rules.md (BR-REG-04).
 * Every (from, to) pair not listed here MUST yield INVALID_TRANSITION for all roles.
 */
const EXPECTED_EDGES: Record<
  string,
  {
    allowedRoles: readonly TransitionActorRole[]
    notImplementedYet?: boolean
  }
> = {
  'NEW->CONTACTED': { allowedRoles: ['admin', 'consultant'] },
  'NEW->CANCELLED': { allowedRoles: ['admin', 'consultant'] },
  'CONTACTED->WAITING': { allowedRoles: ['admin', 'consultant'] },
  'CONTACTED->HELD': { allowedRoles: ['admin', 'consultant'] },
  'CONTACTED->CANCELLED': { allowedRoles: ['admin', 'consultant'] },
  'WAITING->CONTACTED': { allowedRoles: ['admin', 'consultant'] },
  'WAITING->CANCELLED': { allowedRoles: ['admin', 'consultant'] },
  'HELD->PAID': { allowedRoles: ['admin', 'consultant'] },
  'HELD->CONTACTED': { allowedRoles: ['admin'] },
  'HELD->CANCELLED': { allowedRoles: ['admin'] },
  'PAID->CANCELLED': { allowedRoles: ['admin'] },
  'PAID->COMPLETED': { allowedRoles: ['admin', 'system'] },
}

describe('E5-04 — Registration state machine (BR-REG-04, AC-REG-06, AC-REG-09)', () => {
  it('exhaustively verifies every (from, to) x role combination (7 x 7 x 4 = 196 cases) against BR-REG-04', () => {
    let checked = 0

    for (const from of REGISTRATION_STATUSES) {
      for (const to of REGISTRATION_STATUSES) {
        const edgeKey = `${from}->${to}`
        const spec = EXPECTED_EDGES[edgeKey]

        for (const role of ALL_ROLES) {
          checked += 1
          const result = canTransition(from, to, role)

          if (!spec) {
            expect(result.ok, `Expected ${edgeKey} for ${role} to fail`).toBe(false)
            if (!result.ok) {
              expect(result.code, `Expected INVALID_TRANSITION for ${edgeKey} (${role})`).toBe(
                'INVALID_TRANSITION',
              )
            }
            continue
          }

          if (!spec.allowedRoles.includes(role)) {
            expect(result.ok, `Expected ${edgeKey} for ${role} to be forbidden`).toBe(false)
            if (!result.ok) {
              expect(result.code, `Expected FORBIDDEN_TRANSITION for ${edgeKey} (${role})`).toBe(
                'FORBIDDEN_TRANSITION',
              )
            }
            continue
          }

          if (spec.notImplementedYet) {
            expect(result.ok, `Expected ${edgeKey} for ${role} to be NOT_IMPLEMENTED_YET`).toBe(
              false,
            )
            if (!result.ok) {
              expect(result.code, `Expected NOT_IMPLEMENTED_YET for ${edgeKey} (${role})`).toBe(
                'NOT_IMPLEMENTED_YET',
              )
            }
            continue
          }

          expect(result.ok, `Expected ${edgeKey} for ${role} to succeed`).toBe(true)
        }
      }
    }

    expect(checked).toBe(196)
  })

  it('AC-REG-09: rejects direct NEW -> PAID with INVALID_TRANSITION for every role', () => {
    for (const role of ALL_ROLES) {
      const res = canTransition('NEW', 'PAID', role)
      expect(res.ok).toBe(false)
      if (!res.ok) {
        expect(res.code).toBe('INVALID_TRANSITION')
      }
    }
  })

  it('returns only currently executable transitions for each status and role in getAvailableTransitions', () => {
    const targets = (from: RegistrationStatus, role: TransitionActorRole) =>
      getAvailableTransitions(from, role).map((rule) => rule.to)

    expect(targets('NEW', 'consultant')).toEqual(['CONTACTED', 'CANCELLED'])
    expect(targets('CONTACTED', 'consultant')).toEqual(['WAITING', 'HELD', 'CANCELLED'])
    expect(targets('WAITING', 'consultant')).toEqual(['CONTACTED', 'CANCELLED'])

    // AC-REG-06 / E5-07: Consultant can confirm HELD -> PAID, but cannot release HELD seat or cancel HELD/PAID
    expect(targets('HELD', 'consultant')).toEqual(['PAID'])
    expect(targets('PAID', 'consultant')).toEqual([])

    // Admin can confirm PAID, release HELD seat, cancel PAID, and complete PAID
    expect(targets('HELD', 'admin')).toEqual(['PAID', 'CONTACTED', 'CANCELLED'])
    expect(targets('PAID', 'admin')).toEqual(['COMPLETED', 'CANCELLED'])

    // Terminal statuses have zero outgoing transitions
    expect(targets('COMPLETED', 'admin')).toEqual([])
    expect(targets('CANCELLED', 'admin')).toEqual([])
    expect(targets('NEW', 'editor')).toEqual([])
  })

  it('classifies open vs closed registration statuses accurately', () => {
    expect(isOpenRegistrationStatus('NEW')).toBe(true)
    expect(isOpenRegistrationStatus('CONTACTED')).toBe(true)
    expect(isOpenRegistrationStatus('WAITING')).toBe(true)
    expect(isOpenRegistrationStatus('HELD')).toBe(true)
    expect(isOpenRegistrationStatus('PAID')).toBe(false)
    expect(isOpenRegistrationStatus('COMPLETED')).toBe(false)
    expect(isOpenRegistrationStatus('CANCELLED')).toBe(false)
  })
})
