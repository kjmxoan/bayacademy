import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createMedia } from '../factories/media.factory'
import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload
const createdMediaIds: number[] = []

async function cleanupCreatedMedia(): Promise<void> {
  while (createdMediaIds.length > 0) {
    const id = createdMediaIds.pop()
    if (id !== undefined) {
      await payload
        .delete({
          collection: 'media',
          id,
          overrideAccess: true,
        })
        .catch(() => {})
    }
  }
}

describe('E1-02 — courses collection (permissions, drafts, slug lock, VND price, SEO fallback)', () => {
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

  it('enforces contentAccess permissions, draft visibility, and immutable slug after publish', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const hero = await createMedia(payload, { alt: 'Ảnh bìa khóa FPV Cinematic' })
    createdMediaIds.push(hero.id)

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Sân bay Hòa Lạc', slug: '', city: 'Hà Nội', active: true },
      overrideAccess: true,
    })

    const instructor = await payload.create({
      collection: 'people',
      data: {
        name: 'Nguyễn Đức Ánh',
        slug: '',
        kind: ['instructor'],
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Editor creates a draft course with Vietnamese auto-slug and relations
    const draftCourse = await payload.create({
      collection: 'courses',
      draft: true,
      data: {
        title: 'Đào tạo Bay FPV Cinematic Cơ Bản',
        slug: '',
        summary: 'Làm chủ kỹ thuật điều khiển FPV và quay phim điện ảnh từ con số 0.',
        heroImage: hero.id,
        learningMode: 'offline',
        instructors: [instructor.id],
        referencePriceVnd: 7500000,
        availableLocations: [location.id],
        faq: [
          {
            question: 'Người mới chưa từng bay có học được không?',
            answer: 'Có, chương trình bắt đầu từ mô phỏng đến bay thực tế.',
          },
        ],
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftCourse.slug).toBe('dao-tao-bay-fpv-cinematic-co-ban')
    expect(draftCourse._status).toBe('draft')
    expect(draftCourse.acceptsWaitlist).toBe(true)
    expect(draftCourse.referencePriceVnd).toBe(7500000)

    // Slug CAN be changed while draft
    const renamedDraft = await payload.update({
      collection: 'courses',
      id: draftCourse.id,
      draft: true,
      data: { slug: 'fpv-cinematic-co-ban' },
      user: editor,
      overrideAccess: false,
    })
    expect(renamedDraft.slug).toBe('fpv-cinematic-co-ban')

    // Anonymous guest CANNOT see draft courses
    const guestBeforePublish = await payload.find({
      collection: 'courses',
      overrideAccess: false,
    })
    expect(guestBeforePublish.totalDocs).toBe(0)

    // Consultant CAN read draft courses, CANNOT create/update/delete
    const consultantList = await payload.find({
      collection: 'courses',
      user: consultant,
      overrideAccess: false,
    })
    expect(consultantList.totalDocs).toBe(1)

    await expect(
      payload.create({
        collection: 'courses',
        data: {
          title: 'Blocked Consultant Course',
          slug: 'blocked',
          acceptsWaitlist: true,
          _status: 'published',
        },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'courses',
        id: draftCourse.id,
        data: { summary: 'Blocked update' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'courses',
        id: draftCourse.id,
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor publishes the course
    const publishedCourse = await payload.update({
      collection: 'courses',
      id: draftCourse.id,
      data: { _status: 'published' },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedCourse._status).toBe('published')

    // Anonymous guest now sees published course
    const guestAfterPublish = await payload.find({
      collection: 'courses',
      overrideAccess: false,
    })
    expect(guestAfterPublish.totalDocs).toBe(1)
    expect(guestAfterPublish.docs[0]?.slug).toBe('fpv-cinematic-co-ban')

    // Slug is LOCKED after publish (even for admin)
    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        data: { slug: 'fpv-cinematic-doi-slug' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Updating non-slug fields after publish still succeeds
    const updatedPublished = await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      data: { referencePriceVnd: 8000000 },
      user: editor,
      overrideAccess: false,
    })
    expect(updatedPublished.referencePriceVnd).toBe(8000000)
    expect(updatedPublished.slug).toBe('fpv-cinematic-co-ban')

    // Editor CANNOT delete published course
    await expect(
      payload.delete({
        collection: 'courses',
        id: publishedCourse.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor CAN delete a draft course
    const secondDraft = await payload.create({
      collection: 'courses',
      draft: true,
      data: { title: 'Khóa nháp xóa được', slug: '', _status: 'draft' },
      user: editor,
      overrideAccess: false,
    })
    const deletedDraft = await payload.delete({
      collection: 'courses',
      id: secondDraft.id,
      user: editor,
      overrideAccess: false,
    })
    expect(deletedDraft.id).toBe(secondDraft.id)

    // Anonymous CANNOT create/update/delete
    await expect(
      payload.create({
        collection: 'courses',
        data: {
          title: 'Guest Course',
          slug: 'guest-course',
          acceptsWaitlist: true,
          _status: 'published',
        },
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.delete({
        collection: 'courses',
        id: publishedCourse.id,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Admin CAN delete published course
    const deletedPublished = await payload.delete({
      collection: 'courses',
      id: publishedCourse.id,
      user: admin,
      overrideAccess: false,
    })
    expect(deletedPublished.id).toBe(publishedCourse.id)
  })

  it('rejects decimal or negative referencePriceVnd and invalid waitlistThreshold', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })

    for (const invalidPrice of [-1, -500000, 1500.5, 0.25]) {
      await expect(
        payload.create({
          collection: 'courses',
          data: {
            title: `Khóa giá lỗi ${String(invalidPrice)}`,
            slug: '',
            acceptsWaitlist: true,
            referencePriceVnd: invalidPrice,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    for (const invalidThreshold of [0, -2, 2.5]) {
      await expect(
        payload.create({
          collection: 'courses',
          data: {
            title: `Khóa ngưỡng lỗi ${String(invalidThreshold)}`,
            slug: '',
            acceptsWaitlist: true,
            waitlistThreshold: invalidThreshold,
            _status: 'published',
          },
          user: admin,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    // Valid integer 0 and optional undefined price both succeed
    const freeCourse = await payload.create({
      collection: 'courses',
      data: {
        title: 'Workshop Bay Thử Miễn Phí',
        slug: '',
        acceptsWaitlist: true,
        referencePriceVnd: 0,
        waitlistThreshold: 3,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    expect(freeCourse.referencePriceVnd).toBe(0)
    expect(freeCourse.waitlistThreshold).toBe(3)
  })

  it('derives default SEO meta title, description, and image from course fields when left blank, while keeping explicit overrides', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const hero = await createMedia(payload, { alt: 'Ảnh hero Flycam cơ bản' })
    const customOg = await createMedia(payload, { alt: 'Ảnh OG tùy chỉnh' })
    createdMediaIds.push(hero.id, customOg.id)

    // Blank meta -> derives from title, summary, heroImage
    const withFallback = await payload.create({
      collection: 'courses',
      data: {
        title: 'Flycam Ready to Fly',
        slug: '',
        summary: 'Khóa học điều khiển Flycam an toàn cho người mới bắt đầu.',
        heroImage: hero.id,
        acceptsWaitlist: true,
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    expect(withFallback.meta?.title).toBe('Flycam Ready to Fly | BAY Academy')
    expect(withFallback.meta?.description).toBe(
      'Khóa học điều khiển Flycam an toàn cho người mới bắt đầu.',
    )
    const fallbackImageId =
      typeof withFallback.meta?.image === 'object' && withFallback.meta?.image !== null
        ? withFallback.meta.image.id
        : withFallback.meta?.image
    expect(fallbackImageId).toBe(hero.id)

    // Explicit custom meta -> preserved untouched
    const withCustomMeta = await payload.create({
      collection: 'courses',
      data: {
        title: 'Chứng chỉ UAV Hạng A',
        slug: '',
        summary: 'Tóm tắt ngắn khóa học.',
        heroImage: hero.id,
        acceptsWaitlist: true,
        meta: {
          title: 'Học Chứng Chỉ Bay UAV Hạng A Chính Quy',
          description: 'Mô tả SEO tùy chỉnh cho Google.',
          image: customOg.id,
        },
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    expect(withCustomMeta.meta?.title).toBe('Học Chứng Chỉ Bay UAV Hạng A Chính Quy')
    expect(withCustomMeta.meta?.description).toBe('Mô tả SEO tùy chỉnh cho Google.')
    const customImageId =
      typeof withCustomMeta.meta?.image === 'object' && withCustomMeta.meta?.image !== null
        ? withCustomMeta.meta.image.id
        : withCustomMeta.meta?.image
    expect(customImageId).toBe(customOg.id)
  })

  it('permanently locks slug once published across draft edits, unpublish, and API slugLocked spoofing', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })

    // 1. Draft starts unlocked (even if caller attempts to spoof slugLocked=true on create)
    const draftCourse = await payload.create({
      collection: 'courses',
      draft: true,
      data: {
        title: 'Khóa Bay Flycam Chuyên Nghiệp',
        slug: '',
        acceptsWaitlist: true,
        slugLocked: true,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(draftCourse.slug).toBe('khoa-bay-flycam-chuyen-nghiep')
    expect(draftCourse.slugLocked).toBe(false)

    // Publish locks slug permanently (even if caller sends slugLocked=false)
    const publishedCourse = await payload.update({
      collection: 'courses',
      id: draftCourse.id,
      data: {
        _status: 'published',
        slugLocked: false,
      },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedCourse._status).toBe('published')
    expect(publishedCourse.slugLocked).toBe(true)

    // Public anonymous reads do not expose internal slugLocked field
    const guestDoc = await payload.findByID({
      collection: 'courses',
      id: publishedCourse.id,
      overrideAccess: false,
    })
    expect(guestDoc.slugLocked).toBeUndefined()

    // Bypass attempt 1: publish -> save draft -> change slug -> must be blocked
    const savedDraftAfterPublish = await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      draft: true,
      data: {
        title: 'Khóa Bay Flycam Chuyên Nghiệp (bản nháp mới)',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(savedDraftAfterPublish._status).toBe('draft')
    expect(savedDraftAfterPublish.slugLocked).toBe(true)

    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        draft: true,
        data: { slug: 'bypass-qua-ban-nhap' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        data: { slug: 'bypass-publish-lai', _status: 'published' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Bypass attempt 2: unpublish (_status='draft') -> change slug -> must be blocked
    const unpublishedCourse = await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    expect(unpublishedCourse._status).toBe('draft')
    expect(unpublishedCourse.slugLocked).toBe(true)

    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        data: { slug: 'bypass-sau-unpublish' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        draft: true,
        data: { slug: 'bypass-sau-unpublish-draft' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Bypass attempt 3: sending slugLocked=false via API (even as admin) is ignored
    const spoofAttempt = await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      data: {
        summary: 'Cập nhật hợp lệ nhưng cố mở khóa slug',
        slugLocked: false,
      },
      user: admin,
      overrideAccess: false,
    })
    expect(spoofAttempt.slugLocked).toBe(true)

    // Combined slugLocked=false + slug change in one request is also blocked
    await expect(
      payload.update({
        collection: 'courses',
        id: publishedCourse.id,
        data: {
          slug: 'bypass-qua-slug-locked-false',
          slugLocked: false,
        },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Even Local API overrideAccess=true cannot reset slugLocked to false
    const localOverrideAttempt = await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      data: {
        slugLocked: false,
      },
      overrideAccess: true,
    })
    expect(localOverrideAttempt.slugLocked).toBe(true)

    // Re-verifying persisted slug remained untouched throughout all bypass attempts
    const finalCourse = await payload.findByID({
      collection: 'courses',
      id: publishedCourse.id,
      draft: true,
      user: admin,
      overrideAccess: false,
    })
    expect(finalCourse.slug).toBe('khoa-bay-flycam-chuyen-nghiep')
    expect(finalCourse.slugLocked).toBe(true)
  })
})
