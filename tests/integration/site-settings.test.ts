import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E0-06 — site-settings global permissions & defaults (docs/05-roles-permissions.md)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('initializes with Store feature flag disabled by default and default thresholds', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const settings = await payload.findGlobal({
      slug: 'site-settings',
      user: admin,
      overrideAccess: false,
    })

    expect(settings.siteName).toBe('BAY Academy')
    expect(settings.features?.store).toBe(false)
    expect(settings.features?.accounts).toBe(false)
    expect(settings.features?.onlinePayment).toBe(false)
    expect(settings.thresholds?.waitlistThresholdDefault).toBe(5)
    expect(settings.thresholds?.almostFullSeats).toBe(2)
    expect(settings.thresholds?.alertNewHours).toBe(24)
    expect(settings.thresholds?.alertHeldDays).toBe(3)
  })

  it('allows admin to read and update all site-settings fields and validates VietQR bankBin', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const updated = await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: 'BAY Academy Vietnam',
        contact: {
          hotline: '0912345678',
          email: 'contact@bayacademy.com.vn',
          address: 'Hà Nội, Việt Nam',
          zaloUrl: 'https://zalo.me/bayacademy',
          fanpageUrl: 'https://facebook.com/bayacademy',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '0123456789',
          accountName: 'CONG TY BAY ACADEMY',
        },
        thresholds: {
          waitlistThresholdDefault: 6,
          almostFullSeats: 3,
          alertNewHours: 12,
          alertHeldDays: 5,
        },
        features: {
          store: false,
          accounts: false,
          onlinePayment: false,
        },
      },
      user: admin,
      overrideAccess: false,
    })

    expect(updated.siteName).toBe('BAY Academy Vietnam')
    expect(updated.contact?.email).toBe('contact@bayacademy.com.vn')
    expect(updated.bank?.bankBin).toBe('970436')
    expect(updated.bank?.accountNumber).toBe('0123456789')
    expect(updated.bank?.accountName).toBe('CONG TY BAY ACADEMY')
    expect(updated.thresholds?.waitlistThresholdDefault).toBe(6)
    expect(updated.features?.store).toBe(false)

    // Invalid bankBin (not 6 digits) is rejected
    await expect(
      payload.updateGlobal({
        slug: 'site-settings',
        data: {
          bank: {
            bankBin: 'ABC12',
          },
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('allows consultant to read bank & thresholds (hides admin-only features/legal) and denies update', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        bank: {
          bankBin: '970415',
          accountNumber: '9876543210',
          accountName: 'BAY ACADEMY',
        },
        thresholds: {
          waitlistThresholdDefault: 4,
          almostFullSeats: 2,
          alertNewHours: 24,
          alertHeldDays: 3,
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const settingsForConsultant = await payload.findGlobal({
      slug: 'site-settings',
      user: consultant,
      overrideAccess: false,
    })
    expect(settingsForConsultant.bank?.bankBin).toBe('970415')
    expect(settingsForConsultant.bank?.accountNumber).toBe('9876543210')
    expect(settingsForConsultant.thresholds?.waitlistThresholdDefault).toBe(4)
    expect(settingsForConsultant.features).toBeUndefined()
    expect(settingsForConsultant.legal).toBeUndefined()

    await expect(
      payload.updateGlobal({
        slug: 'site-settings',
        data: { siteName: 'Consultant Hack' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('denies editor, inactive admin, and anonymous users from reading or updating site-settings', async () => {
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const inactiveAdmin = await createUser(payload, {
      roles: ['admin'],
      active: false,
      name: 'Inactive Admin',
    })

    for (const actor of [editor, inactiveAdmin, undefined]) {
      await expect(
        payload.findGlobal({
          slug: 'site-settings',
          user: actor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()

      await expect(
        payload.updateGlobal({
          slug: 'site-settings',
          data: { siteName: 'Unauthorized' },
          user: actor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }
  })
})
