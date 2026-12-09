import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { loadSeatsTakenByClassIds } from '@/lib/course-data'
import { getTxDb, requireTxDb } from '@/lib/db-tx'
import { claimRegistration } from '@/lib/registration-assignment'
import {
  getRegistrationTransitionPanelState,
  RegistrationTransitionError,
  switchRegistrationClass,
  transitionRegistration,
} from '@/lib/registration-transition'
import { extractRelationId } from '@/lib/seo'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const FIXED_NOW = parseVnDateTime('2026-12-08', '10:00:00')

describe('E5-05 — Safe seat hold, release, and class switch (BR-REG-05, BR-REG-06, AC-REG-05)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await destroyTestPayload(payload)
  })

  async function seedBaseFixture() {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin E5-05' })
    const consultantA = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên A',
    })
    const consultantB = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên B',
    })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập viên' })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Sân bay Hòa Lạc', slug: 'hoa-lac', city: 'Hà Nội', active: true },
      user: admin,
      overrideAccess: false,
    })

    const courseA = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Thực Chiến',
        slug: 'fpv-thuc-chien',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const courseB = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam Cinematic',
        slug: 'flycam-cinematic',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return { admin, consultantA, consultantB, editor, location, courseA, courseB }
  }

  it('AC-REG-05: runs 10 concurrent 2-way seat-hold races on a 1-seat class — exactly 1 succeeds and 1 receives SEAT_UNAVAILABLE every single time', async () => {
    const { admin, consultantA, consultantB, location, courseA } = await seedBaseFixture()

    for (let iteration = 0; iteration < 10; iteration += 1) {
      const singleSeatClass = await payload.create({
        collection: 'classes',
        data: {
          name: `FPV K-Race-${iteration + 1}`,
          course: courseA.id,
          location: location.id,
          startDate: '2027-02-15T01:00:00.000Z',
          capacity: 1,
          priceVnd: 7_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      })

      const [reg1, reg2] = await Promise.all([
        payload.create({
          collection: 'registrations',
          context: { allowInitialStatus: true },
          data: {
            type: 'class',
            status: 'CONTACTED',
            fullName: `Học Viên Race ${iteration}-1`,
            phone: `091100${String(iteration).padStart(2, '0')}01`,
            course: courseA.id,
            assignedTo: consultantA.id,
            source: 'web',
            consentConfirmed: true,
          } as never,
          overrideAccess: true,
        }),
        payload.create({
          collection: 'registrations',
          context: { allowInitialStatus: true },
          data: {
            type: 'class',
            status: 'CONTACTED',
            fullName: `Học Viên Race ${iteration}-2`,
            phone: `091100${String(iteration).padStart(2, '0')}02`,
            course: courseA.id,
            assignedTo: consultantB.id,
            source: 'web',
            consentConfirmed: true,
          } as never,
          overrideAccess: true,
        }),
      ])

      const outcomes = await Promise.allSettled([
        transitionRegistration(payload, {
          registrationId: reg1.id,
          to: 'HELD',
          classId: singleSeatClass.id,
          reason: `Giữ chỗ lượt ${iteration + 1} - A`,
          user: consultantA,
          now: FIXED_NOW,
        }),
        transitionRegistration(payload, {
          registrationId: reg2.id,
          to: 'HELD',
          classId: singleSeatClass.id,
          reason: `Giữ chỗ lượt ${iteration + 1} - B`,
          user: consultantB,
          now: FIXED_NOW,
        }),
      ])

      const fulfilled = outcomes.filter((o) => o.status === 'fulfilled')
      const rejected = outcomes.filter((o) => o.status === 'rejected')

      expect(fulfilled, `Iteration ${iteration + 1}: expected exactly 1 winner`).toHaveLength(1)
      expect(rejected, `Iteration ${iteration + 1}: expected exactly 1 loser`).toHaveLength(1)

      const win = fulfilled[0]!.value
      expect(win.registration.status).toBe('HELD')
      expect(win.registration.class).toBe(singleSeatClass.id)
      expect(win.registration.heldAt).toBe(FIXED_NOW.toISOString())
      expect(win.registration.amountDueVnd).toBe(7_500_000)

      const err = rejected[0]!.reason
      expect(err).toBeInstanceOf(RegistrationTransitionError)
      expect((err as RegistrationTransitionError).code).toBe('SEAT_UNAVAILABLE')
      expect((err as RegistrationTransitionError).statusCode).toBe(409)
      expect((err as RegistrationTransitionError).message).toContain('hết chỗ')

      // Verify seatsTaken never exceeds capacity (1)
      const seatsMap = await loadSeatsTakenByClassIds(payload, [singleSeatClass.id])
      expect(seatsMap.get(String(singleSeatClass.id))).toBe(1)
    }
  })

  it('rejects holding seats on full, postponed, closed, draft, wrong-course, and unclaimed tickets, and allows holding once consultant claims the ticket', async () => {
    const { admin, consultantA, consultantB, location, courseA, courseB } = await seedBaseFixture()

    const [openClassA, fullClassA, postponedClassA, draftClassA, otherCourseClassB] =
      await Promise.all([
        payload.create({
          collection: 'classes',
          data: {
            name: 'FPV K10 (Còn chỗ)',
            course: courseA.id,
            location: location.id,
            startDate: '2027-02-20T01:00:00.000Z',
            capacity: 5,
            priceVnd: 8_200_000,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
        payload.create({
          collection: 'classes',
          data: {
            name: 'FPV K09 (Đã đầy)',
            course: courseA.id,
            location: location.id,
            startDate: '2027-02-18T01:00:00.000Z',
            capacity: 1,
            priceVnd: 8_000_000,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
        payload.create({
          collection: 'classes',
          data: {
            name: 'FPV K11 (Tạm hoãn)',
            course: courseA.id,
            location: location.id,
            startDate: '2027-02-25T01:00:00.000Z',
            capacity: 5,
            priceVnd: 8_000_000,
            postponed: true,
            postponedNote: 'Dời lịch vì thời tiết',
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
        payload.create({
          collection: 'classes',
          data: {
            name: 'FPV K12 (Nháp)',
            course: courseA.id,
            location: location.id,
            startDate: '2027-03-01T01:00:00.000Z',
            capacity: 5,
            priceVnd: 8_000_000,
            _status: 'draft',
          },
          user: admin,
          overrideAccess: false,
        }),
        payload.create({
          collection: 'classes',
          data: {
            name: 'Flycam K01 (Khóa khác)',
            course: courseB.id,
            location: location.id,
            startDate: '2027-02-22T01:00:00.000Z',
            capacity: 5,
            priceVnd: 6_500_000,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
      ])

    // Fill fullClassA with 1 PAID registration
    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'PAID',
        fullName: 'Học Viên Đã Đóng Tiền',
        phone: '0921000000',
        course: courseA.id,
        class: fullClassA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Unassigned CONTACTED ticket for courseA: consultant MUST claim via "Nhận phiếu" first (E5-06)
    const unassignedReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'waitlist',
        status: 'CONTACTED',
        fullName: 'Khách Chưa Giao',
        phone: '0921000001',
        course: courseA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // 0. Unclaimed ticket -> NOT_ASSIGNED (403)
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'HELD',
        classId: openClassA.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({
      code: 'NOT_ASSIGNED',
      statusCode: 403,
      message: 'Hãy bấm Nhận phiếu trước khi xử lý.',
    })

    // Consultant A claims the ticket first via "Nhận phiếu"
    await claimRegistration(payload, {
      registrationId: unassignedReg.id,
      user: consultantA,
      now: FIXED_NOW,
    })

    // 1. Full class -> SEAT_UNAVAILABLE (409)
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'HELD',
        classId: fullClassA.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'SEAT_UNAVAILABLE', statusCode: 409 })

    // 2. Postponed class -> rejected
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'HELD',
        classId: postponedClassA.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', statusCode: 400 })

    // 3. Draft class -> rejected
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'HELD',
        classId: draftClassA.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', statusCode: 400 })

    // 4. Class belonging to another course -> rejected
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'HELD',
        classId: otherCourseClassB.id,
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED', statusCode: 400 })

    // 5. Valid open class -> succeeds for claiming consultantA
    const heldResult = await transitionRegistration(payload, {
      registrationId: unassignedReg.id,
      to: 'HELD',
      classId: openClassA.id,
      reason: 'Khách chốt học đợt tháng 2',
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(heldResult.registration.status).toBe('HELD')
    expect(heldResult.registration.class).toBe(openClassA.id)
    expect(heldResult.registration.heldAt).toBe(FIXED_NOW.toISOString())
    expect(heldResult.registration.amountDueVnd).toBe(8_200_000)
    expect(heldResult.registration.assignedTo).toBe(consultantA.id)
    expect(heldResult.activity.kind).toBe('status_change')
    expect(heldResult.activity.note).toContain(openClassA.name)

    // Consultant B cannot touch Consultant A's now-assigned ticket
    await expect(
      transitionRegistration(payload, {
        registrationId: unassignedReg.id,
        to: 'CANCELLED',
        reason: 'Thử hủy',
        user: consultantB,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ statusCode: 403 })
  })

  it('enforces Admin-only seat release (HELD -> CONTACTED/CANCELLED) with class lock, freed seat, and class name in activity', async () => {
    const { admin, consultantA, location, courseA } = await seedBaseFixture()

    const cls = await payload.create({
      collection: 'classes',
      data: {
        name: 'FPV K20 (1 Chỗ)',
        course: courseA.id,
        location: location.id,
        startDate: '2027-02-20T01:00:00.000Z',
        capacity: 1,
        priceVnd: 7_900_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const [reg1, reg2] = await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'CONTACTED',
          fullName: 'Khách Giữ Trước',
          phone: '0931000001',
          course: courseA.id,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'CONTACTED',
          fullName: 'Khách Chờ Chỗ',
          phone: '0931000002',
          course: courseA.id,
          assignedTo: consultantA.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ])

    await transitionRegistration(payload, {
      registrationId: reg1.id,
      to: 'HELD',
      classId: cls.id,
      user: consultantA,
      now: FIXED_NOW,
    })
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id))).toBe(1)

    // Consultant trying to release seat -> 403
    await expect(
      transitionRegistration(payload, {
        registrationId: reg1.id,
        to: 'CONTACTED',
        reason: 'Tư vấn viên tự trả chỗ',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_TRANSITION', statusCode: 403 })

    // Admin releases seat with reason -> succeeds, logs released class name, frees seat
    const released = await transitionRegistration(payload, {
      registrationId: reg1.id,
      to: 'CONTACTED',
      reason: 'Khách đổi kế hoạch công tác',
      user: admin,
      now: FIXED_NOW,
    })
    expect(released.registration.status).toBe('CONTACTED')
    expect(released.registration.heldAt).toBeNull()
    expect(released.activity.kind).toBe('status_change')
    expect(released.activity.fromStatus).toBe('HELD')
    expect(released.activity.toStatus).toBe('CONTACTED')
    expect(released.activity.note).toContain(cls.name)
    expect(released.activity.note).toContain('Khách đổi kế hoạch công tác')
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id)) ?? 0).toBe(0)

    // Freed seat can now be held by reg2!
    const reg2Held = await transitionRegistration(payload, {
      registrationId: reg2.id,
      to: 'HELD',
      classId: cls.id,
      user: consultantA,
      now: FIXED_NOW,
    })
    expect(reg2Held.registration.status).toBe('HELD')
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id))).toBe(1)

    // Admin releasing via HELD -> CANCELLED also logs class name and frees seat
    const cancelled = await transitionRegistration(payload, {
      registrationId: reg2.id,
      to: 'CANCELLED',
      reason: 'Khách hủy đăng ký học',
      user: admin,
      now: FIXED_NOW,
    })
    expect(cancelled.registration.status).toBe('CANCELLED')
    expect(cancelled.activity.note).toContain(cls.name)
    expect((await loadSeatsTakenByClassIds(payload, [cls.id])).get(String(cls.id)) ?? 0).toBe(0)
  })

  it('BR-REG-06: Admin switches HELD class atomically (updates amountDueVnd & logs both classes), forbids consultant, and prevents overbooking during concurrent switch + hold', async () => {
    const { admin, consultantA, editor, location, courseA } = await seedBaseFixture()

    const [classLow, classHigh] = await Promise.all([
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV K30 (Tháng 2)',
          course: courseA.id,
          location: location.id,
          startDate: '2027-02-10T01:00:00.000Z',
          capacity: 2,
          priceVnd: 7_000_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV K31 (Tháng 3)',
          course: courseA.id,
          location: location.id,
          startDate: '2027-03-10T01:00:00.000Z',
          capacity: 2,
          priceVnd: 8_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    const reg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'CONTACTED',
        fullName: 'Khách Đổi Lớp',
        phone: '0941000001',
        course: courseA.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    await transitionRegistration(payload, {
      registrationId: reg.id,
      to: 'HELD',
      classId: classLow.id,
      user: consultantA,
      now: FIXED_NOW,
    })

    // Consultant and Editor cannot switch class (403)
    await expect(
      switchRegistrationClass(payload, {
        registrationId: reg.id,
        targetClassId: classHigh.id,
        reason: 'Tư vấn viên thử đổi lớp',
        user: consultantA,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_TRANSITION', statusCode: 403 })

    await expect(
      switchRegistrationClass(payload, {
        registrationId: reg.id,
        targetClassId: classHigh.id,
        user: editor,
        now: FIXED_NOW,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_TRANSITION', statusCode: 403 })

    // Direct update on HELD registration cannot silently mutate class bypassing BR-REG-06
    const bypassed = await payload.update({
      collection: 'registrations',
      id: reg.id,
      data: { class: classHigh.id },
      overrideAccess: true,
    })
    expect(extractRelationId(bypassed.class)).toBe(classLow.id)

    // Admin switches HELD registration from classLow -> classHigh atomically
    const switched = await switchRegistrationClass(payload, {
      registrationId: reg.id,
      targetClassId: classHigh.id,
      reason: 'Khách xin chuyển sang đợt tháng 3',
      user: admin,
      now: FIXED_NOW,
    })
    expect(switched.registration.status).toBe('HELD')
    expect(switched.registration.class).toBe(classHigh.id)
    expect(switched.registration.amountDueVnd).toBe(8_500_000)
    expect(switched.activity.note).toContain(classLow.name)
    expect(switched.activity.note).toContain(classHigh.name)
    expect(switched.activity.note).toContain('Khách xin chuyển sang đợt tháng 3')

    const seatsAfterSwitch = await loadSeatsTakenByClassIds(payload, [classLow.id, classHigh.id])
    expect(seatsAfterSwitch.get(String(classLow.id)) ?? 0).toBe(0)
    expect(seatsAfterSwitch.get(String(classHigh.id)) ?? 0).toBe(1)

    // Concurrent race: Admin switches reg back (classHigh -> targetSingle) while consultant holds targetSingle (capacity 1)
    for (let round = 0; round < 5; round += 1) {
      const originCls = await payload.create({
        collection: 'classes',
        data: {
          name: `FPV Origin-${round}`,
          course: courseA.id,
          location: location.id,
          startDate: '2027-04-01T01:00:00.000Z',
          capacity: 2,
          priceVnd: 7_200_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      })
      const targetSingleCls = await payload.create({
        collection: 'classes',
        data: {
          name: `FPV Target1Seat-${round}`,
          course: courseA.id,
          location: location.id,
          startDate: '2027-04-15T01:00:00.000Z',
          capacity: 1,
          priceVnd: 9_000_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      })

      const [heldSwitcher, contender] = await Promise.all([
        payload.create({
          collection: 'registrations',
          context: { allowInitialStatus: true },
          data: {
            type: 'class',
            status: 'HELD',
            fullName: `Học Viên Đổi ${round}`,
            phone: `095100${String(round).padStart(2, '0')}01`,
            course: courseA.id,
            class: originCls.id,
            heldAt: FIXED_NOW.toISOString(),
            amountDueVnd: 7_200_000,
            source: 'web',
            consentConfirmed: true,
          } as never,
          overrideAccess: true,
        }),
        payload.create({
          collection: 'registrations',
          context: { allowInitialStatus: true },
          data: {
            type: 'class',
            status: 'CONTACTED',
            fullName: `Học Viên Giữ ${round}`,
            phone: `095100${String(round).padStart(2, '0')}02`,
            course: courseA.id,
            assignedTo: consultantA.id,
            source: 'web',
            consentConfirmed: true,
          } as never,
          overrideAccess: true,
        }),
      ])

      const race = await Promise.allSettled([
        switchRegistrationClass(payload, {
          registrationId: heldSwitcher.id,
          targetClassId: targetSingleCls.id,
          reason: 'Đổi đồng thời',
          user: admin,
          now: FIXED_NOW,
        }),
        transitionRegistration(payload, {
          registrationId: contender.id,
          to: 'HELD',
          classId: targetSingleCls.id,
          reason: 'Giữ đồng thời',
          user: consultantA,
          now: FIXED_NOW,
        }),
      ])

      const wins = race.filter((r) => r.status === 'fulfilled')
      const losses = race.filter((r) => r.status === 'rejected')
      expect(wins, `Switch-vs-hold round ${round + 1}: expected 1 win`).toHaveLength(1)
      expect(losses, `Switch-vs-hold round ${round + 1}: expected 1 loss`).toHaveLength(1)
      expect((losses[0]!.reason as RegistrationTransitionError).code).toBe('SEAT_UNAVAILABLE')

      // Target class MUST have exactly 1 seat taken (never 2!)
      const raceSeats = await loadSeatsTakenByClassIds(payload, [originCls.id, targetSingleCls.id])
      expect(raceSeats.get(String(targetSingleCls.id))).toBe(1)

      // If switcher lost, switcher MUST still safely retain its original seat on originCls
      if (race[0]!.status === 'rejected') {
        expect(raceSeats.get(String(originCls.id))).toBe(1)
      } else {
        expect(raceSeats.get(String(originCls.id)) ?? 0).toBe(0)
      }
    }
  })

  it('exposes holdable classes with remaining seats and Admin-only canSwitchClass in transition panel state', async () => {
    const { admin, consultantA, location, courseA, courseB } = await seedBaseFixture()

    const [openCls, fullCls, otherCourseCls] = await Promise.all([
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV Panel Mở',
          course: courseA.id,
          location: location.id,
          startDate: '2027-02-20T01:00:00.000Z',
          capacity: 4,
          priceVnd: 7_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'classes',
        data: {
          name: 'FPV Panel Đầy',
          course: courseA.id,
          location: location.id,
          startDate: '2027-02-22T01:00:00.000Z',
          capacity: 1,
          priceVnd: 7_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      payload.create({
        collection: 'classes',
        data: {
          name: 'Flycam Khóa Khác',
          course: courseB.id,
          location: location.id,
          startDate: '2027-02-25T01:00:00.000Z',
          capacity: 6,
          priceVnd: 6_500_000,
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
    ])

    // Take 1 seat in openCls (3/4 left) and 1 seat in fullCls (0/1 left)
    await Promise.all([
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'HELD',
          fullName: 'Giữ chỗ 1',
          phone: '0961000001',
          course: courseA.id,
          class: openCls.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
      payload.create({
        collection: 'registrations',
        context: { allowInitialStatus: true },
        data: {
          type: 'class',
          status: 'PAID',
          fullName: 'Đóng tiền full',
          phone: '0961000002',
          course: courseA.id,
          class: fullCls.id,
          source: 'web',
          consentConfirmed: true,
        } as never,
        overrideAccess: true,
      }),
    ])

    const contactedReg = await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'class',
        status: 'CONTACTED',
        fullName: 'Khách Chuẩn Bị Giữ Chỗ',
        phone: '0961000003',
        course: courseA.id,
        assignedTo: consultantA.id,
        source: 'web',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    const panelContacted = await getRegistrationTransitionPanelState(payload, {
      registrationId: contactedReg.id,
      user: consultantA,
    })
    expect(panelContacted?.transitions.map((t) => t.to)).toEqual(['WAITING', 'HELD', 'CANCELLED'])
    expect(panelContacted?.transitions.find((t) => t.to === 'HELD')?.requiresClass).toBe(true)
    expect(panelContacted?.canSwitchClass).toBe(false)
    // Only openCls (3 left) is listed — fullCls and otherCourseCls are excluded
    expect(panelContacted?.holdableClasses.map((c) => c.id)).toEqual([openCls.id])
    expect(panelContacted?.holdableClasses[0]?.seatsLeft).toBe(3)
    expect(panelContacted?.holdableClasses.some((c) => c.id === otherCourseCls.id)).toBe(false)

    // Hold seat -> check Admin vs Consultant panel on HELD
    await transitionRegistration(payload, {
      registrationId: contactedReg.id,
      to: 'HELD',
      classId: openCls.id,
      user: consultantA,
      now: FIXED_NOW,
    })

    const adminHeldPanel = await getRegistrationTransitionPanelState(payload, {
      registrationId: contactedReg.id,
      user: admin,
    })
    expect(adminHeldPanel?.canSwitchClass).toBe(true)
    expect(adminHeldPanel?.currentClassId).toBe(openCls.id)
    expect(adminHeldPanel?.currentClassName).toBe(openCls.name)

    const consultantHeldPanel = await getRegistrationTransitionPanelState(payload, {
      registrationId: contactedReg.id,
      user: consultantA,
    })
    expect(consultantHeldPanel?.canSwitchClass).toBe(false)
  })

  it('canary: payload.db.beginTransaction() exposes a working Drizzle tx session via getTxDb/requireTxDb capable of executing SELECT 1', async () => {
    const transactionID = await payload.db.beginTransaction()
    expect(transactionID).toBeTruthy()
    if (!transactionID) {
      throw new Error('payload.db.beginTransaction() did not return a transactionID')
    }

    try {
      const txDb = getTxDb(payload, transactionID)
      expect(txDb).toBeDefined()
      expect(typeof txDb?.execute).toBe('function')

      const requiredTxDb = requireTxDb(payload, transactionID)
      const rawResult = await requiredTxDb.execute(sql`SELECT 1 AS ok`)
      const rows = Array.isArray(rawResult)
        ? rawResult
        : ((rawResult as { rows?: Array<Record<string, unknown>> } | null)?.rows ?? [])

      expect(Number(rows[0]?.ok)).toBe(1)
    } finally {
      await payload.db.rollbackTransaction(transactionID)
    }
  })
})
