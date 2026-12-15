import type { Field, SanitizedConfig } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'

import { PUBLISHED_SLUG_WARNING_MESSAGE } from '@/fields/form-helpers'
import { resolveViewOnWebTarget } from '@/lib/preview'

const TARGET_COLLECTIONS = ['courses', 'classes', 'projects', 'posts', 'services', 'pages'] as const

const EXPECTED_TAB_LABELS = [
  'Thông tin chính',
  'Nội dung chi tiết',
  'Hiển thị & SEO',
  'Nâng cao',
] as const

/**
 * Exact data-affecting field paths recorded on `origin/main` BEFORE UX-07 tab refactoring.
 * Any named tab, renamed field, or missing field will immediately fail equality.
 */
const BASELINE_FIELD_PATHS: Record<(typeof TARGET_COLLECTIONS)[number], readonly string[]> = {
  courses: [
    'title',
    'slug',
    'slugLocked',
    'allowSlugChange',
    'summary',
    'heroImage',
    'intro',
    'outcomes',
    'prerequisites',
    'curriculum',
    'audienceNote',
    'learningMode',
    'level',
    'durationLabel',
    'instructors',
    'referencePriceVnd',
    'faq',
    'faq.question',
    'faq.answer',
    'acceptsWaitlist',
    'waitlistThreshold',
    'availableLocations',
    'terms',
    'videos',
    'videos.provider',
    'videos.url',
    'videos.videoId',
    'videos.title',
    'videos.poster',
    'videos.durationSec',
    'videos.caption',
    'videos.featured',
    'meta',
    'meta.title',
    'meta.description',
    'meta.image',
    'updatedAt',
    'createdAt',
  ],
  classes: [
    'course',
    'name',
    'location',
    'startDate',
    'endDate',
    'scheduleNote',
    'instructors',
    'capacity',
    'priceVnd',
    'registrationDeadline',
    'manuallyClosed',
    'postponed',
    'postponedNote',
    'publishStatus',
    'cancelledAt',
    'cancelReason',
    'waitlistOrigin',
    'waitlistOrigin.month',
    'waitlistOrigin.fromUnspecifiedLocation',
    'waitlistOrigin.createdFromGroupAt',
    'waitlistOriginToken',
    'updatedAt',
    'createdAt',
  ],
  projects: [
    'title',
    'slug',
    'slugLocked',
    'allowSlugChange',
    'summary',
    'clientName',
    'projectDate',
    'cover',
    'videos',
    'videos.provider',
    'videos.url',
    'videos.videoId',
    'videos.title',
    'videos.poster',
    'videos.durationSec',
    'videos.caption',
    'videos.featured',
    'gallery',
    'gallery.image',
    'gallery.caption',
    'body',
    'terms',
    'relatedCourses',
    'crew',
    'meta',
    'meta.title',
    'meta.description',
    'meta.image',
    'updatedAt',
    'createdAt',
  ],
  posts: [
    'title',
    'slug',
    'slugLocked',
    'allowSlugChange',
    'excerpt',
    'cover',
    'body',
    'videos',
    'videos.provider',
    'videos.url',
    'videos.videoId',
    'videos.title',
    'videos.poster',
    'videos.durationSec',
    'videos.caption',
    'videos.featured',
    'author',
    'terms',
    'publishedAt',
    'meta',
    'meta.title',
    'meta.description',
    'meta.image',
    'updatedAt',
    'createdAt',
  ],
  services: [
    'title',
    'slug',
    'slugLocked',
    'allowSlugChange',
    'summary',
    'body',
    'priceNote',
    'ctaType',
    'terms',
    'meta',
    'meta.title',
    'meta.description',
    'meta.image',
    'updatedAt',
    'createdAt',
  ],
  pages: [
    'title',
    'slug',
    'slugLocked',
    'allowSlugChange',
    'summary',
    'body',
    'meta',
    'meta.title',
    'meta.description',
    'meta.image',
    'updatedAt',
    'createdAt',
  ],
}

const PAYLOAD_AUTO_FIELDS = new Set(['id', '_status', 'deletedAt'])

function collectDataFieldPaths(fields: Field[], prefix = ''): string[] {
  const out: string[] = []
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        const nextPrefix =
          'name' in tab && typeof tab.name === 'string' && tab.name.length > 0
            ? prefix
              ? `${prefix}.${tab.name}`
              : tab.name
            : prefix
        out.push(...collectDataFieldPaths(tab.fields, nextPrefix))
      }
      continue
    }
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectDataFieldPaths(field.fields, prefix))
      continue
    }
    if (field.type === 'ui') {
      continue
    }
    if (!('name' in field) || !field.name || PAYLOAD_AUTO_FIELDS.has(field.name)) {
      continue
    }
    const path = prefix ? `${prefix}.${field.name}` : field.name
    out.push(path)
    if (field.type === 'group' || field.type === 'array') {
      out.push(...collectDataFieldPaths(field.fields, path))
    }
  }
  return out
}

