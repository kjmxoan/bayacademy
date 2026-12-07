import type { Payload } from 'payload'

import type { UserRole } from '@/access'
import type { User } from '@/payload-types'

let userCounter = 0

export interface CreateUserFactoryInput {
  email?: string
  password?: string
  name?: string
  roles?: UserRole[]
  active?: boolean
}

export function buildUserInput(overrides: CreateUserFactoryInput = {}) {
  userCounter += 1
  return {
    email: overrides.email ?? `user-${userCounter}@bayacademy.test`,
    password: overrides.password ?? 'BayAcademy!2026#Test',
    name: overrides.name ?? `Test User ${userCounter}`,
    roles: overrides.roles ?? (['consultant'] as UserRole[]),
    active: overrides.active ?? true,
  }
}

export async function createUser(
  payload: Payload,
  overrides: CreateUserFactoryInput = {},
): Promise<User> {
  const data = buildUserInput(overrides)
  return payload.create({
    collection: 'users',
    data,
    overrideAccess: true,
  })
}
