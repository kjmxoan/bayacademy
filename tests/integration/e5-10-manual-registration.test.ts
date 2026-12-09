import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { isValidRegistrationCode } from '@/domain/registration'
import { createManualRegistrationCore } from '@/lib/registration-manual'
import { extractRelationId } from '@/lib/seo'
import { parseVnDateTime } from '@/lib/time'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const BASE_NOW = parseVnDateTime('2026-12-09', '10:30:00')

describe('E5-10 — Manual registration creation by Admin & Consultant (BR-REG-10, BR-REG-02)', () => {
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
    const admin = await createUser(payload, { roles: ['admin'], name: 'Quản trị E5-10' })
    const consultantA = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên Lan',
    })
    const consultantB = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên Hùng',
    })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Biên tập viên Mai' })
    const inactiveConsultant = await createUser(payload, {
      roles: ['consultant'],
      name: 'Tư vấn viên Đã nghỉ',
      active: false,
    })

    const locHn = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở Hà Nội', slug: 'ha-noi-e510', city: 'Hà Nội', active: true },
      user: admin,
      overrideAccess: false,
    })

    const locHcm = await payload.create({
      collection: 'locations',
      data: { name: 'Cơ sở TP.HCM', slug: 'tp-hcm-e510', city: 'TP.HCM', active: true },
      user: admin,
      overrideAccess: false,
    })

    const courseA = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam Thực Chiến',
        slug: 'flycam-thuc-chien-e510',
        acceptsWaitlist: true,
        availableLocations: [locHn.id, locHcm.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const courseB = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Nâng Cao',
        slug: 'fpv-nang-cao-e510',
        acceptsWaitlist: true,
        availableLocations: [locHn.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const openClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'Flycam Thực Chiến · K10',
        course: courseA.id,
        location: locHn.id,
        startDate: '2027-02-15T01:00:00.000Z',
        capacity: 10,
        priceVnd: 5_500_000,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    return {
      admin,
      consultantA,
      consultantB,
      editor,
      inactiveConsultant,
      locHn,
      locHcm,
      courseA,
      courseB,
      openClass,
    }
  }

  it('creates all 3 manual registration types (class, waitlist, early_bird) with status NEW, consentAt, and creator activity', async () => {
    const { admin, consultantA, locHn, locHcm, courseA, courseB, openClass } = await seedFixture()

    // 1) class registration (Admin creates with source='phone' and assigns to consultantA)
    const classRes = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Nguyễn Minh Tuấn',
        phone: '+84 912 345 678',
        email: 'tuan@example.com',
        zalo: '0912345678',
        source: 'phone',
        assignedToId: consultantA.id,
        consentConfirmed: true,
        note: 'Khách gọi hotline hỏi lịch khai giảng tháng 2.',
      },
    })

    expect(classRes.ok).toBe(true)
    if (!classRes.ok) return

    expect(isValidRegistrationCode(classRes.code)).toBe(true)
    expect(classRes.status).toBe('NEW')
    expect(classRes.source).toBe('phone')
    expect(classRes.assignedToId).toBe(consultantA.id)

    const savedClassReg = await payload.findByID({
      collection: 'registrations',
      id: classRes.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(savedClassReg.status).toBe('NEW')
    expect(savedClassReg.type).toBe('class')
    expect(savedClassReg.phone).toBe('0912345678')
    expect(savedClassReg.source).toBe('phone')
    expect(savedClassReg.consentConfirmed).toBe(true)
    expect(savedClassReg.consentAt).toBe(BASE_NOW.toISOString())
    expect(extractRelationId(savedClassReg.class)).toBe(openClass.id)
    expect(extractRelationId(savedClassReg.assignedTo)).toBe(consultantA.id)

    const classActivities = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: classRes.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(classActivities.docs).toHaveLength(1)
    expect(extractRelationId(classActivities.docs[0]?.actor)).toBe(admin.id)
    expect(classActivities.docs[0]?.note).toContain(
      'Nhân viên tạo phiếu thủ công (nguồn: Gọi điện)',
    )

    // 2) waitlist registration (source='facebook', Admin leaves unassigned)
    const waitlistRes = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'waitlist',
        courseId: courseA.id,
        fullName: 'Lê Thu Hà',
        phone: '0988 111 222',
        preferredLocationId: locHcm.id,
        preferredMonth: '2027-03',
        preferredSlot: 'weekend',
        source: 'facebook',
        consentConfirmed: true,
        note: 'Khách nhắn fanpage chờ đợt TP.HCM tháng 3.',
      },
    })
    expect(waitlistRes.ok).toBe(true)
    if (!waitlistRes.ok) return

    const savedWaitlist = await payload.findByID({
      collection: 'registrations',
      id: waitlistRes.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(savedWaitlist.type).toBe('waitlist')
    expect(savedWaitlist.status).toBe('NEW')
    expect(savedWaitlist.source).toBe('facebook')
    expect(extractRelationId(savedWaitlist.preferredLocation)).toBe(locHcm.id)
    expect(savedWaitlist.preferredMonth).toBe('2027-03')
    expect(extractRelationId(savedWaitlist.assignedTo)).toBeUndefined()

    const waitlistActivities = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: waitlistRes.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(waitlistActivities.docs).toHaveLength(1)
    expect(waitlistActivities.docs[0]?.note).toContain(
      'Nhân viên tạo phiếu thủ công (nguồn: Facebook)',
    )

    // 3) early_bird registration (Consultant creates with source='zalo' -> auto-assigned to self)
    const earlyRes = await createManualRegistrationCore({
      payload,
      user: consultantA,
      now: BASE_NOW,
      input: {
        type: 'early_bird',
        courseId: courseB.id,
        fullName: 'Phạm Quang Huy',
        phone: '0977 333 444',
        preferredLocationId: locHn.id,
        preferredMonth: '2027-04',
        preferredSlot: 'flexible',
        source: 'zalo',
        consentConfirmed: true,
      },
    })
    expect(earlyRes.ok).toBe(true)
    if (!earlyRes.ok) return

    const savedEarly = await payload.findByID({
      collection: 'registrations',
      id: earlyRes.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(savedEarly.type).toBe('early_bird')
    expect(savedEarly.status).toBe('NEW')
    expect(savedEarly.source).toBe('zalo')
    expect(extractRelationId(savedEarly.assignedTo)).toBe(consultantA.id)

    const earlyActivities = await payload.find({
      collection: 'registration-activities',
      where: { registration: { equals: earlyRes.id } },
      depth: 0,
      overrideAccess: true,
    })
    expect(earlyActivities.docs).toHaveLength(1)
    expect(extractRelationId(earlyActivities.docs[0]?.actor)).toBe(consultantA.id)
    expect(earlyActivities.docs[0]?.note).toContain('Nhân viên tạo phiếu thủ công (nguồn: Zalo)')
  })

  it('rejects source="web" and missing consent confirmation on server validation', async () => {
    const { admin, courseA, openClass } = await seedFixture()

    const webSourceRes = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Nguồn Web',
        phone: '0912345678',
        source: 'web' as never,
        consentConfirmed: true,
      },
    })
    expect(webSourceRes.ok).toBe(false)
    if (!webSourceRes.ok && webSourceRes.errorCode === 'VALIDATION_ERROR') {
      expect(webSourceRes.fieldErrors?.source).toContain('Website')
    } else {
      throw new Error(
        `Expected VALIDATION_ERROR for web source, got: ${JSON.stringify(webSourceRes)}`,
      )
    }

    const noConsentRes = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Chưa Đồng Ý',
        phone: '0912345679',
        source: 'phone',
        consentConfirmed: false,
      },
    })
    expect(noConsentRes.ok).toBe(false)
    if (!noConsentRes.ok && noConsentRes.errorCode === 'VALIDATION_ERROR') {
      expect(noConsentRes.fieldErrors?.consentConfirmed).toBeTruthy()
    } else {
      throw new Error(
        `Expected VALIDATION_ERROR for missing consent, got: ${JSON.stringify(noConsentRes)}`,
      )
    }

    const total = await payload.count({ collection: 'registrations', overrideAccess: true })
    expect(total.totalDocs).toBe(0)
  })

  it('prevents duplicate open registration for same phone + course (BR-REG-02) and returns existing code & ID', async () => {
    const { admin, consultantA, consultantB, courseA, openClass } = await seedFixture()

    const first = await createManualRegistrationCore({
      payload,
      user: consultantA,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Nguyễn Thị Mai',
        phone: '0912 888 999',
        source: 'zalo',
        consentConfirmed: true,
      },
    })
    expect(first.ok).toBe(true)
    if (!first.ok) return

    // Same phone (different format) + same course -> rejected with existing code & ID
    const duplicateBySelf = await createManualRegistrationCore({
      payload,
      user: consultantA,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Nguyễn Thị Mai',
        phone: '+84912888999',
        source: 'phone',
        consentConfirmed: true,
      },
    })

    expect(duplicateBySelf.ok).toBe(false)
    if (!duplicateBySelf.ok && duplicateBySelf.errorCode === 'DUPLICATE_OPEN_REGISTRATION') {
      expect(duplicateBySelf.existingCode).toBe(first.code)
      expect(duplicateBySelf.existingRegistrationId).toBe(first.id)
      expect(duplicateBySelf.canViewExisting).toBe(true)
      expect(duplicateBySelf.error).toContain(`Khách đã có phiếu đang mở: ${first.code}`)
    } else {
      throw new Error(
        `Expected DUPLICATE_OPEN_REGISTRATION, got: ${JSON.stringify(duplicateBySelf)}`,
      )
    }

    // Consultant B trying same phone + course -> also blocked, canViewExisting=false because ticket belongs to consultantA
    const duplicateByOtherConsultant = await createManualRegistrationCore({
      payload,
      user: consultantB,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Nguyễn Thị Mai',
        phone: '0912888999',
        source: 'phone',
        consentConfirmed: true,
      },
    })
    expect(duplicateByOtherConsultant.ok).toBe(false)
    if (
      !duplicateByOtherConsultant.ok &&
      duplicateByOtherConsultant.errorCode === 'DUPLICATE_OPEN_REGISTRATION'
    ) {
      expect(duplicateByOtherConsultant.existingCode).toBe(first.code)
      expect(duplicateByOtherConsultant.canViewExisting).toBe(false)
    } else {
      throw new Error(
        `Expected DUPLICATE_OPEN_REGISTRATION for consultantB, got: ${JSON.stringify(duplicateByOtherConsultant)}`,
      )
    }

    // Confirm only 1 registration exists in DB
    const countAfterDup = await payload.count({ collection: 'registrations', overrideAccess: true })
    expect(countAfterDup.totalDocs).toBe(1)

    // When prior ticket is CANCELLED, creating a fresh manual registration is allowed
    await payload.update({
      collection: 'registrations',
      id: first.id,
      context: { allowStatusTransition: true },
      data: { status: 'CANCELLED', cancelReason: 'Khách đổi lịch' },
      overrideAccess: true,
    })

    const recreated = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Nguyễn Thị Mai',
        phone: '0912888999',
        source: 'walk_in',
        consentConfirmed: true,
      },
    })
    expect(recreated.ok).toBe(true)
    if (recreated.ok) {
      expect(recreated.code).not.toBe(first.code)
    }
  })

  it('enforces role & assignment permissions and does not apply IP rate limits to staff', async () => {
    const { admin, consultantA, consultantB, editor, inactiveConsultant, courseA, openClass } =
      await seedFixture()

    // Editor is forbidden
    const editorRes = await createManualRegistrationCore({
      payload,
      user: editor,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Editor',
        phone: '0911000111',
        source: 'phone',
        consentConfirmed: true,
      },
    })
    expect(editorRes.ok).toBe(false)
    if (!editorRes.ok) {
      expect(editorRes.errorCode).toBe('FORBIDDEN')
    }

    // Unauthenticated is forbidden
    const guestRes = await createManualRegistrationCore({
      payload,
      user: null,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Ẩn Danh',
        phone: '0911000112',
        source: 'phone',
        consentConfirmed: true,
      },
    })
    expect(guestRes.ok).toBe(false)
    if (!guestRes.ok) {
      expect(guestRes.errorCode).toBe('FORBIDDEN')
    }

    // Consultant attempting to assign to another consultant is forbidden
    const crossAssignRes = await createManualRegistrationCore({
      payload,
      user: consultantA,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Gán Chéo',
        phone: '0911000113',
        source: 'zalo',
        assignedToId: consultantB.id,
        consentConfirmed: true,
      },
    })
    expect(crossAssignRes.ok).toBe(false)
    if (!crossAssignRes.ok) {
      expect(crossAssignRes.errorCode).toBe('FORBIDDEN')
    }

    // Admin attempting to assign to inactive consultant is rejected
    const inactiveAssignRes = await createManualRegistrationCore({
      payload,
      user: admin,
      now: BASE_NOW,
      input: {
        type: 'class',
        courseId: courseA.id,
        classId: openClass.id,
        fullName: 'Khách Gán Nghỉ',
        phone: '0911000114',
        source: 'other',
        assignedToId: inactiveConsultant.id,
        consentConfirmed: true,
      },
    })
    expect(inactiveAssignRes.ok).toBe(false)
    if (!inactiveAssignRes.ok) {
      expect(inactiveAssignRes.errorCode).toBe('VALIDATION_ERROR')
    }

    // Staff can create more than 5 tickets rapidly without IP rate limit
    for (let i = 0; i < 6; i += 1) {
      const res = await createManualRegistrationCore({
        payload,
        user: consultantA,
        now: BASE_NOW,
        input: {
          type: 'class',
          courseId: courseA.id,
          classId: openClass.id,
          fullName: `Khách Tạo Nhanh ${i + 1}`,
          phone: `091100020${i}`,
          source: 'phone',
          consentConfirmed: true,
        },
      })
      expect(res.ok, `Expected manual ticket #${i + 1} to succeed without IP rate limit`).toBe(true)
      if (res.ok) {
        expect(res.assignedToId).toBe(consultantA.id)
      }
    }
  })
})
