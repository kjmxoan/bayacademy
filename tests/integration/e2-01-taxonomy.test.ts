import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getTermWithDescendantIdsBySlug, TAXONOMY_ERROR_CODES } from '@/domain/taxonomy'
import { seedSampleData } from '@/seed/seed'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds = new Set<number>()

async function cleanupCreatedMedia(): Promise<void> {
  for (const id of Array.from(createdMediaIds)) {
    await payload
      .delete({
        collection: 'media',
        id,
        overrideAccess: true,
      })
      .catch(() => {})
    createdMediaIds.delete(id)
  }
}

async function expectErrorContaining(promise: Promise<unknown>, expected: string): Promise<void> {
  let caught: unknown
  try {
    await promise
  } catch (error) {
    caught = error
  }
  expect(caught, `Expected rejection containing "${expected}"`).toBeDefined()
  const message = caught instanceof Error ? caught.message : ''
  const serialized = `${message} ${JSON.stringify(caught)}`
  expect(serialized).toContain(expected)
}

describe('E2-01 — Vocabularies & Terms integration tests', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await destroyTestPayload(payload)
  })

  it('enforces docs/05 permissions on vocabularies and terms (admin CRUD, editor CRU, consultant R, guest R visible only)', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    // Editor can create visible & hidden vocabularies
    const visibleVocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Lĩnh vực',
        key: 'linh-vuc',
        appliesTo: ['courses', 'posts'],
        hierarchical: true,
        multiple: true,
        visible: true,
      },
      user: editor,
      overrideAccess: false,
    })

    const hiddenVocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Nội bộ',
        key: 'noi-bo',
        appliesTo: ['courses'],
        hierarchical: false,
        multiple: true,
        visible: false,
      },
      user: editor,
      overrideAccess: false,
    })

    // Editor can create visible & hidden terms
    const visibleTerm = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: visibleVocab.id,
        name: 'Flycam',
        slug: '',
        order: 1,
        visible: true,
      },
      user: editor,
      overrideAccess: false,
    })
    expect(visibleTerm.slug).toBe('flycam')

    const hiddenTerm = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: visibleVocab.id,
        name: 'Nhóm ẩn',
        slug: '',
        order: 2,
        visible: false,
      },
      user: editor,
      overrideAccess: false,
    })

    // Guest sees ONLY visible vocabularies and visible terms
    expect(
      (await payload.find({ collection: 'vocabularies', overrideAccess: false })).totalDocs,
    ).toBe(1)
    expect((await payload.find({ collection: 'terms', overrideAccess: false })).totalDocs).toBe(1)

    // Consultant sees all (including hidden), cannot create/update/delete
    expect(
      (
        await payload.find({
          collection: 'vocabularies',
          user: consultant,
          overrideAccess: false,
        })
      ).totalDocs,
    ).toBe(2)
    expect(
      (await payload.find({ collection: 'terms', user: consultant, overrideAccess: false }))
        .totalDocs,
    ).toBe(2)

    await expect(
      payload.create({
        collection: 'terms',
        data: { vocabulary: visibleVocab.id, name: 'Blocked', slug: '', visible: true },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'terms',
        id: visibleTerm.id,
        data: { name: 'Blocked' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor can update, cannot delete
    const updatedByEditor = await payload.update({
      collection: 'terms',
      id: visibleTerm.id,
      data: { description: 'Cập nhật bởi biên tập viên' },
      user: editor,
      overrideAccess: false,
    })
    expect(updatedByEditor.description).toBe('Cập nhật bởi biên tập viên')

    await expect(
      payload.delete({
        collection: 'terms',
        id: hiddenTerm.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'vocabularies',
        id: hiddenVocab.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin can delete unused terms and empty vocabularies
    await payload.delete({
      collection: 'terms',
      id: hiddenTerm.id,
      user: admin,
      overrideAccess: false,
    })
    await payload.delete({
      collection: 'vocabularies',
      id: hiddenVocab.id,
      user: admin,
      overrideAccess: false,
    })
  })

  it('enforces tree integrity (blocks self-parent, multi-hop cycles, cross-vocabulary parent, non-hierarchical parent, duplicate slug in same vocabulary)', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const treeVocab = await payload.create({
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

    const flatVocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Loại job',
        key: 'loai-job',
        appliesTo: ['projects'],
        hierarchical: false,
        multiple: true,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const root = await payload.create({
      collection: 'terms',
      data: { vocabulary: treeVocab.id, name: 'Chứng chỉ UAV', slug: 'uav', visible: true },
      user: admin,
      overrideAccess: false,
    })

    const child = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: treeVocab.id,
        name: 'Hạng B',
        slug: 'hang-b',
        parent: root.id,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const grandChild = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: treeVocab.id,
        name: 'Hạng B Nông nghiệp',
        slug: 'hang-b-nong-nghiep',
        parent: child.id,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    // Self-parent rejected
    await expectErrorContaining(
      payload.update({
        collection: 'terms',
        id: root.id,
        data: { parent: root.id },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_CYCLE_DETECTED,
    )

    // Multi-hop cycle rejected (root -> grandChild while grandChild -> child -> root)
    await expectErrorContaining(
      payload.update({
        collection: 'terms',
        id: root.id,
        data: { parent: grandChild.id },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_CYCLE_DETECTED,
    )

    // Non-hierarchical vocabulary rejects parent
    const flatA = await payload.create({
      collection: 'terms',
      data: { vocabulary: flatVocab.id, name: 'Cinematic', slug: 'uav', visible: true },
      user: admin,
      overrideAccess: false,
    })
    // Same slug 'uav' in DIFFERENT vocabulary is allowed!
    expect(flatA.slug).toBe('uav')

    await expectErrorContaining(
      payload.create({
        collection: 'terms',
        data: {
          vocabulary: flatVocab.id,
          name: 'Cinematic Con',
          slug: 'cinematic-con',
          parent: flatA.id,
          visible: true,
        },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_HIERARCHY_NOT_ALLOWED,
    )

    // Cross-vocabulary parent rejected
    await expectErrorContaining(
      payload.create({
        collection: 'terms',
        data: {
          vocabulary: treeVocab.id,
          name: 'Sai bộ',
          slug: 'sai-bo',
          parent: flatA.id,
          visible: true,
        },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_PARENT_VOCABULARY_MISMATCH,
    )

    // Duplicate slug in SAME vocabulary rejected
    await expect(
      payload.create({
        collection: 'terms',
        data: {
          vocabulary: treeVocab.id,
          name: 'Trùng slug',
          slug: 'hang-b',
          visible: true,
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('AC-TAX-03 & BR-TAX-01: locks term slug after use, enforces multiple=false, and blocks deleting term in use with usage count', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    const singleLevelVocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Trình độ',
        key: 'trinh-do',
        appliesTo: ['courses'],
        hierarchical: false,
        multiple: false,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const jobVocab = await payload.create({
      collection: 'vocabularies',
      data: {
        name: 'Loại job',
        key: 'loai-job',
        appliesTo: ['projects'],
        hierarchical: false,
        multiple: true,
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const beginnerTerm = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: singleLevelVocab.id,
        name: 'Người mới',
        slug: 'nguoi-moi-ban-dau',
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const proTerm = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: singleLevelVocab.id,
        name: 'Nâng cao',
        slug: 'nang-cao',
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    const jobTerm = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: jobVocab.id,
        name: 'Sự kiện',
        slug: 'su-kien',
        visible: true,
      },
      user: admin,
      overrideAccess: false,
    })

    // Unused term CAN change slug
    const renamedUnused = await payload.update({
      collection: 'terms',
      id: beginnerTerm.id,
      data: { slug: 'nguoi-moi' },
      user: admin,
      overrideAccess: false,
    })
    expect(renamedUnused.slug).toBe('nguoi-moi')

    // BR-TAX-01: assigning 2 terms from multiple=false vocabulary to a course is rejected
    await expectErrorContaining(
      payload.create({
        collection: 'courses',
        data: {
          title: 'Khóa học lỗi chọn 2 trình độ',
          slug: '',
          acceptsWaitlist: true,
          terms: [beginnerTerm.id, proTerm.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.VOCABULARY_SINGLE_TERM_ONLY,
    )

    // Assigning term from projects-only vocabulary to course is rejected
    await expectErrorContaining(
      payload.create({
        collection: 'courses',
        data: {
          title: 'Khóa học lỗi sai bộ phân loại',
          slug: '',
          acceptsWaitlist: true,
          terms: [jobTerm.id],
          _status: 'published',
        },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.VOCABULARY_APPLIES_TO_MISMATCH,
    )

    // Assigning 1 term from multiple=false succeeds on 2 courses
    const course1 = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Flycam Cơ Bản',
        slug: '',
        acceptsWaitlist: true,
        terms: [beginnerTerm.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    const course2 = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Cơ Bản',
        slug: '',
        acceptsWaitlist: true,
        terms: [beginnerTerm.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    // Once used by content, term slug is locked permanently
    await expectErrorContaining(
      payload.update({
        collection: 'terms',
        id: beginnerTerm.id,
        data: { slug: 'doi-slug-sau-khi-dung' },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_SLUG_LOCKED,
    )

    // AC-TAX-03: Deleting term in use by 2 courses is rejected with clear error + count (2) + hide hint
    await expectErrorContaining(
      payload.delete({
        collection: 'terms',
        id: beginnerTerm.id,
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_IN_USE,
    )
    await expectErrorContaining(
      payload.delete({
        collection: 'terms',
        id: beginnerTerm.id,
        user: admin,
        overrideAccess: false,
      }),
      '2',
    )

    // Hiding the term (visible: false) succeeds
    const hidden = await payload.update({
      collection: 'terms',
      id: beginnerTerm.id,
      data: { visible: false },
      user: admin,
      overrideAccess: false,
    })
    expect(hidden.visible).toBe(false)

    // Unlink both courses -> term slug STILL stays permanently locked, but delete now succeeds
    await payload.update({
      collection: 'courses',
      id: course1.id,
      data: { terms: [] },
      user: admin,
      overrideAccess: false,
    })
    await payload.update({
      collection: 'courses',
      id: course2.id,
      data: { terms: [] },
      user: admin,
      overrideAccess: false,
    })

    await expectErrorContaining(
      payload.update({
        collection: 'terms',
        id: beginnerTerm.id,
        data: { slug: 'van-bi-khoa' },
        user: admin,
        overrideAccess: false,
      }),
      TAXONOMY_ERROR_CODES.TERM_SLUG_LOCKED,
    )

    const deleted = await payload.delete({
      collection: 'terms',
      id: beginnerTerm.id,
      user: admin,
      overrideAccess: false,
    })
    expect(deleted.id).toBe(beginnerTerm.id)
  })

  it('seeds Lĩnh vực tree (Chứng chỉ UAV Hạng A/B, Flycam, FPV, Dù lượn) and Loại job idempotently', async () => {
    const first = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    for (const id of first.media.ids) {
      createdMediaIds.add(id)
    }

    const vocabs = await payload.find({
      collection: 'vocabularies',
      limit: 50,
      overrideAccess: true,
    })
    const vocabKeys = vocabs.docs.map((v) => v.key).sort()
    expect(vocabKeys).toEqual(['linh-vuc', 'loai-job'])

    const linhVuc = vocabs.docs.find((v) => v.key === 'linh-vuc')!
    const loaiJob = vocabs.docs.find((v) => v.key === 'loai-job')!
    expect(loaiJob.appliesTo).toContain('projects')

    const allTerms = await payload.find({
      collection: 'terms',
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
    const termNodes = allTerms.docs.map((t) => ({
      id: t.id,
      vocabularyId: typeof t.vocabulary === 'number' ? t.vocabulary : t.vocabulary.id,
      slug: t.slug,
      parentId:
        typeof t.parent === 'number'
          ? t.parent
          : t.parent && typeof t.parent === 'object'
            ? t.parent.id
            : null,
      visible: t.visible,
      order: t.order,
    }))

    // Chứng chỉ UAV includes itself + Hạng A + Hạng B
    const uavTreeIds = getTermWithDescendantIdsBySlug(termNodes, linhVuc.id, 'chung-chi-uav')
    expect(uavTreeIds).toHaveLength(3)

    // Flycam, FPV, Dù lượn all exist under Lĩnh vực
    expect(
      getTermWithDescendantIdsBySlug(termNodes, linhVuc.id, 'flycam').length,
    ).toBeGreaterThanOrEqual(1)
    expect(
      getTermWithDescendantIdsBySlug(termNodes, linhVuc.id, 'fpv').length,
    ).toBeGreaterThanOrEqual(1)
    expect(
      getTermWithDescendantIdsBySlug(termNodes, linhVuc.id, 'du-luon').length,
    ).toBeGreaterThanOrEqual(1)

    // Loại job terms exist
    const jobTerms = termNodes.filter((t) => t.vocabularyId === loaiJob.id)
    expect(jobTerms.length).toBeGreaterThanOrEqual(4)

    // Running seed a second time is strictly idempotent
    const second = await seedSampleData(payload, { now: new Date('2026-12-08T03:00:00.000Z') })
    for (const id of second.media.ids) {
      createdMediaIds.add(id)
    }
    expect(second.vocabularies.created).toBe(0)
    expect(second.terms.created).toBe(0)
    expect(second.vocabularies.reused).toBe(vocabs.totalDocs)
    expect(second.terms.reused).toBe(allTerms.totalDocs)
  })
})
