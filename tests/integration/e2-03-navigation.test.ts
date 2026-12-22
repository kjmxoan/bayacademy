import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadResolvedNavigation } from '@/lib/navigation'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

describe('E2-03 — Navigation global permissions & AC-NAV-01/AC-NAV-02 integration tests', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  it('enforces docs/05 permissions on navigation global (admin/editor RU, consultant & guest denied)', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    // Editor can update and read navigation
    const updatedByEditor = await payload.updateGlobal({
      slug: 'navigation',
      data: {
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
          },
        ],
      },
      user: editor,
      overrideAccess: false,
    })
    expect(updatedByEditor.header).toHaveLength(1)

    // Admin can read and update navigation
    const readByAdmin = await payload.findGlobal({
      slug: 'navigation',
      user: admin,
      overrideAccess: false,
    })
    expect(readByAdmin.header).toHaveLength(1)

    // Consultant and anonymous guest are denied direct access to navigation global
    await expect(
      payload.findGlobal({ slug: 'navigation', user: consultant, overrideAccess: false }),
    ).rejects.toThrow()
    await expect(
      payload.updateGlobal({
        slug: 'navigation',
        data: { header: [] },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    await expect(
      payload.findGlobal({ slug: 'navigation', overrideAccess: false }),
    ).rejects.toThrow()
  })

  it('AC-NAV-01 & AC-NAV-02: auto-hides draft course, hidden term, and featureFlag=store items dynamically', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'FPV Ready to Fly',
        slug: 'fpv-ready-to-fly',
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const vocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Lĩnh vực',
        key: 'linh-vuc',
        appliesTo: ['courses'],
        hierarchical: true,
        multiple: true,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const term = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: vocab.id,
        name: 'Flycam',
        slug: 'flycam',
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const page = await payload.create({
      collection: 'pages',
      data: {
        title: 'Chính sách bảo mật',
        slug: 'chinh-sach-bao-mat',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    await payload.updateGlobal({
      slug: 'navigation',
      data: {
        header: [
          {
            label: 'Khóa FPV',
            linkType: 'content',
            contentTarget: { relationTo: 'courses', value: course.id },
            visible: true,
          },
          {
            label: 'Flycam',
            linkType: 'term',
            termTarget: term.id,
            visible: true,
          },
          {
            label: 'BAY Store',
            linkType: 'url',
            url: '/store/',
            visible: true,
            featureFlag: 'store',
          },
        ],
        footer: [
          {
            title: 'Pháp lý',
            visible: true,
            items: [
              {
                label: 'Chính sách bảo mật',
                linkType: 'page',
                pageTarget: page.id,
                visible: true,
              },
            ],
          },
        ],
      },
      user: admin,
      overrideAccess: false,
    })

    // Initially: store flag is OFF (default), course is published, term is visible
    const initial = await loadResolvedNavigation(payload)
    expect(initial.header.map((i) => i.label)).toEqual(['Khóa FPV', 'Flycam'])
    expect(initial.header[0]?.href).toBe('/courses/fpv-ready-to-fly/')
    expect(initial.header[1]?.href).toBe('/courses/?linh-vuc=flycam')
    expect(initial.footer[0]?.items[0]?.href).toBe('/p/chinh-sach-bao-mat/')

    // AC-NAV-01: switch course to draft -> disappears from header automatically
    await payload.update({
      collection: 'courses',
      id: course.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    const afterDraft = await loadResolvedNavigation(payload)
    expect(afterDraft.header.map((i) => i.label)).toEqual(['Flycam'])

    // Hide term -> disappears from header automatically
    await payload.update({
      collection: 'terms',
      id: term.id,
      data: { visible: false },
      user: admin,
      overrideAccess: false,
    })
    const afterHiddenTerm = await loadResolvedNavigation(payload)
    expect(afterHiddenTerm.header).toEqual([])

    // AC-NAV-02: enable features.store -> BAY Store now appears!
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        features: {
          store: true,
          accounts: false,
          onlinePayment: false,
        },
      },
      user: admin,
      overrideAccess: false,
    })
    const afterStoreEnabled = await loadResolvedNavigation(payload)
    expect(afterStoreEnabled.header.map((i) => i.label)).toEqual(['BAY Store'])
  })

  it('NAV-01: persists bayWorld & level-1 zone fields, enforces uppercase & validation rules, and preserves RBAC', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin NAV-01' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor NAV-01' })
    const consultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Consultant NAV-01',
    })

    // Editor can save valid BAY World settings & zones; lowercase zoneCode auto-uppercases
    const saved = await payload.updateGlobal({
      slug: 'navigation',
      data: {
        bayWorld: {
          enabled: true,
          homeLabel: 'HOMEPOINT',
        },
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'training zone',
            distanceM: 450,
            headingDeg: 315,
            mapLabelSide: 'right',
          },
          {
            label: 'Liên hệ',
            linkType: 'url',
            url: '/contact/',
            visible: true,
            zoneCode: 'control tower',
            distanceM: 1200,
            headingDeg: 0,
            mapLabelSide: 'left',
          },
        ],
      },
      user: editor,
      overrideAccess: false,
    })

    expect(saved.bayWorld?.enabled).toBe(true)
    expect(saved.bayWorld?.homeLabel).toBe('HOMEPOINT')
    expect(saved.header?.[0]?.zoneCode).toBe('TRAINING ZONE')
    expect(saved.header?.[0]?.distanceM).toBe(450)
    expect(saved.header?.[0]?.headingDeg).toBe(315)
    expect(saved.header?.[1]?.zoneCode).toBe('CONTROL TOWER')
    expect(saved.header?.[1]?.headingDeg).toBe(0)
    expect(saved.header?.[1]?.mapLabelSide).toBe('left')

    // Validation rejects duplicate zoneCode (case-insensitive)
    await expect(
      payload.updateGlobal({
        slug: 'navigation',
        data: {
          header: [
            {
              label: 'Khóa học',
              linkType: 'url',
              url: '/courses/',
              visible: true,
              zoneCode: 'TRAINING ZONE',
              distanceM: 450,
              headingDeg: 315,
            },
            {
              label: 'Dự án',
              linkType: 'url',
              url: '/projects/',
              visible: true,
              zoneCode: 'training zone',
              distanceM: 650,
              headingDeg: 40,
            },
          ],
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Validation rejects zoneCode without distanceM
    await expect(
      payload.updateGlobal({
        slug: 'navigation',
        data: {
          header: [
            {
              label: 'Khóa học',
              linkType: 'url',
              url: '/courses/',
              visible: true,
              zoneCode: 'TRAINING ZONE',
              headingDeg: 315,
            },
          ],
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Consultant still denied
    await expect(
      payload.updateGlobal({
        slug: 'navigation',
        data: { bayWorld: { enabled: false, homeLabel: 'HOMEPOINT' } },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })
})
