import { postgresAdapter } from '@payloadcms/db-postgres'
import { redirectsPlugin } from '@payloadcms/plugin-redirects'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { vi } from '@payloadcms/translations/languages/vi'
import path from 'path'
import { buildConfig, type Field } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { redirectAccess } from './access'
import { ADMIN_GROUPS } from './collections/admin-groups'
import { BackgroundVideos } from './collections/BackgroundVideos'
import { Classes } from './collections/Classes'
import { Courses } from './collections/Courses'
import { Locations } from './collections/Locations'
import { MAX_MEDIA_FILE_SIZE_BYTES, Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { Payments } from './collections/Payments'
import { People } from './collections/People'
import { PlacementItems } from './collections/PlacementItems'
import { Posts } from './collections/Posts'
import { PrivacyAuditLogs } from './collections/PrivacyAuditLogs'
import { Projects } from './collections/Projects'
import { RegistrationActivities } from './collections/RegistrationActivities'
import { Registrations } from './collections/Registrations'
import { Services } from './collections/Services'
import { Slots } from './collections/Slots'
import { StudentStories } from './collections/StudentStories'
import { SystemAuditLogs } from './collections/SystemAuditLogs'
import { Terms } from './collections/Terms'
import { Testimonials } from './collections/Testimonials'
import { Users } from './collections/Users'
import { Vocabularies } from './collections/Vocabularies'
import { URL_COLLECTION_SLUGS } from './domain/redirects'
import { Navigation } from './globals/Navigation'
import { SiteSettings } from './globals/SiteSettings'
import {
  createRedirectBeforeValidateHook,
  createRedirectCacheInvalidateAfterChangeHook,
  createRedirectCacheInvalidateAfterDeleteHook,
} from './hooks/redirects'
import { MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES } from './lib/mp4-metadata'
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
    avatar: {
      Component: './components/admin/AdminUserAvatar#AdminUserAvatar',
    },
    meta: {
      titleSuffix: ' – BAY Academy',
      defaultOGImageType: 'off',
      description: 'Hệ thống quản trị nội dung và tuyển sinh BAY Academy.',
      openGraph: {
        siteName: 'BAY Academy',
        description: 'Hệ thống quản trị nội dung và tuyển sinh BAY Academy.',
      },
      icons: [
        {
          rel: 'icon',
          type: 'image/svg+xml',
          url: '/icon.svg',
        },
        {
          rel: 'apple-touch-icon',
          url: '/icon.svg',
        },
      ],
      robots: {
        index: false,
        follow: false,
      },
    },
    components: {
      graphics: {
        Logo: './components/admin/AdminBrandLogo#AdminBrandLogo',
        Icon: './components/admin/AdminBrandIcon#AdminBrandIcon',
      },
      beforeDashboard: [
        './components/admin/CrmDashboardAlerts#CrmDashboardAlerts',
        './components/admin/DashboardKpiCards#DashboardKpiCards',
        './components/admin/DashboardWaitlistGroups#DashboardWaitlistGroups',
      ],
      beforeNavLinks: [
        './components/admin/StatsNavLink#StatsNavLink',
        './components/admin/PrivacyRequestsNavLink#PrivacyRequestsNavLink',
        './components/admin/SystemStatusNavLink#SystemStatusNavLink',
        './components/admin/StarterContentNavLink#StarterContentNavLink',
      ],
      views: {
        stats: {
          Component: './components/admin/StatsAdminView#StatsAdminView',
          path: '/thong-ke',
          meta: {
            title: 'Thống kê tuyển sinh & doanh thu',
          },
        },
        privacyRequests: {
          Component: './components/admin/PrivacyRequestsAdminView#PrivacyRequestsAdminView',
          path: '/du-lieu-ca-nhan',
          meta: {
            title: 'Yêu cầu dữ liệu cá nhân',
          },
        },
        systemStatus: {
          Component: './components/admin/SystemStatusAdminView#SystemStatusAdminView',
          path: '/tinh-trang-he-thong',
          meta: {
            title: 'Tích hợp & Tình trạng hệ thống',
          },
        },
        starterContent: {
          Component: './components/admin/StarterContentAdminView#StarterContentAdminView',
          path: '/noi-dung-khoi-tao',
          meta: {
            title: 'Nạp nội dung khởi tạo',
          },
        },
      },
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
    BackgroundVideos,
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
    Slots,
    PlacementItems,
    Registrations,
    RegistrationActivities,
    Payments,
    PrivacyAuditLogs,
    SystemAuditLogs,
  ],
  globals: [SiteSettings, Navigation],
  editor: lexicalEditor(),
  secret,
  upload: {
    limits: {
      fileSize: Math.max(MAX_MEDIA_FILE_SIZE_BYTES, MAX_BACKGROUND_VIDEO_FILE_SIZE_BYTES),
    },
  },
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: databaseUri,
    },
    push: process.env.PAYLOAD_DB_PUSH === 'true' || process.env.NODE_ENV === 'test',
    migrationDir: path.resolve(dirname, 'migrations'),
    prodMigrations: migrations,
  }),
  sharp,
  plugins: [
    redirectsPlugin({
      collections: [...URL_COLLECTION_SLUGS],
      redirectTypes: ['301', '302'],
      redirectTypeFieldOverride: {
        label: 'Loại chuyển hướng',
        defaultValue: '301',
        options: [
          { label: '301 — Vĩnh viễn (khuyến nghị cho SEO)', value: '301' },
          { label: '302 — Tạm thời', value: '302' },
        ],
        admin: {
          description:
            'Chọn 301 khi chuyển địa chỉ vĩnh viễn để giữ thứ hạng tìm kiếm, hoặc 302 khi chuyển tạm thời.',
        },
      },
      overrides: {
        labels: {
          singular: 'Chuyển hướng URL',
          plural: 'Chuyển hướng URL',
        },
        admin: {
          group: ADMIN_GROUPS.NAVIGATION,
          defaultColumns: ['from', 'to.type', 'type', 'updatedAt'],
          description:
            'Quản lý quy tắc chuyển hướng 301/302 (BR-URL-02). Tự động sinh 301 khi quản trị viên đổi đường dẫn nội dung đã xuất bản và tự chặn vòng lặp.',
        },
        access: redirectAccess,
        hooks: {
          beforeValidate: [createRedirectBeforeValidateHook()],
          afterChange: [createRedirectCacheInvalidateAfterChangeHook()],
          afterDelete: [createRedirectCacheInvalidateAfterDeleteHook()],
        },
        fields: ({ defaultFields }) =>
          defaultFields.map((field): Field => {
            if (field.type === 'text' && field.name === 'from') {
              return {
                ...field,
                label: 'Đường dẫn nguồn (From)',
                admin: {
                  ...field.admin,
                  description:
                    'Đường dẫn cũ trên website, bắt đầu bằng "/" (ví dụ: /courses/fpv-co-ban/).',
                },
              }
            }
            if (field.type === 'group' && 'name' in field && field.name === 'to') {
              return {
                ...field,
                label: 'Đích chuyển hướng (To)',
                admin: {
                  ...field.admin,
                  description:
                    'Chọn nội dung đích trong hệ thống hoặc nhập đường dẫn đích tùy chỉnh.',
                },
                fields: field.fields.map((subField): Field => {
                  if (subField.type === 'radio' && subField.name === 'type') {
                    return {
                      ...subField,
                      label: 'Kiểu liên kết đích',
                      options: [
                        { label: 'Liên kết nội dung trong CMS', value: 'reference' },
                        { label: 'Đường dẫn tùy chỉnh (URL)', value: 'custom' },
                      ],
                      admin: {
                        ...subField.admin,
                        description:
                          'Ưu tiên chọn "Liên kết nội dung trong CMS" để tự cập nhật nếu nội dung đích tiếp tục đổi đường dẫn.',
                      },
                    }
                  }
                  if (subField.type === 'relationship' && subField.name === 'reference') {
                    return Object.assign({}, subField, {
                      label: 'Nội dung đích',
                      admin: {
                        ...subField.admin,
                        description: 'Chọn khóa học, dự án, bài viết, dịch vụ hoặc trang đích.',
                      },
                    })
                  }
                  if (subField.type === 'text' && subField.name === 'url') {
                    return {
                      ...subField,
                      label: 'Đường dẫn đích tùy chỉnh',
                      admin: {
                        ...subField.admin,
                        description:
                          'Nhập đường dẫn nội bộ (ví dụ: /courses/fpv-ready-to-fly/) hoặc URL http(s):// hợp lệ.',
                      },
                    }
                  }
                  return subField
                }),
              }
            }
            return field
          }),
      },
    }),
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
      generateTitle: async ({ doc, req }) => {
        const record = doc as Record<string, unknown> | undefined
        const title = typeof record?.title === 'string' ? record.title : ''
        let siteName: string | null = null
        if (req?.payload) {
          try {
            const settings = await req.payload.findGlobal({
              slug: 'site-settings',
              depth: 0,
              overrideAccess: true,
            })
            siteName = settings.siteName
          } catch {
            // Fall back to default siteName if global lookup fails
          }
        }
        return buildDefaultSeoTitle(title, siteName)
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
      collections: (incomingConfig.collections ?? []).map((collection) => {
        const hoistedSidebarFields: Field[] = []

        const transformedFields = collection.fields.map((field): Field => {
          if (field.type !== 'tabs') {
            return field
          }
          return {
            ...field,
            tabs: field.tabs.map((tab) => {
              const remainingTabFields: Field[] = []
              for (const tabField of tab.fields) {
                if ('admin' in tabField && tabField.admin?.position === 'sidebar') {
                  hoistedSidebarFields.push(tabField)
                  continue
                }
                if (tabField.type === 'group' && 'name' in tabField && tabField.name === 'meta') {
                  remainingTabFields.push({
                    ...tabField,
                    label: 'Tối ưu tìm kiếm (SEO)',
                    admin: {
                      ...tabField.admin,
                      description:
                        'Thông tin hiển thị trên Google và khi chia sẻ liên kết lên mạng xã hội (Facebook, Zalo).',
                    },
                  })
                  continue
                }
                remainingTabFields.push(tabField)
              }
              return {
                ...tab,
                fields: remainingTabFields,
              }
            }),
          }
        })

        return {
          ...collection,
          fields: [...transformedFields, ...hoistedSidebarFields],
        }
      }),
    }),
  ],
})