function collectRequiredFieldDescriptions(
  fields: Field[],
  prefix = '',
): Array<{ path: string; description: string; wordCount: number }> {
  const out: Array<{ path: string; description: string; wordCount: number }> = []
  for (const field of fields) {
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        out.push(...collectRequiredFieldDescriptions(tab.fields, prefix))
      }
      continue
    }
    if (field.type === 'row' || field.type === 'collapsible') {
      out.push(...collectRequiredFieldDescriptions(field.fields, prefix))
      continue
    }
    if (field.type === 'ui' || !('name' in field) || !field.name) {
      continue
    }
    const path = prefix ? `${prefix}.${field.name}` : field.name
    if ('required' in field && field.required === true) {
      const desc =
        field.admin && 'description' in field.admin && typeof field.admin.description === 'string'
          ? field.admin.description.trim()
          : ''
      const words = desc ? desc.split(/\s+/).filter(Boolean) : []
      out.push({ path, description: desc, wordCount: words.length })
    }
    if (field.type === 'group' || field.type === 'array') {
      out.push(...collectRequiredFieldDescriptions(field.fields, path))
    }
  }
  return out
}

function hasRowWithFields(fields: Field[], pair: [string, string]): boolean {
  for (const field of fields) {
    if (field.type === 'row') {
      const rowNames = field.fields
        .map((f) => ('name' in f ? f.name : undefined))
        .filter((n): n is string => Boolean(n))
      if (rowNames.includes(pair[0]) && rowNames.includes(pair[1])) {
        return true
      }
    }
    if (field.type === 'tabs') {
      for (const tab of field.tabs) {
        if (hasRowWithFields(tab.fields, pair)) return true
      }
    }
    if (field.type === 'group' || field.type === 'collapsible' || field.type === 'array') {
      if (hasRowWithFields(field.fields, pair)) return true
    }
  }
  return false
}

