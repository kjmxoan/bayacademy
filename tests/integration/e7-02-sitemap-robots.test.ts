import type { Payload } from 'payload'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { closeRedirectsPool } from '@/lib/redirects-db'
import { getSitemapEntriesFromPayload } from '@/lib/sitemap'

import { createMedia } from '../factories/media.factory'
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

describe('E7-02 — Sitemap live CMS publishing, unpublishing, class updatedAt, redirects & feature flags (AC-SEO-02)', () => {
  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await cleanupCreatedMedia()
    await resetDatabase(payload)
  })

  afterAll(async () => {
    await cleanupCreatedMedia()
    await closeRedirectsPool()
    await destroyTestPayload(payload)
  })

  it('includes published content, excludes drafts, updates immediately on publish/unpublish, bumps course lastModified from published class, excludes old redirected slugs and disabled feature-flag pages', async () => {
    const admin = await createUser(payload, { roles: ['admin'], name: 'Admin SEO Sitemap' })

    const location = await payload.create({
      collection: 'locations',
      data: { name: 'Hà Nội SEO', slug: 'ha-noi-seo', city: 'Hà Nội', active: true },
      overrideAccess: true,
    })

    const publishedCourse = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa FPV Sitemap',
        slug: 'fpv-sitemap',
        summary: 'Khóa đã xuất bản cho kiểm thử sitemap',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })

    const draftCourse = await payload.create({
      collection: 'courses',
      data: {
        title: 'Khóa Nháp Sitemap',
        slug: 'nhap-sitemap',
        summary: 'Bản nháp không được vào sitemap',
        acceptsWaitlist: true,
        availableLocations: [location.id],
        _status: 'draft',
      },
      user: admin,
      overrideAccess: false,
    })

    await payload.create({
      collection: 'posts',
      data: {
        title: 'Bài viết đã xuất bản',
        slug: 'bai-viet-pub-sitemap',
        excerpt: 'Bài viết công khai',
        _status: 'published',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'posts',
      data: {
        title: 'Bài viết nháp',
        slug: 'bai-viet-draft-sitemap',
        excerpt: 'Bài viết nháp',
        _status: 'draft',
      },
      overrideAccess: true,
    })

    const coverMedia = await createMedia(payload, { alt: 'Ảnh bìa dự án SEO sitemap' })
    createdMediaIds.add(coverMedia.id)

    await payload.create({
      collection: 'projects',
      data: {
        title: 'Dự án đã xuất bản',
        slug: 'du-an-pub-sitemap',
        summary: 'Dự án công khai',
        cover: coverMedia.id,
        _status: 'published',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'services',
      data: {
        title: 'Dịch vụ giấy phép bay',
        slug: 'dich-vu-pub-sitemap',
        summary: 'Dịch vụ công khai',
        ctaType: 'contact',
        _status: 'published',
      },
      overrideAccess: true,
    })

    const storePage = await payload.create({
      collection: 'pages',
      data: {
        title: 'Thông tin BAY Store',
        slug: 'thong-tin-bay-store',
        summary: 'Trang phụ thuộc cờ store',
        _status: 'published',
      },
      overrideAccess: true,
    })

    const aboutPage = await payload.create({
      collection: 'pages',
      data: {
        title: 'Về BAY Academy',
        slug: 've-bay-academy',
        summary: 'Trang giới thiệu',
        _status: 'published',
      },
      overrideAccess: true,
    })

    // Bind `storePage` to featureFlag='store' in Navigation while `features.store = false`
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        features: { store: false, accounts: false, onlinePayment: false },
      },
      overrideAccess: true,
    })
    await payload.updateGlobal({
      slug: 'navigation',
      data: {
        header: [
          {
            label: 'BAY Store',
            linkType: 'page',
            pageTarget: storePage.id,
            visible: true,
            featureFlag: 'store',
          },
          {
            label: 'Về chúng tôi',
            linkType: 'page',
            pageTarget: aboutPage.id,
            visible: true,
          },
        ],
      },
      overrideAccess: true,
    })

    // 1. Initial sitemap check: published included, drafts & disabled-feature page excluded
    const initial = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    const initialUrls = initial.map((e) => e.url)
    expect(initialUrls).toContain('https://bayacademy.com.vn/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/courses/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/courses/fpv-sitemap/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/projects/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/projects/du-an-pub-sitemap/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/blog/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/blog/bai-viet-pub-sitemap/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/service/dich-vu-pub-sitemap/')
    expect(initialUrls).toContain('https://bayacademy.com.vn/p/ve-bay-academy/')

    expect(initialUrls).not.toContain('https://bayacademy.com.vn/courses/nhap-sitemap/')
    expect(initialUrls).not.toContain('https://bayacademy.com.vn/blog/bai-viet-draft-sitemap/')
    expect(initialUrls).not.toContain('https://bayacademy.com.vn/p/thong-tin-bay-store/')

    // 2. Publish a class for publishedCourse -> course lastModified updates to >= class updatedAt
    const pubClass = await payload.create({
      collection: 'classes',
      data: {
        name: 'Lớp FPV Sitemap 01',
        course: publishedCourse.id,
        location: location.id,
        startDate: '2027-05-01T01:00:00.000Z',
        capacity: 10,
        priceVnd: 6_500_000,
        publishStatus: 'published',
        _status: 'published',
      },
      overrideAccess: true,
    })

    const afterClass = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    const fpvEntry = afterClass.find(
      (e) => e.url === 'https://bayacademy.com.vn/courses/fpv-sitemap/',
    )
    expect(fpvEntry?.lastModified).toBeDefined()
    expect(new Date(fpvEntry!.lastModified as Date).getTime()).toBeGreaterThanOrEqual(
      new Date(pubClass.updatedAt).getTime(),
    )

    // 3. Publish draftCourse -> now appears in sitemap
    await payload.update({
      collection: 'courses',
      id: draftCourse.id,
      data: { _status: 'published' },
      user: admin,
      overrideAccess: false,
    })
    const afterPublish = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    expect(afterPublish.map((e) => e.url)).toContain(
      'https://bayacademy.com.vn/courses/nhap-sitemap/',
    )

    // 4. Unpublish (hide back to draft) draftCourse -> removed from sitemap
    await payload.update({
      collection: 'courses',
      id: draftCourse.id,
      data: { _status: 'draft' },
      user: admin,
      overrideAccess: false,
    })
    const afterUnpublish = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    expect(afterUnpublish.map((e) => e.url)).not.toContain(
      'https://bayacademy.com.vn/courses/nhap-sitemap/',
    )

    // 5. Rename publishedCourse slug (creates 301 redirect from /courses/fpv-sitemap/) -> old slug excluded, new slug present
    await payload.update({
      collection: 'courses',
      id: publishedCourse.id,
      data: {
        allowSlugChange: true,
        slug: 'fpv-sitemap-moi',
        _status: 'published',
      },
      user: admin,
      overrideAccess: false,
    })
    const afterRename = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    const afterRenameUrls = afterRename.map((e) => e.url)
    expect(afterRenameUrls).not.toContain('https://bayacademy.com.vn/courses/fpv-sitemap/')
    expect(afterRenameUrls).toContain('https://bayacademy.com.vn/courses/fpv-sitemap-moi/')

    // 6. Enabling `features.store = true` brings `storePage` into sitemap
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        features: { store: true, accounts: false, onlinePayment: false },
      },
      overrideAccess: true,
    })
    const afterStoreEnabled = await getSitemapEntriesFromPayload(payload, {
      siteUrl: 'https://bayacademy.com.vn',
    })
    expect(afterStoreEnabled.map((e) => e.url)).toContain(
      'https://bayacademy.com.vn/p/thong-tin-bay-store/',
    )
  })
})
