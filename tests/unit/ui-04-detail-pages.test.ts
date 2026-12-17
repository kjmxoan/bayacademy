import { describe, expect, it } from 'vitest'

import { resolveLegacyContentRedirectTarget } from '@/lib/content-redirect'
import { extractCourseCertificateInfo, extractCurriculumModules } from '@/lib/course-detail-helpers'
import { buildSitemapEntries } from '@/lib/sitemap'
import {
  mapRelatedStoryToListingCard,
  mapStudentStoryDetailProps,
} from '@/lib/student-stories-props'

function makeLexical(children: Array<Record<string, unknown>>) {
  return { root: { type: 'root', children } }
}

function makeHeading(tag: 'h2' | 'h3', text: string) {
  return { type: 'heading', tag, children: [{ type: 'text', text }] }
}

function makeParagraph(text: string) {
  return { type: 'paragraph', children: [{ type: 'text', text }] }
}

describe('UI-04 — Detail pages helpers, curriculum parser, certificate resolver, /content redirect & student stories', () => {
  describe('extractCurriculumModules', () => {
    it('splits heading-based Lexical curriculum into collapsible modules', () => {
      const content = makeLexical([
        makeHeading('h2', 'Buổi 1: Pháp lý & an toàn bay'),
        makeParagraph('Nắm vững quy định vùng cấm bay và thủ tục xin phép.'),
        makeHeading('h2', 'Buổi 2: Thực hành điều khiển sân bay'),
        makeParagraph('Bay cơ bản, cất hạ cánh an toàn và xử lý sự cố.'),
      ])

      const modules = extractCurriculumModules(content)
      expect(modules).toHaveLength(2)
      expect(modules[0]?.title).toBe('Buổi 1: Pháp lý & an toàn bay')
      expect(modules[1]?.title).toBe('Buổi 2: Thực hành điều khiển sân bay')
    })

    it('splits multi-paragraph curriculum and wraps single-paragraph curriculum cleanly', () => {
      const multi = makeLexical([
        makeParagraph('Buổi 1: Lý thuyết cơ bản và kiểm tra thiết bị.'),
        makeParagraph('Buổi 2: Thực hành bay vòng số 8 tại sân bay.'),
      ])
      const multiModules = extractCurriculumModules(multi)
      expect(multiModules).toHaveLength(2)
      expect(multiModules[0]?.title).toContain('Buổi 1')
      expect(multiModules[1]?.title).toContain('Buổi 2')

      const single = makeLexical([makeParagraph('Buổi 1 lý thuyết, Buổi 2 sân bay thực hành.')])
      const singleModules = extractCurriculumModules(single)
      expect(singleModules).toHaveLength(1)
      expect(singleModules[0]?.title).toBe('Chi tiết nội dung chương trình')

      expect(extractCurriculumModules(null)).toEqual([])
      expect(extractCurriculumModules(makeLexical([]))).toEqual([])
    })
  })

  describe('extractCourseCertificateInfo', () => {
    it('extracts certificate info dynamically from CMS certificate terms and returns null when absent', () => {
      const withCert = extractCourseCertificateInfo({
        terms: [
          {
            id: 1,
            name: 'Hạng A',
            slug: 'hang-a',
            description: 'Chứng chỉ điều khiển UAV hạng A chuẩn an toàn.',
            visible: true,
          },
        ],
      })
      expect(withCert).toEqual({
        title: 'Hạng A',
        description: 'Chứng chỉ điều khiển UAV hạng A chuẩn an toàn.',
      })

      // Hidden term or non-certificate term without certificate info -> null (never hard-coded!)
      expect(
        extractCourseCertificateInfo({
          terms: [
            {
              id: 2,
              name: 'Flycam Cinematic',
              slug: 'flycam-cinematic',
              description: 'Quay dựng video thương mại bằng Flycam.',
              visible: true,
            },
          ],
        }),
      ).toBeNull()

      expect(
        extractCourseCertificateInfo({
          terms: [
            {
              id: 3,
              name: 'Chứng chỉ ẩn',
              slug: 'chung-chi-an',
              description: 'Chứng chỉ bị ẩn.',
              visible: false,
            },
          ],
        }),
      ).toBeNull()

      expect(extractCourseCertificateInfo({})).toBeNull()
    })
  })

  describe('resolveLegacyContentRedirectTarget (/content/[slug])', () => {
    it('resolves posts > projects > student-stories in order and rejects invalid/missing slugs', () => {
      expect(
        resolveLegacyContentRedirectTarget({
          slug: 'luat-bay-uav',
          matchedCollection: 'posts',
        }),
      ).toBe('/blog/luat-bay-uav/')

      expect(
        resolveLegacyContentRedirectTarget({
          slug: 'quay-fpv-le-hoi',
          matchedCollection: 'projects',
        }),
      ).toBe('/projects/quay-fpv-le-hoi/')

      expect(
        resolveLegacyContentRedirectTarget({
          slug: 'anh-minh-fpv',
          matchedCollection: 'student-stories',
        }),
      ).toBe('/student-stories/anh-minh-fpv/')

      expect(
        resolveLegacyContentRedirectTarget({
          slug: 'khong-ton-tai',
          matchedCollection: null,
        }),
      ).toBeNull()

      expect(
        resolveLegacyContentRedirectTarget({
          slug: '../etc/passwd',
          matchedCollection: 'posts',
        }),
      ).toBeNull()
    })

    it('never emits /content routes in sitemap.xml', () => {
      const entries = buildSitemapEntries({
        siteUrl: 'https://bayacademy.com.vn',
        courses: [],
        classes: [],
        projects: [
          { slug: 'du-an-a', _status: 'published', updatedAt: '2026-12-10T00:00:00.000Z' },
        ],
        posts: [
          { slug: 'bai-viet-a', _status: 'published', updatedAt: '2026-12-10T00:00:00.000Z' },
        ],
        services: [],
        pages: [],
      })
      expect(entries.some((entry) => entry.url.includes('/content/'))).toBe(false)
    })
  })

  describe('Student story detail & related cards mapper (privacy & published-only)', () => {
    it('maps published consent-confirmed story without leaking phone PII and excludes drafts/unconsented', () => {
      const publishedStory = {
        id: 10,
        _status: 'published',
        consentConfirmed: true,
        consentNote: 'Ghi chú nội bộ không công khai',
        title: 'Anh Minh làm chủ FPV sự kiện',
        slug: 'anh-minh-fpv',
        studentName: 'Nguyễn Minh',
        studentPhone: '0912345678',
        outcomeHeadline: 'Nhận dự án quay sự kiện sau 6 tuần',
        summary: 'Hành trình từ người mới đến phi công FPV chuyên nghiệp.',
        body: makeLexical([makeParagraph('Chi tiết quá trình luyện tập tại BAY Academy.')]),
        course: { id: 1, title: 'FPV Cinematic', slug: 'fpv-cinematic', _status: 'published' },
        publishedAt: '2026-12-10T08:00:00.000Z',
      }

      const detail = mapStudentStoryDetailProps(publishedStory)
      expect(detail).not.toBeNull()
      expect(detail?.slug).toBe('anh-minh-fpv')
      expect(detail?.studentName).toBe('Nguyễn Minh')
      expect(detail?.course?.href).toBe('/courses/fpv-cinematic/')
      expect(JSON.stringify(detail)).not.toContain('0912345678')
      expect(JSON.stringify(detail)).not.toContain('Ghi chú nội bộ')

      const relatedCard = mapRelatedStoryToListingCard(publishedStory)
      expect(relatedCard?.href).toBe('/student-stories/anh-minh-fpv/')
      expect(relatedCard?.categoryLabel).toBe('Câu chuyện')
      expect(JSON.stringify(relatedCard)).not.toContain('0912345678')

      // Draft & unconsented must return null
      expect(mapStudentStoryDetailProps({ ...publishedStory, _status: 'draft' })).toBeNull()
      expect(mapStudentStoryDetailProps({ ...publishedStory, consentConfirmed: false })).toBeNull()
      expect(mapRelatedStoryToListingCard({ ...publishedStory, _status: 'draft' })).toBeNull()
    })
  })
})
