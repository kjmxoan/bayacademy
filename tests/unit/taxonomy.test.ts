import { describe, expect, it } from 'vitest'

import {
  detectParentCycle,
  formatTermInUseError,
  getTermWithDescendantIds,
  getTermWithDescendantIdsBySlug,
  TAXONOMY_ERROR_CODES,
  type TaxonomyTermNode,
  validateTermAssignment,
} from '@/domain/taxonomy'

const SAMPLE_TREE: TaxonomyTermNode[] = [
  { id: 1, vocabularyId: 10, slug: 'chung-chi-uav', parentId: null, visible: true, order: 1 },
  { id: 2, vocabularyId: 10, slug: 'hang-a', parentId: 1, visible: true, order: 1 },
  { id: 3, vocabularyId: 10, slug: 'hang-b', parentId: 1, visible: true, order: 2 },
  { id: 4, vocabularyId: 10, slug: 'hang-b-nang-cao', parentId: 3, visible: true, order: 1 },
  { id: 5, vocabularyId: 10, slug: 'hang-an', parentId: 1, visible: false, order: 3 },
  { id: 6, vocabularyId: 10, slug: 'con-cua-hang-an', parentId: 5, visible: true, order: 1 },
  { id: 7, vocabularyId: 10, slug: 'fpv', parentId: null, visible: true, order: 2 },
]

describe('E2-01 — Taxonomy pure domain tree & validation', () => {
  it('returns root term plus all nested descendant IDs ordered deterministically', () => {
    expect(getTermWithDescendantIds(SAMPLE_TREE, 1)).toEqual([1, 2, 3, 4, 5, 6])
    expect(getTermWithDescendantIds(SAMPLE_TREE, 3)).toEqual([3, 4])
    expect(getTermWithDescendantIds(SAMPLE_TREE, 7)).toEqual([7])
    expect(getTermWithDescendantIds(SAMPLE_TREE, 999)).toEqual([])
  })

  it('filters out hidden subtrees when onlyVisible is true', () => {
    expect(getTermWithDescendantIds(SAMPLE_TREE, 1, { onlyVisible: true })).toEqual([1, 2, 3, 4])
    expect(getTermWithDescendantIds(SAMPLE_TREE, 5, { onlyVisible: true })).toEqual([])
  })

  it('resolves term and descendants by vocabularyId + slug', () => {
    expect(getTermWithDescendantIdsBySlug(SAMPLE_TREE, 10, 'chung-chi-uav')).toEqual([
      1, 2, 3, 4, 5, 6,
    ])
    expect(
      getTermWithDescendantIdsBySlug(SAMPLE_TREE, 10, 'chung-chi-uav', { onlyVisible: true }),
    ).toEqual([1, 2, 3, 4])
    expect(getTermWithDescendantIdsBySlug(SAMPLE_TREE, 99, 'chung-chi-uav')).toEqual([])
  })

  it('terminates safely without infinite loop on corrupted cyclic input', () => {
    const cyclic: TaxonomyTermNode[] = [
      { id: 1, vocabularyId: 10, slug: 'a', parentId: 2, visible: true, order: 1 },
      { id: 2, vocabularyId: 10, slug: 'b', parentId: 1, visible: true, order: 2 },
    ]
    expect(getTermWithDescendantIds(cyclic, 1)).toEqual([1, 2])
  })

  it('detects self-parent and multi-level ancestor cycles', () => {
    const nodes = [
      { id: 1, parentId: null },
      { id: 2, parentId: 1 },
      { id: 3, parentId: 2 },
      { id: 4, parentId: null },
    ]

    expect(detectParentCycle({ termId: 1, proposedParentId: null, terms: nodes })).toBe(false)
    expect(detectParentCycle({ termId: 1, proposedParentId: 4, terms: nodes })).toBe(false)
    expect(detectParentCycle({ termId: 3, proposedParentId: 1, terms: nodes })).toBe(false)

    // Self-parent: 1 -> 1
    expect(detectParentCycle({ termId: 1, proposedParentId: 1, terms: nodes })).toBe(true)
    // 2-node cycle: 1 -> 2 (while 2 -> 1)
    expect(detectParentCycle({ termId: 1, proposedParentId: 2, terms: nodes })).toBe(true)
    // 3-node cycle: 1 -> 3 (while 3 -> 2 -> 1)
    expect(detectParentCycle({ termId: 1, proposedParentId: 3, terms: nodes })).toBe(true)
  })

  it('validates BR-TAX-01 multiple=false and appliesTo restrictions', () => {
    const singleVocab = {
      id: 1,
      name: 'Trình độ',
      key: 'trinh-do',
      multiple: false,
      appliesTo: ['courses'],
    }
    const multiVocab = {
      id: 2,
      name: 'Lĩnh vực',
      key: 'linh-vuc',
      multiple: true,
      appliesTo: ['courses', 'posts'],
    }

    // Valid: 1 single-vocab term + 2 multi-vocab terms on courses
    expect(
      validateTermAssignment({
        collectionSlug: 'courses',
        assignedTerms: [
          { id: 11, name: 'Cơ bản', vocabulary: singleVocab },
          { id: 21, name: 'FPV', vocabulary: multiVocab },
          { id: 22, name: 'Flycam', vocabulary: multiVocab },
        ],
      }),
    ).toEqual({ valid: true })

    // Invalid: 2 distinct terms from multiple=false vocabulary
    const singleViolation = validateTermAssignment({
      collectionSlug: 'courses',
      assignedTerms: [
        { id: 11, name: 'Cơ bản', vocabulary: singleVocab },
        { id: 12, name: 'Nâng cao', vocabulary: singleVocab },
      ],
    })
    expect(singleViolation.valid).toBe(false)
    if (!singleViolation.valid) {
      expect(singleViolation.code).toBe(TAXONOMY_ERROR_CODES.VOCABULARY_SINGLE_TERM_ONLY)
    }

    // Invalid: vocabulary appliesTo does not include 'projects'
    const appliesToViolation = validateTermAssignment({
      collectionSlug: 'projects',
      assignedTerms: [{ id: 21, name: 'FPV', vocabulary: multiVocab }],
    })
    expect(appliesToViolation.valid).toBe(false)
    if (!appliesToViolation.valid) {
      expect(appliesToViolation.code).toBe(TAXONOMY_ERROR_CODES.VOCABULARY_APPLIES_TO_MISMATCH)
    }
  })

  it('formats AC-TAX-03 term-in-use error message with usage count and hide suggestion', () => {
    const msg = formatTermInUseError({
      termName: 'FPV',
      totalUsageCount: 3,
      breakdown: { courses: 2, posts: 1 },
    })
    expect(msg).toContain(TAXONOMY_ERROR_CODES.TERM_IN_USE)
    expect(msg).toContain('3')
    expect(msg).toContain('FPV')
    expect(msg.toLowerCase()).toContain('ẩn')
  })
})
