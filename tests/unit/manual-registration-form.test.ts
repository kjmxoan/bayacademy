import { describe, expect, it } from 'vitest'

import {
  buildManualRegistrationActivityNote,
  createManualRegistrationSchema,
  MANUAL_REGISTRATION_SOURCE_LABELS,
  MANUAL_REGISTRATION_SOURCES,
} from '@/domain/registration'
import { parseVnDateTime } from '@/lib/time'

const BASE_NOW = parseVnDateTime('2026-12-09', '10:00:00')

describe('E5-10 — Manual registration Zod schema & domain helpers (BR-REG-10)', () => {
  it('accepts all 5 non-web sources (phone, zalo, facebook, walk_in, other) and normalizes VN phone', () => {
    const schema = createManualRegistrationSchema(BASE_NOW)

    for (const source of MANUAL_REGISTRATION_SOURCES) {
      const res = schema.safeParse({
        type: 'class',
        courseId: 10,
        classId: 25,
        fullName: '  Nguyễn Văn An  ',
        phone: '+84 912 345 678',
        email: 'an@example.com',
        zalo: '0912345678',
        source,
        consentConfirmed: true,
        note: 'Khách gọi hỏi lịch cuối tuần',
      })
      expect(res.success, `Expected source "${source}" to be valid`).toBe(true)
      if (res.success) {
        expect(res.data.phone).toBe('0912345678')
        expect(res.data.fullName).toBe('Nguyễn Văn An')
        expect(res.data.source).toBe(source)
      }
    }
  })

  it('rejects source="web" with a clear Vietnamese validation error', () => {
    const schema = createManualRegistrationSchema(BASE_NOW)
    const res = schema.safeParse({
      type: 'class',
      courseId: 10,
      classId: 25,
      fullName: 'Nguyễn Văn An',
      phone: '0912345678',
      source: 'web',
      consentConfirmed: true,
    })

    expect(res.success).toBe(false)
    if (!res.success) {
      const sourceIssue = res.error.issues.find((i) => i.path[0] === 'source')
      expect(sourceIssue?.message).toContain('Website')
    }
  })

  it('rejects missing consent confirmation and missing classId when type="class"', () => {
    const schema = createManualRegistrationSchema(BASE_NOW)
    const res = schema.safeParse({
      type: 'class',
      courseId: 10,
      fullName: 'Nguyễn Văn An',
      phone: '0912345678',
      source: 'phone',
      consentConfirmed: false,
    })

    expect(res.success).toBe(false)
    if (!res.success) {
      expect(res.error.issues.some((i) => i.path[0] === 'consentConfirmed')).toBe(true)
      expect(res.error.issues.some((i) => i.path[0] === 'classId')).toBe(true)
    }
  })

  it('accepts waitlist and early_bird without classId and validates preferredMonth against VN time', () => {
    const schema = createManualRegistrationSchema(BASE_NOW)

    const validWaitlist = schema.safeParse({
      type: 'waitlist',
      courseId: 10,
      fullName: 'Trần Minh Khôi',
      phone: '0987 654 321',
      preferredLocationId: 3,
      preferredMonth: '2027-01',
      preferredSlot: 'weekend',
      source: 'zalo',
      consentConfirmed: true,
    })
    expect(validWaitlist.success).toBe(true)

    const pastMonth = schema.safeParse({
      type: 'early_bird',
      courseId: 10,
      fullName: 'Trần Minh Khôi',
      phone: '0987654321',
      preferredMonth: '2026-11',
      source: 'facebook',
      consentConfirmed: true,
    })
    expect(pastMonth.success).toBe(false)
  })

  it('builds a PII-free manual creation activity note including source label', () => {
    const note = buildManualRegistrationActivityNote({
      sourceLabel: MANUAL_REGISTRATION_SOURCE_LABELS.zalo,
      type: 'class',
      courseTitle: 'Khóa Flycam Cơ Bản',
      className: 'Flycam · K05',
    })

    expect(note).toContain('Nhân viên tạo phiếu thủ công (nguồn: Zalo)')
    expect(note).toContain('Khóa Flycam Cơ Bản')
    expect(note).toContain('Flycam · K05')
  })
})
