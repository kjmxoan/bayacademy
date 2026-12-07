import type { TaxonomyId } from './tree'

export const TAXONOMY_ERROR_CODES = {
  TERM_CYCLE_DETECTED: 'TERM_CYCLE_DETECTED',
  TERM_PARENT_VOCABULARY_MISMATCH: 'TERM_PARENT_VOCABULARY_MISMATCH',
  TERM_HIERARCHY_NOT_ALLOWED: 'TERM_HIERARCHY_NOT_ALLOWED',
  TERM_IN_USE: 'TERM_IN_USE',
  TERM_SLUG_LOCKED: 'TERM_SLUG_LOCKED',
  VOCABULARY_SINGLE_TERM_ONLY: 'VOCABULARY_SINGLE_TERM_ONLY',
  VOCABULARY_APPLIES_TO_MISMATCH: 'VOCABULARY_APPLIES_TO_MISMATCH',
} as const

export type TaxonomyErrorCode = (typeof TAXONOMY_ERROR_CODES)[keyof typeof TAXONOMY_ERROR_CODES]

export interface AssignedVocabularyInfo {
  id: TaxonomyId
  name: string
  key: string
  multiple: boolean
  appliesTo: readonly string[]
}

export interface AssignedTermInfo {
  id: TaxonomyId
  name?: string
  vocabulary: AssignedVocabularyInfo
}

export type TermAssignmentValidationResult =
  | { valid: true }
  | {
      valid: false
      code:
        | typeof TAXONOMY_ERROR_CODES.VOCABULARY_SINGLE_TERM_ONLY
        | typeof TAXONOMY_ERROR_CODES.VOCABULARY_APPLIES_TO_MISMATCH
      message: string
    }

/**
 * BR-TAX-01: Validates that every assigned term belongs to a vocabulary that applies
 * to `collectionSlug`, and that vocabularies with `multiple = false` have at most 1 term.
 */
export function validateTermAssignment(params: {
  collectionSlug: string
  assignedTerms: readonly AssignedTermInfo[]
}): TermAssignmentValidationResult {
  const { collectionSlug, assignedTerms } = params
  const termIdsByVocabKey = new Map<
    string,
    { vocabulary: AssignedVocabularyInfo; termIds: Set<string> }
  >()

  for (const term of assignedTerms) {
    const vocab = term.vocabulary
    if (!vocab.appliesTo.includes(collectionSlug)) {
      return {
        valid: false,
        code: TAXONOMY_ERROR_CODES.VOCABULARY_APPLIES_TO_MISMATCH,
        message: `${TAXONOMY_ERROR_CODES.VOCABULARY_APPLIES_TO_MISMATCH}: Bộ phân loại "${vocab.name}" không áp dụng cho loại nội dung "${collectionSlug}".`,
      }
    }

    const vocabKey = String(vocab.id)
    const entry = termIdsByVocabKey.get(vocabKey) ?? {
      vocabulary: vocab,
      termIds: new Set<string>(),
    }
    entry.termIds.add(String(term.id))
    termIdsByVocabKey.set(vocabKey, entry)
  }

  for (const { vocabulary, termIds } of termIdsByVocabKey.values()) {
    if (vocabulary.multiple === false && termIds.size > 1) {
      return {
        valid: false,
        code: TAXONOMY_ERROR_CODES.VOCABULARY_SINGLE_TERM_ONLY,
        message: `${TAXONOMY_ERROR_CODES.VOCABULARY_SINGLE_TERM_ONLY}: Bộ phân loại "${vocabulary.name}" chỉ cho phép chọn tối đa 1 mục (multiple = false).`,
      }
    }
  }

  return { valid: true }
}

const COLLECTION_LABEL_VI: Record<string, string> = {
  courses: 'khóa học',
  posts: 'bài viết',
  projects: 'dự án',
  services: 'dịch vụ',
  products: 'sản phẩm',
}

/**
 * AC-TAX-03 / BR-TAX-02: Formats a clear Vietnamese error message when refusing
 * to delete a term that is referenced by content, including exact count and hide suggestion.
 */
export function formatTermInUseError(params: {
  termName?: string
  totalUsageCount: number
  breakdown?: Record<string, number>
}): string {
  const label = params.termName ? `"${params.termName}"` : 'này'
  const detailParts = Object.entries(params.breakdown ?? {})
    .filter(([, count]) => count > 0)
    .map(([slug, count]) => `${count} ${COLLECTION_LABEL_VI[slug] ?? slug}`)

  const detailSuffix = detailParts.length > 0 ? ` (${detailParts.join(', ')})` : ''
  return `${TAXONOMY_ERROR_CODES.TERM_IN_USE}: Không thể xóa mục phân loại ${label} vì đang được ${params.totalUsageCount} nội dung sử dụng${detailSuffix}. Hãy tắt tùy chọn "Hiển thị" để ẩn thay vì xóa.`
}

export function formatTermHasChildrenError(params: {
  termName?: string
  childCount: number
}): string {
  const label = params.termName ? `"${params.termName}"` : 'này'
  return `${TAXONOMY_ERROR_CODES.TERM_IN_USE}: Không thể xóa mục phân loại ${label} vì còn ${params.childCount} mục con phụ thuộc. Hãy chuyển hoặc xóa mục con trước, hoặc tắt "Hiển thị" để ẩn.`
}
