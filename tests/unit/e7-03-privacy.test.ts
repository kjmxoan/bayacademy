import { describe, expect, it } from 'vitest'

import {
  ANONYMIZED_FULL_NAME,
  buildPrivacyExportCsv,
  buildPrivacyExportJson,
  containsActivityPii,
  evaluatePrivacyActionEligibility,
  formatMaskedPhoneForAudit,
  hashPhoneWithSalt,
  isAnonymizedPhoneHash,
  isMaskedAuditPhone,
  type PrivacyExportBundle,
  REDACTED_ACTIVITY_NOTE,
  redactPhonesInText,
  validateConfirmationInput,
} from '@/domain/privacy'
import { tryNormalizePhone } from '@/lib/phone'

describe('E7-03 — Pure privacy domain (BR-PRV-02)', () => {
  describe('phone normalization, audit masking & redaction', () => {
    it('normalizes VN phone formats and masks as "09xx xxx 123" without exposing middle digits', () => {
      expect(tryNormalizePhone('+84 912 345 123')).toBe('0912345123')
      expect(formatMaskedPhoneForAudit('0912345123')).toBe('09xx xxx 123')
      expect(formatMaskedPhoneForAudit('+84 912-345-123')).toBe('09xx xxx 123')
      expect(formatMaskedPhoneForAudit('84987654321')).toBe('09xx xxx 321')
      expect(formatMaskedPhoneForAudit('invalid')).toBe('***')

      expect(isMaskedAuditPhone('09xx xxx 123')).toBe(true)
      expect(isMaskedAuditPhone('03xx xxx 999')).toBe(true)
      expect(isMaskedAuditPhone('0912345123')).toBe(false)
      expect(isMaskedAuditPhone('09xxxxx123')).toBe(false)
    })

    it('redacts any raw VN mobile phone numbers accidentally pasted in text', () => {
      const cleaned = redactPhonesInText(
        'Khách gọi từ +84 912 345 678 và nhắn Zalo 0987-654-321 yêu cầu xóa.',
      )
      expect(cleaned).not.toContain('0912345678')
      expect(cleaned).not.toContain('912 345 678')
      expect(cleaned).not.toContain('0987-654-321')
      expect(cleaned).toContain('09xx xxx 678')
      expect(cleaned).toContain('09xx xxx 321')
    })
  })

  describe('salted irreversible phone hash', () => {
    it('produces deterministic irreversible anon_<32hex> hash per salt and differs across salts', () => {
      const hashA1 = hashPhoneWithSalt('0912345678', 'test-salt-alpha-123456')
      const hashA2 = hashPhoneWithSalt('0912345678', 'test-salt-alpha-123456')
      const hashB = hashPhoneWithSalt('0912345678', 'test-salt-beta-987654')
      const hashOtherPhone = hashPhoneWithSalt('0987654321', 'test-salt-alpha-123456')

      expect(hashA1).toBe(hashA2)
      expect(hashA1).not.toBe(hashB)
      expect(hashA1).not.toBe(hashOtherPhone)
      expect(hashA1).not.toContain('0912345678')
      expect(hashA1).not.toContain('5678')
      expect(isAnonymizedPhoneHash(hashA1)).toBe(true)
      expect(isAnonymizedPhoneHash('0912345678')).toBe(false)
      expect(isAnonymizedPhoneHash('anon_short')).toBe(false)
    })

    it('throws when salt is missing or shorter than 8 characters', () => {
      expect(() => hashPhoneWithSalt('0912345678', '')).toThrow()
      expect(() => hashPhoneWithSalt('0912345678', 'short')).toThrow()
    })
  })

  describe('deletion vs mandatory anonymization eligibility', () => {
    it('defaults to anonymize and allows hard delete ONLY when paymentCount === 0', () => {
      const noPayments = evaluatePrivacyActionEligibility({
        registrationCount: 2,
        paymentCount: 0,
        studentStoryCount: 1,
      })
      expect(noPayments.hasData).toBe(true)
      expect(noPayments.defaultMode).toBe('anonymize')
      expect(noPayments.canHardDelete).toBe(true)
      expect(noPayments.deleteBlockReason).toBeNull()

      const withPayments = evaluatePrivacyActionEligibility({
        registrationCount: 1,
        paymentCount: 1,
        studentStoryCount: 0,
      })
      expect(withPayments.hasData).toBe(true)
      expect(withPayments.defaultMode).toBe('anonymize')
      expect(withPayments.canHardDelete).toBe(false)
      expect(withPayments.deleteBlockReason).toContain('kế toán')

      const empty = evaluatePrivacyActionEligibility({
        registrationCount: 0,
        paymentCount: 0,
        studentStoryCount: 0,
      })
      expect(empty.hasData).toBe(false)
      expect(empty.canHardDelete).toBe(false)
    })

    it('allows story-only unpublish/cleanup when registrationCount === 0 and studentStoryCount > 0', () => {
      const storyOnly = evaluatePrivacyActionEligibility({
        registrationCount: 0,
        paymentCount: 0,
        studentStoryCount: 1,
      })
      expect(storyOnly.hasData).toBe(true)
      expect(storyOnly.canHardDelete).toBe(true)
    })
  })

  describe('2-step confirmation validation', () => {
    it('requires exact last 4 digits and a mandatory non-empty reason (>= 5 chars)', () => {
      expect(
        validateConfirmationInput({
          normalizedPhone: '0912345678',
          confirmLast4: '5678',
          reason: 'Khách yêu cầu xóa dữ liệu qua email ngày 10/12/2026',
        }),
      ).toEqual({
        valid: true,
        reason: 'Khách yêu cầu xóa dữ liệu qua email ngày 10/12/2026',
      })

      expect(
        validateConfirmationInput({
          normalizedPhone: '0912345678',
          confirmLast4: '1234',
          reason: 'Khách yêu cầu xóa dữ liệu',
        }).valid,
      ).toBe(false)

      expect(
        validateConfirmationInput({
          normalizedPhone: '0912345678',
          confirmLast4: '5678',
          reason: '   ',
        }).valid,
      ).toBe(false)

      expect(
        validateConfirmationInput({
          normalizedPhone: '0912345678',
          confirmLast4: '5678',
          reason: 'abc',
        }).valid,
      ).toBe(false)
    })
  })

  describe('activity PII detection for anonymization', () => {
    const subjectPii = {
      normalizedPhone: '0912345678',
      fullNames: ['Nguyễn Văn An'],
      emails: ['an.nguyen@example.com'],
      zalos: ['zalo_an_fpv'],
    }

    it('detects resubmit activities and notes mentioning phone, email, zalo, or full name', () => {
      expect(
        containsActivityPii({ kind: 'resubmit', note: 'Khách gửi lại biểu mẫu.' }, subjectPii),
      ).toBe(true)
      expect(
        containsActivityPii(
          { kind: 'call', note: 'Đã gọi anh Nguyễn Văn An xác nhận lịch học.' },
          subjectPii,
        ),
      ).toBe(true)
      expect(
        containsActivityPii(
          { kind: 'note', note: 'Khách nhắn qua số 0912 345 678 hỏi lịch cuối tuần.' },
          subjectPii,
        ),
      ).toBe(true)
      expect(
        containsActivityPii(
          { kind: 'note', note: 'Gửi tài liệu tới an.nguyen@example.com' },
          subjectPii,
        ),
      ).toBe(true)
      expect(
        containsActivityPii({ kind: 'note', note: 'Đã kết bạn Zalo: zalo_an_fpv' }, subjectPii),
      ).toBe(true)
    })

    it('preserves clean non-PII system status transition notes', () => {
      expect(
        containsActivityPii(
          { kind: 'status_change', note: 'Chuyển trạng thái từ Đã liên hệ sang Đã giữ chỗ.' },
          subjectPii,
        ),
      ).toBe(false)
      expect(
        containsActivityPii(
          { kind: 'payment', note: 'Ghi nhận khoản thu học phí đợt 1.' },
          subjectPii,
        ),
      ).toBe(false)
    })
  })

  describe('JSON and UTF-8 BOM CSV export formatting', () => {
    const sampleBundle: PrivacyExportBundle = {
      exportedAtUtc: '2026-12-10T01:00:00.000Z',
      exportedAtVn: '08:00 10/12/2026',
      phone: '0912345678',
      maskedPhone: '09xx xxx 678',
      summary: {
        registrations: 1,
        activities: 1,
        payments: 1,
        studentStories: 1,
      },
      registrations: [
        {
          id: 10,
          code: 'BAY-2612-ABCD',
          type: 'class',
          status: 'PAID',
          fullName: '=HYPERLINK("bad")',
          phone: '0912345678',
          email: 'khach@example.com',
          zalo: '0912345678',
          courseTitle: 'FPV Cơ Bản',
          className: 'FPV-HN-01',
          preferredLocationName: 'Hà Nội',
          preferredMonth: null,
          preferredSlot: 'weekend',
          source: 'web',
          note: 'Muốn học cuối tuần, có "ghi chú"',
          consentConfirmed: true,
          consentAt: '2026-12-01T02:00:00.000Z',
          amountDueVnd: 7500000,
          heldAt: '2026-12-02T02:00:00.000Z',
          paidAt: '2026-12-03T02:00:00.000Z',
          createdAt: '2026-12-01T02:00:00.000Z',
        },
      ],
      activities: [
        {
          id: 20,
          registrationCode: 'BAY-2612-ABCD',
          kind: 'call',
          fromStatus: 'NEW',
          toStatus: 'CONTACTED',
          note: 'Đã tư vấn khóa học',
          at: '2026-12-01T03:00:00.000Z',
        },
      ],
      payments: [
        {
          id: 30,
          registrationCode: 'BAY-2612-ABCD',
          amountVnd: 7500000,
          method: 'bank_transfer',
          status: 'recorded',
          paidAt: '2026-12-03T02:00:00.000Z',
          bankRef: 'FT12345',
          note: 'Đóng đủ học phí',
        },
      ],
      studentStories: [
        {
          id: 40,
          title: 'Hành trình học FPV',
          slug: 'hanh-trinh-hoc-fpv',
          studentName: 'Anh An',
          status: 'published',
          consentConfirmed: true,
          consentNote: 'Zalo ngày 05/12/2026',
        },
      ],
    }

    it('produces valid formatted JSON and UTF-8 BOM CSV with formula-injection protection', () => {
      const json = buildPrivacyExportJson(sampleBundle)
      const parsed = JSON.parse(json) as PrivacyExportBundle
      expect(parsed.phone).toBe('0912345678')
      expect(parsed.registrations).toHaveLength(1)
      expect(parsed.payments[0]?.amountVnd).toBe(7500000)

      const csv = buildPrivacyExportCsv(sampleBundle)
      expect(csv.startsWith('\uFEFF')).toBe(true)
      expect(csv).toContain('BAY-2612-ABCD')
      expect(csv).toContain('FPV Cơ Bản')
      expect(csv).toContain('7500000')
      expect(csv).toContain('Hành trình học FPV')
      // Guard against Excel formula injection (`=` prefixed with `'`)
      expect(csv).toContain(`"'=HYPERLINK(""bad"")"`)
      expect(ANONYMIZED_FULL_NAME).toBe('Đã ẩn danh')
      expect(REDACTED_ACTIVITY_NOTE).toBe('[đã xóa]')
    })
  })
})
