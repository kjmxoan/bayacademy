import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { recordRegistrationPayment } from '@/lib/registration-payments'
import {
  addQuickRegistrationActivityNote,
  getRegistrationDetailWorkspace,
  queryRegistrationListWorkspace,
} from '@/lib/registration-workspace'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-09', '10:00:00')

describe('E5-08 — Registration workspace list queries, normalized phone search, detail workspace & quick notes', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedFixture() {
    const [admin, consultantA, consultantB, editor] = await Promise.all([
      createUser(payload, {
        email: 'admin-e5-08@bayacademy.vn',
        name: 'Quản Trị E5-08',
        roles: ['admin'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-a-e5-08@bayacademy.vn',
        name: 'Tư Vấn A',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'tv-b-e5-08@bayacademy.vn',
        name: 'Tư Vấn B',
        roles: ['consultant'],
        active: true,
      }),
      createUser(payload, {
        email: 'editor-e5-08@bayacademy.vn',
        name: 'Biên Tập E5-08',
        roles: ['editor'],
        active: true,
      }),
    ])

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        bank: {
          bankBin: '970436',
          accountNumber: '0123456789',
          accountName: 'CONG TY BAY ACADEMY',
        },
      },
      user: admin,
      overrideAccess: false,
    })

    const location = await payload.create({
      collection: 'locations',
      data: {
        name: 'Sân bay Hòa Lạc',
        slug: 'hoa-lac-e5-08',
        city: 'Hà Nội',
        active: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const course = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Workspace E5-08',
        slug: 'fpv-workspace-e5-08',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const cls = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV K08 E5-08',
        course: course.id,
        location: location.id,
        startDate: '2027-03-15T01:00:00.000Z',
        capacity: 10,
        priceVnd: 7_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const regOfA = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'HELD',
        fullName: 'Khách Của A',
        phone: '0912345678',
        email: 'khach.a@example.test',
        course: course.id,
        class: cls.id,
        assignedTo: consultantA.id,
        heldAt: FIXED_NOW.toISOString(),
        amountDueVnd: 7_500_000,
        lastActivityAt: new Date(FIXED_NOW.getTime() + 60_000).toISOString(),
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    const regUnassigned = await payload.create({
      collection: 'registrations',
      data: {
        type: 'waitlist',
        fullName: 'Khách Chưa Giao',
        phone: '0987654321',
        course: course.id,
        lastActivityAt: new Date(FIXED_NOW.getTime() + 120_000).toISOString(),
        source: 'zalo',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    const regOfB = await payload.create({
      collection: 'registrations',
      data: {
        type: 'class',
        fullName: 'Khách Bí Mật Của B',
        phone: '0933445566',
        course: course.id,
        class: cls.id,
        assignedTo: consultantB.id,
        lastActivityAt: new Date(FIXED_NOW.getTime() + 180_000).toISOString(),
        source: 'phone',
        consentConfirmed: true,
      } as never,
      user: admin,
      overrideAccess: false,
    })

    // Record partial payment 5,000,000 on regOfA -> remaining = 2,500,000
    await recordRegistrationPayment(payload, {
      registrationId: regOfA.id,
      amountVnd: 5_000_000,
      method: 'bank_transfer',
      paidAt: FIXED_NOW,
      user: consultantA,
      now: FIXED_NOW,
    })

    return { admin, consultantA, consultantB, editor, course, cls, regOfA, regUnassigned, regOfB }
  }

  it('scopes list queries by role, normalizes phone search across formats, computes remaining VND, and blocks editor/guest', async () => {
    const { admin, consultantA, consultantB, editor, course, cls, regOfA, regUnassigned, regOfB } =
      await seedFixture()

    // Editor & guest denied
    expect(await queryRegistrationListWorkspace(payload, { user: editor })).toBeNull()
    expect(await queryRegistrationListWorkspace(payload, { user: null })).toBeNull()

    // Consultant A sees own + unassigned (sorted by lastActivityAt desc), NEVER Consultant B's ticket
    const listA = await queryRegistrationListWorkspace(payload, { user: consultantA })
    expect(listA).not.toBeNull()
    expect(listA?.docs.map((d) => d.id)).toEqual([regUnassigned.id, regOfA.id])
    expect(listA?.counts).toEqual({
      all: 2,
      mine: 1,
      unassigned: 1,
      inactiveAssignee: 0,
    })

    // Remaining VND computed accurately for HELD ticket with partial payment
    const rowA = listA?.docs.find((d) => d.id === regOfA.id)
    expect(rowA?.remainingVnd).toBe(2_500_000)
    expect(rowA?.remainingLabel).toBe('2.500.000 ₫')

    // Searching by phone with spaces AND +84 finds regOfA
    const searchSpaces = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: { search: '0912 345 678' },
    })
    expect(searchSpaces?.docs.map((d) => d.id)).toEqual([regOfA.id])

    const searchPlus84 = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: { search: '+84912345678' },
    })
    expect(searchPlus84?.docs.map((d) => d.id)).toEqual([regOfA.id])

    // Searching by code (case-insensitive) finds regOfA
    const searchCode = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: { search: regOfA.code.toLowerCase() },
    })
    expect(searchCode?.docs.map((d) => d.id)).toEqual([regOfA.id])

    // Consultant A searching Consultant B's exact phone gets 0 results (access control enforced!)
    const searchOtherPhone = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: { search: '0933 445 566' },
    })
    expect(searchOtherPhone?.docs).toEqual([])

    // Filter by status, course, class, and quickFilter "mine"
    const mineHeld = await queryRegistrationListWorkspace(payload, {
      user: consultantA,
      filters: {
        quickFilter: 'mine',
        status: 'HELD',
        courseId: course.id,
        classId: cls.id,
      },
    })
    expect(mineHeld?.docs.map((d) => d.id)).toEqual([regOfA.id])

    // Admin sees all 3 tickets and can filter by Consultant B
    const adminByB = await queryRegistrationListWorkspace(payload, {
      user: admin,
      filters: { assigneeId: consultantB.id },
    })
    expect(adminByB?.docs.map((d) => d.id)).toEqual([regOfB.id])
  })

  it('builds 1-screen detail workspace with Zalo message (exact remaining VND + code) and enforces E5-06 ownership on quick notes', async () => {
    const { consultantA, consultantB, editor, regOfA, regUnassigned } = await seedFixture()

    // Consultant B & Editor cannot open Consultant A's detail workspace
    expect(
      await getRegistrationDetailWorkspace(payload, {
        registrationId: regOfA.id,
        user: consultantB,
      }),
    ).toBeNull()
    expect(
      await getRegistrationDetailWorkspace(payload, {
        registrationId: regOfA.id,
        user: editor,
      }),
    ).toBeNull()

    // Consultant A loads detail workspace for own HELD ticket
    const workspace = await getRegistrationDetailWorkspace(payload, {
      registrationId: regOfA.id,
      user: consultantA,
    })
    expect(workspace).not.toBeNull()
    expect(workspace?.canAddQuickNote).toBe(true)
    expect(workspace?.telHref).toBe('tel:0912345678')
    expect(workspace?.zaloHref).toBe('https://zalo.me/0912345678')

    // Zalo copy message contains course, class, start date, remaining VND, bank info, and code (no PII)
    expect(workspace?.zaloMessage).toContain('Khóa FPV Workspace E5-08')
    expect(workspace?.zaloMessage).toContain('FPV K08 E5-08')
    expect(workspace?.zaloMessage).toContain('15/03/2027')
    expect(workspace?.zaloMessage).toContain('2.500.000 ₫')
    expect(workspace?.zaloMessage).toContain('0123456789')
    expect(workspace?.zaloMessage).toContain('CONG TY BAY ACADEMY')
    expect(workspace?.zaloMessage).toContain(regOfA.code)
    expect(workspace?.zaloMessage).not.toContain('0912345678')
    expect(workspace?.zaloMessage).not.toContain('khach.a@example.test')

    // Consultant A CANNOT add quick note on unassigned ticket (E5-06 rule preserved!)
    await expect(
      addQuickRegistrationActivityNote(payload, {
        registrationId: regUnassigned.id,
        kind: 'note',
        note: 'Thử ghi khi chưa nhận phiếu',
        user: consultantA,
      }),
    ).rejects.toThrow()

    // Consultant A CAN add quick note on own ticket -> appears at top of timeline
    const added = await addQuickRegistrationActivityNote(payload, {
      registrationId: regOfA.id,
      kind: 'note',
      note: 'Đã gọi nhắc chuyển nốt 2,5 triệu trước ngày khai giảng',
      user: consultantA,
    })
    expect(added.item.kind).toBe('note')
    expect(added.item.note).toBe('Đã gọi nhắc chuyển nốt 2,5 triệu trước ngày khai giảng')

    const refreshed = await getRegistrationDetailWorkspace(payload, {
      registrationId: regOfA.id,
      user: consultantA,
    })
    expect(refreshed?.timeline[0]?.id).toBe(added.item.id)
  })
})
