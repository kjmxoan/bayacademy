import { postgresAdapter } from '@payloadcms/db-postgres'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vi } from '@payloadcms/translations/languages/vi'
import path from 'path'
import { buildConfig, type Field } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Classes } from './collections/Classes'
import { Courses } from './collections/Courses'
import { Locations } from './collections/Locations'
import { MAX_MEDIA_FILE_SIZE_BYTES, Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { People } from './collections/People'
import { Posts } from './collections/Posts'
import { Projects } from './collections/Projects'
import { Services } from './collections/Services'
import { StudentStories } from './collections/StudentStories'
import { Terms } from './collections/Terms'
import { Testimonials } from './collections/Testimonials'
import { Users } from './collections/Users'
import { Vocabularies } from './collections/Vocabularies'
import { SiteSettings } from './globals/SiteSettings'
import { resolvePayloadRuntimeEnv } from './lib/payload-env'
import {
  buildContentCanonicalUrl,
  buildDefaultSeoDescription,
  buildDefaultSeoTitle,
  extractRelationId,
  type SeoCollectionSlug,
} from './lib/seo'
import { migrations } from './migrations'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)
const { secret, databaseUri } = resolvePayloadRuntimeEnv()

export default buildConfig({
  admin: {
    user: Users.slug,
    meta: {
      titleSuffix: ' — Quản trị BAY Academy',
    },
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  i18n: {
    fallbackLanguage: 'vi',
    supportedLanguages: { vi },
  },
  collections: [
    Users,
    Media,
    Locations,
    People,
    Courses,
    Classes,
    Posts,
    Projects,
    StudentStories,
    Testimonials,
    Services,
    Pages,
    Vocabularies,
    Terms,
  ],
  globals: [SiteSettings],
  editor: lexicalEditor(),
  secret,
  upload: {
    limits: {
      fileSize: MAX_MEDIA_FILE_SIZE_BYTES,
    },
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: databaseUri,
    },
    migrationDir: path.resolve(dirname, 'migrations'),
    prodMigrations: migrations,
  }),
  sharp,
  plugins: [
    seoPlugin({
      collections: ['courses', 'posts', 'services', 'pages', 'projects', 'student-stories'],
      uploadsCollection: 'media',
      tabbedUI: true,
      fields: ({ defaultFields }) =>
        defaultFields.map((field): Field => {
          if (field.type === 'text' && field.name === 'title') {
            return {
              ...field,
              label: 'Tiêu đề SEO (Meta Title)',
              admin: {
                ...field.admin,
                description:
                  'Tiêu đề hiển thị trên Google. Để trống sẽ tự suy ra từ tên nội dung (khuyến nghị 50–60 ký tự).',
              },
            }
          }
          if (field.type === 'textarea' && field.name === 'description') {
            return {
              ...field,
              label: 'Mô tả SEO (Meta Description)',
              admin: {
                ...field.admin,
                description:
                  'Đoạn mô tả hiển thị trên kết quả tìm kiếm. Để trống sẽ tự suy ra từ mô tả ngắn (khuyến nghị 120–160 ký tự).',
              },
            }
          }
          if (field.type === 'upload' && field.name === 'image') {
            return Object.assign({}, field, {
              label: 'Ảnh chia sẻ (OG Image)',
              admin: {
                ...field.admin,
                description:
                  'Ảnh hiển thị khi chia sẻ liên kết lên Facebook/Zalo. Để trống sẽ tự dùng ảnh bìa.',
              },
            })
          }
          return field
        }),
      generateTitle: ({ doc }) => {
        const record = doc as Record<string, unknown> | undefined
        const title = typeof record?.title === 'string' ? record.title : ''
        return buildDefaultSeoTitle(title)
      },
      generateDescription: ({ doc }) => {
        const record = doc as Record<string, unknown> | undefined
        const summary =
          typeof record?.summary === 'string'
            ? record.summary
            : typeof record?.excerpt === 'string'
              ? record.excerpt
              : ''
        return buildDefaultSeoDescription(summary)
      },
      generateImage: ({ doc }) => {
        const record = doc as Record<string, unknown> | undefined
        return extractRelationId(record?.heroImage ?? record?.cover ?? record?.avatar) ?? ''
      },
      generateURL: ({ collectionConfig, doc }) => {
        const record = doc as Record<string, unknown> | undefined
        const slug = typeof record?.slug === 'string' ? record.slug : ''
        const collectionSlug = collectionConfig?.slug as SeoCollectionSlug | undefined
        if (!slug || !collectionSlug) {
          return ''
        }
        return buildContentCanonicalUrl(collectionSlug, slug)
      },
    }),
    (incomingConfig) => ({
      ...incomingConfig,
      collections: (incomingConfig.collections ?? []).map((collection) => ({
        ...collection,
        fields: collection.fields.map((field): Field => {
          if (field.type !== 'tabs') {
            return field
          }
          return {
            ...field,
            tabs: field.tabs.map((tab) => ({
              ...tab,
              fields: tab.fields.map((tabField): Field => {
                if (tabField.type === 'group' && 'name' in tabField && tabField.name === 'meta') {
                  return {
                    ...tabField,
                    label: 'Tối ưu tìm kiếm (SEO)',
                    admin: {
                      ...tabField.admin,
                      description:
                        'Thông tin hiển thị trên Google và khi chia sẻ liên kết lên mạng xã hội (Facebook, Zalo).',
                    },
                  }
                }
                return tabField
              }),
            })),
          }
        }),
      })),
    }),
  ],
})