describe('UX-07 — Admin tabbed forms preserve exact schema, field names, sidebar layout, rows, and concise required descriptions', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    const { default: configPromise } = await import('@/payload.config')
    config = await configPromise
  }, 20_000)

  it('preserves the EXACT set of data-affecting field paths for all 6 collections (zero schema change)', () => {
    for (const slug of TARGET_COLLECTIONS) {
      const collection = config.collections.find((c) => c.slug === slug)
      expect(collection, `Collection ${slug} must exist`).toBeDefined()

      const actualPaths = collectDataFieldPaths(collection!.fields).sort()
      const expectedPaths = [...BASELINE_FIELD_PATHS[slug]].sort()

      expect(actualPaths, `Field paths for "${slug}" changed — schema/migration risk!`).toEqual(
        expectedPaths,
      )
    }
  })

  it('organizes all 6 collections into exactly 4 unnamed tabs and merges SEO into "Hiển thị & SEO"', () => {
    for (const slug of TARGET_COLLECTIONS) {
      const collection = config.collections.find((c) => c.slug === slug)!
      const tabsField = collection.fields.find((f) => f.type === 'tabs')
      expect(tabsField, `${slug} must have a tabs field`).toBeDefined()

      if (tabsField?.type === 'tabs') {
        const labels = tabsField.tabs.map((t) => t.label)
        expect(labels, `${slug} must have exact 4 tabs`).toEqual([...EXPECTED_TAB_LABELS])

        // Strictly UNNAMED tabs so DB schema stays flat
        for (const tab of tabsField.tabs) {
          expect(
            'name' in tab ? tab.name : undefined,
            `${slug} tab "${String(tab.label)}" must be unnamed`,
          ).toBeUndefined()
        }

        // SEO-enabled collections must contain `meta` inside "Hiển thị & SEO"
        if (slug !== 'classes') {
          const displaySeoTab = tabsField.tabs.find((t) => t.label === 'Hiển thị & SEO')
          const hasMetaGroup = displaySeoTab?.fields.some(
            (f) => f.type === 'group' && 'name' in f && f.name === 'meta',
          )
          expect(hasMetaGroup, `${slug} must include SEO meta group in "Hiển thị & SEO"`).toBe(true)
        }
      }
    }
  })

  it('places publish status/timestamps card, slug (+ warning), and publishStatus in the right sidebar', () => {
    for (const slug of TARGET_COLLECTIONS) {
      const collection = config.collections.find((c) => c.slug === slug)!
      const sidebarNames = collection.fields
        .filter((f) => 'admin' in f && f.admin?.position === 'sidebar' && 'name' in f)
        .map((f) => ('name' in f ? f.name : ''))

      expect(sidebarNames, `${slug} sidebar must include documentMetaSidebar`).toContain(
        'documentMetaSidebar',
      )

      if (slug === 'classes') {
        expect(sidebarNames).toContain('publishStatus')
      } else {
        expect(sidebarNames, `${slug} sidebar must include slug`).toContain('slug')
        expect(sidebarNames, `${slug} sidebar must include publishedSlugWarning`).toContain(
          'publishedSlugWarning',
        )
        expect(collection.admin?.components?.edit?.PreviewButton).toContain('ViewOnWebButton')
      }
    }
  })

  it('pairs short related fields side-by-side using row layout', () => {
    const bySlug = (slug: string) => config.collections.find((c) => c.slug === slug)!

    expect(hasRowWithFields(bySlug('courses').fields, ['referencePriceVnd', 'durationLabel'])).toBe(
      true,
    )
    expect(hasRowWithFields(bySlug('courses').fields, ['learningMode', 'level'])).toBe(true)
    expect(hasRowWithFields(bySlug('classes').fields, ['course', 'location'])).toBe(true)
    expect(hasRowWithFields(bySlug('classes').fields, ['startDate', 'endDate'])).toBe(true)
    expect(hasRowWithFields(bySlug('classes').fields, ['priceVnd', 'capacity'])).toBe(true)
    expect(hasRowWithFields(bySlug('projects').fields, ['clientName', 'projectDate'])).toBe(true)
    expect(hasRowWithFields(bySlug('posts').fields, ['author', 'publishedAt'])).toBe(true)
    expect(hasRowWithFields(bySlug('services').fields, ['priceNote', 'ctaType'])).toBe(true)
    expect(hasRowWithFields(bySlug('locations').fields, ['name', 'city'])).toBe(true)
  })

  it('gives every required field in the 6 collections a concise Vietnamese description under 15 words', () => {
    const violations: string[] = []
    for (const slug of TARGET_COLLECTIONS) {
      const collection = config.collections.find((c) => c.slug === slug)!
      const requiredFields = collectRequiredFieldDescriptions(collection.fields, slug)
      expect(requiredFields.length).toBeGreaterThan(0)

      for (const item of requiredFields) {
        if (!item.description) {
          violations.push(`${item.path}: missing description`)
        } else if (item.wordCount >= 15) {
          violations.push(
            `${item.path}: description has ${item.wordCount} words (must be < 15): "${item.description}"`,
          )
        }
      }
    }

    expect(violations).toEqual([])
  })

  it('resolves "Xem trên web" URL accurately for published docs, drafts, and hides on unsaved docs', () => {
    // Unsaved -> hidden
    expect(
      resolveViewOnWebTarget({
        collection: 'courses',
        id: undefined,
        slug: 'fpv-cinematic',
        status: 'draft',
      }),
    ).toBeNull()
    expect(
      resolveViewOnWebTarget({
        collection: 'courses',
        id: 1,
        slug: '',
        status: 'published',
      }),
    ).toBeNull()
    // Collection without standalone public route -> hidden
    expect(
      resolveViewOnWebTarget({
        collection: 'classes',
        id: 10,
        slug: 'lop-1',
        status: 'published',
      }),
    ).toBeNull()

    // Published -> direct public canonical URL
    expect(
      resolveViewOnWebTarget({
        collection: 'courses',
        id: 1,
        slug: 'fpv-cinematic',
        status: 'published',
      }),
    ).toEqual({
      href: '/courses/fpv-cinematic/',
      mode: 'published',
      label: 'Xem trên web',
    })
    expect(
      resolveViewOnWebTarget({
        collection: 'projects',
        id: 2,
        slug: 'du-an-bay',
        status: 'published',
      }),
    ).toEqual({
      href: '/projects/du-an-bay/',
      mode: 'published',
      label: 'Xem trên web',
    })
    expect(
      resolveViewOnWebTarget({
        collection: 'posts',
        id: 3,
        slug: 'bai-viet-moi',
        status: 'published',
      }),
    ).toEqual({
      href: '/blog/bai-viet-moi/',
      mode: 'published',
      label: 'Xem trên web',
    })
    expect(
      resolveViewOnWebTarget({
        collection: 'services',
        id: 4,
        slug: 'xin-phep-bay',
        status: 'published',
      }),
    ).toEqual({
      href: '/service/xin-phep-bay/',
      mode: 'published',
      label: 'Xem trên web',
    })
    expect(
      resolveViewOnWebTarget({
        collection: 'pages',
        id: 5,
        slug: 'gioi-thieu',
        status: 'published',
      }),
    ).toEqual({
      href: '/p/gioi-thieu/',
      mode: 'published',
      label: 'Xem trên web',
    })

    // Draft -> authenticated /api/preview
    expect(
      resolveViewOnWebTarget({
        collection: 'courses',
        id: 1,
        slug: 'khoa-nhap',
        status: 'draft',
      }),
    ).toEqual({
      href: '/api/preview?collection=courses&slug=khoa-nhap',
      mode: 'draft',
      label: 'Xem trên web',
    })
    expect(
      resolveViewOnWebTarget({
        collection: 'projects',
        id: 2,
        slug: 'du-an-nhap',
        status: 'draft',
      }),
    ).toEqual({
      href: '/api/preview?collection=projects&slug=du-an-nhap',
      mode: 'draft',
      label: 'Xem trên web',
    })
  })

  it('uses the exact required Vietnamese warning message for published slug edits', () => {
    expect(PUBLISHED_SLUG_WARNING_MESSAGE).toBe(
      'Đổi đường dẫn sẽ làm link cũ hỏng nếu chưa tạo chuyển hướng',
    )
  })
})
