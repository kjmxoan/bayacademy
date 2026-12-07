import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { parseVnDateTime } from '@/lib/time'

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

describe('E1-04 — posts, testimonials, services, and pages collections', () => {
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

  it('enforces posts permissions, drafts, permanent slug lock, UTC publishedAt, and SEO fallback', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const cover = await createMedia(payload, { alt: 'Ảnh bìa bài viết quy định bay UAV' })
    createdMediaIds.push(cover.id)

    const author = await payload.create({
      collection: 'people',
      data: { name: 'Nguyễn Đức Ánh', slug: '', kind: ['instructor'], _status: 'published' },
      overrideAccess: true,
    })

    // Editor creates draft post with Vietnamese auto-slug and SEO fallback
    const draftPost = await payload.create({
      collection: 'posts',
      draft: true,
      data: {
        title: 'Hướng dẫn xin giấy phép bay Flycam mới nhất 2027',
        slug: '',
        excerpt: 'Tổng hợp hồ sơ, thủ tục và lưu ý pháp lý khi bay UAV tại Việt Nam.',
        cover: cover.id,
        author: author.id,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftPost.slug).toBe('huong-dan-xin-giay-phep-bay-flycam-moi-nhat-2027')
    expect(draftPost._status).toBe('draft')
    expect(draftPost.slugLocked).toBe(false)
    expect(draftPost.meta?.title).toBe(
      'Hướng dẫn xin giấy phép bay Flycam mới nhất 2027 | BAY Academy',
    )
    expect(draftPost.meta?.description).toBe(
      'Tổng hợp hồ sơ, thủ tục và lưu ý pháp lý khi bay UAV tại Việt Nam.',
    )

    // Slug editable while draft
    const renamedDraft = await payload.update({
      collection: 'posts',
      id: draftPost.id,
      draft: true,
      data: { slug: 'huong-dan-giay-phep-bay-flycam' },
      user: editor,
      overrideAccess: false,
    })
    expect(renamedDraft.slug).toBe('huong-dan-giay-phep-bay-flycam')

    // Guest cannot see draft; consultant can read draft but cannot create/update/delete
    expect((await payload.find({ collection: 'posts', overrideAccess: false })).totalDocs).toBe(0)
    expect(
      (await payload.find({ collection: 'posts', user: consultant, overrideAccess: false }))
        .totalDocs,
    ).toBe(1)

    await expect(
      payload.create({
        collection: 'posts',
        data: { title: 'Blocked', slug: 'blocked', _status: 'published' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'posts',
        id: draftPost.id,
        data: { excerpt: 'Blocked' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Publish post -> auto fills UTC publishedAt and permanently locks slug
    const publishedPost = await payload.update({
      collection: 'posts',
      id: draftPost.id,
      data: { _status: 'published' },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedPost._status).toBe('published')
    expect(publishedPost.slugLocked).toBe(true)
    expect(publishedPost.publishedAt).toBeTruthy()
    expect(publishedPost.publishedAt).toMatch(/Z$/)

    // Guest now sees published post (without leaking slugLocked)
    const guestVisible = await payload.find({ collection: 'posts', overrideAccess: false })
    expect(guestVisible.totalDocs).toBe(1)
    expect(guestVisible.docs[0]?.slug).toBe('huong-dan-giay-phep-bay-flycam')
    expect(guestVisible.docs[0]?.slugLocked).toBeUndefined()

    // Bypass 1: publish -> save draft -> change slug -> blocked
    await payload.update({
      collection: 'posts',
      id: publishedPost.id,
      draft: true,
      data: { excerpt: 'Cập nhật nháp mới' },
      user: editor,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'posts',
        id: publishedPost.id,
        draft: true,
        data: { slug: 'post-bypass-draft' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Bypass 2: unpublish -> change slug -> blocked
    const unpublished = await payload.update({
      collection: 'posts',
      id: publishedPost.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    expect(unpublished.slugLocked).toBe(true)
    await expect(
      payload.update({
        collection: 'posts',
        id: publishedPost.id,
        data: { slug: 'post-bypass-unpublish' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Bypass 3: admin sends slugLocked=false -> ignored
    const spoofed = await payload.update({
      collection: 'posts',
      id: publishedPost.id,
      data: { slugLocked: false, _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    expect(spoofed.slugLocked).toBe(true)

    // Editor cannot delete published post, can delete a draft post, admin can delete published
    await expect(
      payload.delete({
        collection: 'posts',
        id: publishedPost.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const disposableDraft = await payload.create({
      collection: 'posts',
      draft: true,
      data: { title: 'Bài nháp xóa được', slug: '', _status: 'draft' },
      user: editor,
      overrideAccess: false,
    })
    expect(
      (
        await payload.delete({
          collection: 'posts',
          id: disposableDraft.id,
          user: editor,
          overrideAccess: false,
        })
      ).id,
    ).toBe(disposableDraft.id)

    expect(
      (
        await payload.delete({
          collection: 'posts',
          id: publishedPost.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(publishedPost.id)
  })

  it('enforces pages permissions, drafts, permanent slug lock, and SEO fallback/override', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const draftPage = await payload.create({
      collection: 'pages',
      draft: true,
      data: {
        title: 'Chính sách bảo mật dữ liệu',
        slug: '',
        summary: 'Cam kết bảo mật thông tin học viên tại BAY Academy.',
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(draftPage.slug).toBe('chinh-sach-bao-mat-du-lieu')
    expect(draftPage.slugLocked).toBe(false)
    expect(draftPage.meta?.title).toBe('Chính sách bảo mật dữ liệu | BAY Academy')
    expect(draftPage.meta?.description).toBe('Cam kết bảo mật thông tin học viên tại BAY Academy.')

    // Guest cannot read draft page; consultant can read but cannot mutate
    expect((await payload.find({ collection: 'pages', overrideAccess: false })).totalDocs).toBe(0)
    expect(
      (await payload.find({ collection: 'pages', user: consultant, overrideAccess: false }))
        .totalDocs,
    ).toBe(1)
    await expect(
      payload.update({
        collection: 'pages',
        id: draftPage.id,
        data: { summary: 'Blocked' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Publish with custom SEO override -> locks slug permanently
    const publishedPage = await payload.update({
      collection: 'pages',
      id: draftPage.id,
      data: {
        meta: {
          title: 'Chính sách bảo mật | BAY Academy',
          description: 'Mô tả SEO tùy chỉnh cho trang pháp lý.',
        },
        _status: 'published',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedPage._status).toBe('published')
    expect(publishedPage.slugLocked).toBe(true)
    expect(publishedPage.meta?.title).toBe('Chính sách bảo mật | BAY Academy')
    expect(publishedPage.meta?.description).toBe('Mô tả SEO tùy chỉnh cho trang pháp lý.')

    // Guest sees published page
    expect((await payload.find({ collection: 'pages', overrideAccess: false })).totalDocs).toBe(1)

    // Publish -> draft -> change slug blocked; unpublish -> change slug blocked; slugLocked=false ignored
    await payload.update({
      collection: 'pages',
      id: publishedPage.id,
      draft: true,
      data: { summary: 'Nháp cập nhật' },
      user: editor,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'pages',
        id: publishedPage.id,
        draft: true,
        data: { slug: 'page-bypass-draft' },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await payload.update({
      collection: 'pages',
      id: publishedPage.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    await expect(
      payload.update({
        collection: 'pages',
        id: publishedPage.id,
        data: { slug: 'page-bypass-unpublish', slugLocked: false },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Re-publish and verify delete permissions
    await payload.update({
      collection: 'pages',
      id: publishedPage.id,
      data: { _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    await expect(
      payload.delete({
        collection: 'pages',
        id: publishedPage.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    expect(
      (
        await payload.delete({
          collection: 'pages',
          id: publishedPage.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(publishedPage.id)
  })

  it('enforces services permissions, ctaType, slug lock, and SEO fallback', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const draftService = await payload.create({
      collection: 'services',
      draft: true,
      data: {
        title: 'Dịch vụ xin giấy phép bay UAV',
        slug: '',
        summary: 'Hỗ trợ trọn gói thủ tục cấp phép bay thương mại và sự kiện.',
        priceNote: 'Từ 3.500.000 ₫ / hồ sơ',
        ctaType: 'form',
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })
    expect(draftService.slug).toBe('dich-vu-xin-giay-phep-bay-uav')
    expect(draftService.ctaType).toBe('form')
    expect(draftService.meta?.title).toBe('Dịch vụ xin giấy phép bay UAV | BAY Academy')

    // Guest cannot see draft; consultant read-only
    expect((await payload.find({ collection: 'services', overrideAccess: false })).totalDocs).toBe(
      0,
    )
    expect(
      (await payload.find({ collection: 'services', user: consultant, overrideAccess: false }))
        .totalDocs,
    ).toBe(1)

    const publishedService = await payload.update({
      collection: 'services',
      id: draftService.id,
      data: { _status: 'published' },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedService.slugLocked).toBe(true)
    expect((await payload.find({ collection: 'services', overrideAccess: false })).totalDocs).toBe(
      1,
    )

    // Slug locked after publish
    await expect(
      payload.update({
        collection: 'services',
        id: publishedService.id,
        data: { slug: 'doi-slug-dich-vu' },
        user: admin,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Editor cannot delete published; admin can
    await expect(
      payload.delete({
        collection: 'services',
        id: publishedService.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
    expect(
      (
        await payload.delete({
          collection: 'services',
          id: publishedService.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(publishedService.id)
  })

  it('enforces testimonials relations (course/class/avatar with alt), rating/URL validation, and published-only visibility', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin' })
    const editor = await createUser(payload, { roles: ['editor'], name: 'Editor' })
    const consultant = await createUser(payload, { roles: ['consultant'], name: 'Consultant' })

    const avatar = await createMedia(payload, { alt: 'Ảnh đại diện học viên Lê Minh Quân' })
    const photo = await createMedia(payload, { alt: 'Ảnh học viên tốt nghiệp khóa FPV' })
    createdMediaIds.push(avatar.id, photo.id)

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Sân bay Hòa Lạc', slug: '', city: 'Hà Nội', active: true },
      overrideAccess: true,
    })
    const course = await payload.create({
      collection: 'courses',
      data: { title: 'FPV Cơ Bản', slug: '', acceptsWaitlist: true, _status: 'published' },
      overrideAccess: true,
    })
    const cls = await payload.create({
      collection: 'classes',
      data: {
        course: course.id,
        name: 'FPV K01',
        location: location.id,
        startDate: parseVnDateTime('2027-05-10').toISOString(),
        capacity: 10,
        priceVnd: 7500000,
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Reject invalid rating (0, 6, 4.5) and invalid videoUrl
    for (const badRating of [0, 6, 4.5]) {
      await expect(
        payload.create({
          collection: 'testimonials',
          data: {
            quote: 'Khóa học tuyệt vời!',
            authorName: 'Lê Minh Quân',
            rating: badRating,
            _status: 'published',
          },
          user: editor,
          overrideAccess: false,
        }),
      ).rejects.toThrow()
    }

    await expect(
      payload.create({
        collection: 'testimonials',
        data: {
          quote: 'Khóa học tuyệt vời!',
          authorName: 'Lê Minh Quân',
          videos: [
            {
              provider: 'youtube',
              url: 'javascript:alert(1)',
              title: 'Video không hợp lệ',
            },
          ],
          _status: 'published',
        },
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Create draft testimonial linked to course + class + avatar (with alt) + photo + videos[]
    const draftTestimonial = await payload.create({
      collection: 'testimonials',
      draft: true,
      data: {
        quote: 'Giảng viên hướng dẫn rất sát sao, học xong mình tự tin bay quay thương mại ngay.',
        authorName: 'Lê Minh Quân',
        avatar: avatar.id,
        course: course.id,
        class: cls.id,
        photo: photo.id,
        videos: [
          {
            provider: 'youtube',
            url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            title: 'Cảm nhận học viên Lê Minh Quân',
            poster: photo.id,
          },
        ],
        rating: 5,
        _status: 'draft',
      },
      user: editor,
      overrideAccess: false,
    })

    expect(draftTestimonial._status).toBe('draft')
    expect(draftTestimonial.rating).toBe(5)
    expect(draftTestimonial.videos?.[0]?.videoId).toBe('dQw4w9WgXcQ')

    // Guest CANNOT see draft testimonial; consultant CAN read, CANNOT create/update/delete
    expect(
      (await payload.find({ collection: 'testimonials', overrideAccess: false })).totalDocs,
    ).toBe(0)
    expect(
      (
        await payload.find({
          collection: 'testimonials',
          user: consultant,
          overrideAccess: false,
        })
      ).totalDocs,
    ).toBe(1)

    await expect(
      payload.create({
        collection: 'testimonials',
        data: { quote: 'Blocked', authorName: 'Blocked', _status: 'published' },
        user: consultant,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Publish testimonial -> guest now sees it with populated avatar alt
    const publishedTestimonial = await payload.update({
      collection: 'testimonials',
      id: draftTestimonial.id,
      data: { _status: 'published' },
      user: editor,
      overrideAccess: false,
    })
    expect(publishedTestimonial._status).toBe('published')

    const guestResult = await payload.find({
      collection: 'testimonials',
      depth: 1,
      overrideAccess: false,
    })
    expect(guestResult.totalDocs).toBe(1)
    const guestItem = guestResult.docs[0]
    expect(
      typeof guestItem?.avatar === 'object' && guestItem.avatar !== null
        ? guestItem.avatar.alt
        : undefined,
    ).toBe('Ảnh đại diện học viên Lê Minh Quân')

    // Editor cannot delete published; admin can
    await expect(
      payload.delete({
        collection: 'testimonials',
        id: publishedTestimonial.id,
        user: editor,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    expect(
      (
        await payload.delete({
          collection: 'testimonials',
          id: publishedTestimonial.id,
          user: admin,
          overrideAccess: false,
        })
      ).id,
    ).toBe(publishedTestimonial.id)
  })
})
