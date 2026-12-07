/**
 * BR-STY-01: Pure consent validation for publishing student stories.
 */

export const STORY_ERROR_CODES = {
  CONSENT_REQUIRED: 'CONSENT_REQUIRED',
} as const

export type StoryErrorCode = (typeof STORY_ERROR_CODES)[keyof typeof STORY_ERROR_CODES]

export type StoryConsentCheck =
  | { valid: true }
  | {
      valid: false
      code: StoryErrorCode
      field: 'consentConfirmed' | 'consentNote'
      message: string
    }

export function validateStudentStoryPublishConsent(params: {
  status: string | null | undefined
  consentConfirmed: unknown
  consentNote: unknown
}): StoryConsentCheck {
  if (params.status !== 'published') {
    return { valid: true }
  }

  if (params.consentConfirmed !== true) {
    return {
      valid: false,
      code: STORY_ERROR_CODES.CONSENT_REQUIRED,
      field: 'consentConfirmed',
      message:
        'CONSENT_REQUIRED: Chỉ được xuất bản câu chuyện học viên khi đã xác nhận có sự đồng ý của học viên.',
    }
  }

  if (typeof params.consentNote !== 'string' || params.consentNote.trim().length === 0) {
    return {
      valid: false,
      code: STORY_ERROR_CODES.CONSENT_REQUIRED,
      field: 'consentNote',
      message:
        'CONSENT_REQUIRED: Vui lòng ghi rõ nguồn xác nhận đồng ý của học viên (Zalo, email hoặc văn bản) trước khi xuất bản.',
    }
  }

  return { valid: true }
}
