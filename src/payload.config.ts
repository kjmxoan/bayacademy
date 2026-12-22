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
import { ADMIN_GROUPS, hideUnlessEditorOrAdmin } from './collections/admin-groups'
import { BackgroundVideos } from './collections/BackgroundVideos'
import { Classes } from './collections/Classes'
import { ContactRequests } from './collections/ContactRequests'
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
import { Students } from './collections/Students'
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

const VND_CELL_PATH = './components/admin/cells/VndCell#VndCell'
const VND_INPUT_PREVIEW_PATH = './components/admin/VndInputPreview#VndInputPreview'
const VN_DATE_CELL_PATH = './components/admin/cells/VnDateCell#VnDateCell'
const BOOLEAN_BADGE_CELL_PATH = './components/admin/cells/BooleanBadgeCell#BooleanBadgeCell'
const THUMBNAIL_TITLE_CELL_PATH = './components/admin/cells/ThumbnailTitleCell#ThumbnailTitleCell'
const STATUS_PILL_CELL_PATH = './components/admin/cells/StatusPillCell#StatusPillCell'
const VIEW_HEADER_META_PATH = './components/admin/AdminViewHeaderMeta#AdminViewHeaderMeta'

const THUMBNAIL_TITLE_COLLECTIONS = new Set(['courses', 'projects', 'posts'])

function enhanceAdminFieldsForUsability(fields: Field[], collectionSlug?: string): Field[] {
  return fields.map((field): Field => {
    if (field.type === 'tabs') {
      return {
        ...field,
        tabs: field.tabs.map((tab) => ({
          ...tab,
          fields: enhanceAdminFieldsForUsability(tab.fields, collectionSlug),
        })),
      }
    }
    if (
      field.type === 'group' ||
      field.type === 'row' ||
      field.type === 'collapsible' ||
      field.type === 'array'
    ) {
      return {
        ...field,
        fields: enhanceAdminFieldsForUsability(field.fields, collectionSlug),
      }
    }
    if (field.type === 'blocks') {
      return {
        ...field,
        blocks: field.blocks.map((block) => ({
          ...block,
          fields: enhanceAdminFieldsForUsability(block.fields, collectionSlug),
        })),
      }
    }
    if (
      collectionSlug &&
      THUMBNAIL_TITLE_COLLECTIONS.has(collectionSlug) &&
      field.type === 'text' &&
      field.name === 'title' &&
      !field.admin?.components?.Cell
    ) {
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: THUMBNAIL_TITLE_CELL_PATH,
          },
        },
      }
    }
    if (
      (collectionSlug === 'payments' || collectionSlug === 'contact-requests') &&
      field.type === 'select' &&
      field.name === 'status' &&
      !field.admin?.components?.Cell
    ) {
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: STATUS_PILL_CELL_PATH,
          },
        },
      }
    }
    if (field.type === 'checkbox' && !field.admin?.components?.Cell) {
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: BOOLEAN_BADGE_CELL_PATH,
          },
        },
      }
    }
    if (field.type === 'number' && 'name' in field && field.name.endsWith('Vnd')) {
      const existingAfterInput = field.admin?.components?.afterInput ?? []
      const hasPreview = existingAfterInput.some((item) =>
        typeof item === 'string'
          ? item === VND_INPUT_PREVIEW_PATH
          : typeof item === 'object' &&
            item !== null &&
            'path' in item &&
            item.path === VND_INPUT_PREVIEW_PATH,
      )
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: field.admin?.components?.Cell ?? VND_CELL_PATH,
            afterInput: hasPreview
              ? existingAfterInput
              : [...existingAfterInput, VND_INPUT_PREVIEW_PATH],
          },
        },
      }
    }
    if (field.type === 'date' && !field.admin?.components?.Cell) {
      return {
        ...field,
        admin: {
          ...field.admin,
          components: {
            ...field.admin?.components,
            Cell: VN_DATE_CELL_PATH,
          },
        },
      }
    }
    return field
  })
}

function hasNamedField(fields: Field[], name: string): boolean {
  return fields.some((field) => 'name' in field && field.name === name)
}

export default buildConfig({
  admin: {
    user: Users.slug,
    theme: 'all',
    dateFormat: 'dd/MM/yyyy HH:mm',
    timezones: {
      defaultTimezone: 'Asia/Ho_Chi_Minh',
    },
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
      Nav: './components/admin/AdminNav#AdminNav',
      actions: ['./components/admin/AdminHeaderCreateAction#AdminHeaderCreateAction'],
      providers: ['./components/admin/AdminDefaultThemeProvider#AdminDefaultThemeProvider'],
      graphics: {
        Logo: './components/admin/AdminBrandLogo#AdminBrandLogo',
        Icon: './components/admin/AdminBrandIcon#AdminBrandIcon',
      },
      views: {
        dashboard: {
          Component: './components/admin/AdminDashboardView#AdminDashboardView',
        },
        homepageEditor: {
          Component: './components/admin/HomepageEditorView#HomepageEditorView',
          path: '/trang-chu',
          meta: {
            title: 'Trang chủ',
          },
        },
        navigationMenu: {
          Component: './components/admin/NavigationMenuRedirectView#NavigationMenuRedirectView',
          path: '/menu',
          meta: {
            title: 'Menu điều hướng',
          },
        },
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
    translations: {
      vi: {
        authentication: {
          apiKey: 'Khóa API',
          logOut: 'Đăng xuất',
          logout: 'Đăng xuất',
        },
        fields: {
          block: 'Khối',
          blocks: 'các khối',
          blockType: 'Loại khối',
        },
        general: {
          collections: 'Danh mục',
          items: 'mục',
          of: 'trong số',
          perPage: 'Hiển thị mỗi trang: {{limit}}',
          selectValue: 'Chọn một giá trị',
        },
        version: {
          publishChanges: 'Xuất bản',
        },
      },
    },
  },
  collections: [
    // Tuyển sinh
    Registrations,
    ContactRequests,
    Payments,
    // Học viên & Đăng ký
    Students,
    // Khóa học & Lớp
    Courses,
    Classes,
    Locations,
    People,
    // Nội dung website
    Posts,
    Projects,
    StudentStories,
    Testimonials,
    Services,
    Pages,
    Media,
    // Nâng cao (mặc định thu gọn)
    BackgroundVideos,
    Vocabularies,
    Terms,
    Slots,
    PlacementItems,
    RegistrationActivities,
    SystemAuditLogs,
    PrivacyAuditLogs,
    Users,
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
          group: ADMIN_GROUPS.ADVANCED,
          hidden: hideUnlessEditorOrAdmin,
          defaultColumns: ['from', 'to.type', 'type', 'updatedAt'],
          description:
            'Quản lý quy tắc chuyển hướng 301/302. Tự động tạo chuyển hướng 301 khi đổi đường dẫn nội dung đã xuất bản và tự chặn vòng lặp.',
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
                label: 'Đường dẫn cũ',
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
                label: 'Đích chuyển hướng',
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
                        { label: 'Liên kết nội dung trên website', value: 'reference' },
                        { label: 'Đường dẫn tùy chỉnh', value: 'custom' },
                      ],
                      admin: {
                        ...subField.admin,
                        description:
                          'Ưu tiên chọn "Liên kết nội dung trên website" để tự cập nhật nếu nội dung đích tiếp tục đổi đường dẫn.',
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
              label: 'Tiêu đề hiển thị trên Google',
              admin: {
                ...field.admin,
                description:
                  'Tiêu đề hiển thị trên kết quả tìm kiếm Google. Để trống sẽ tự lấy theo tên nội dung (khuyến nghị 50–60 ký tự).',
              },
            }
          }
          if (field.type === 'textarea' && field.name === 'description') {
            return {
              ...field,
              label: 'Mô tả hiển thị trên Google',
              admin: {
                ...field.admin,
                description:
                  'Đoạn mô tả hiển thị trên kết quả tìm kiếm. Để trống sẽ tự lấy từ mô tả ngắn (khuyến nghị 120–160 ký tự).',
              },
            }
          }
          if (field.type === 'upload' && field.name === 'image') {
            return Object.assign({}, field, {
              label: 'Ảnh khi chia sẻ lên mạng xã hội',
              admin: {
                ...field.admin,
                description:
                  'Ảnh hiển thị khi chia sẻ liên kết lên Facebook hoặc Zalo. Để trống sẽ tự dùng ảnh bìa.',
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

          const seoPluginTab = field.tabs.find((tab) => tab.label === 'SEO')
          const hasCombinedDisplaySeoTab = field.tabs.some((tab) => tab.label === 'Hiển thị & SEO')

          const localizedSeoFields: Field[] = (seoPluginTab?.fields ?? []).map(
            (tabField): Field => {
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
            },
          )

          const nextTabs = field.tabs
            .filter((tab) => !(hasCombinedDisplaySeoTab && tab.label === 'SEO'))
            .map((tab) => {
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

              if (hasCombinedDisplaySeoTab && tab.label === 'Hiển thị & SEO') {
                return {
                  ...tab,
                  fields: [...remainingTabFields, ...localizedSeoFields],
                }
              }

              return {
                ...tab,
                fields: remainingTabFields,
              }
            })

          return {
            ...field,
            tabs: nextTabs,
          }
        })

        const combinedFields = enhanceAdminFieldsForUsability(
          [...transformedFields, ...hoistedSidebarFields],
          collection.slug,
        )

        const systemOverrideFields: Field[] = []
        const hasDrafts =
          Boolean(collection.versions) &&
          typeof collection.versions === 'object' &&
          Boolean(collection.versions.drafts)
        if (hasDrafts && !hasNamedField(combinedFields, '_status')) {
          systemOverrideFields.push({
            name: '_status',
            type: 'select',
            defaultValue: 'draft',
            index: true,
            label: ({ t }) => t('version:status'),
            // Keep `options: []` so Payload's `mergeBaseFields` preserves the exact 2 built-in
            // `draft` / `published` enum values from `baseVersionFields` without duplicating them.
            options: [],
            admin: {
              disableBulkEdit: true,
              components: {
                Field: false,
                Cell: STATUS_PILL_CELL_PATH,
              },
            },
          })
        }

        const timestampFields: Field[] = []
        if (collection.timestamps !== false) {
          if (!hasNamedField(combinedFields, 'updatedAt')) {
            timestampFields.push({
              name: 'updatedAt',
              type: 'date',
              index: true,
              label: ({ t }) => t('general:updatedAt'),
              admin: {
                disableBulkEdit: true,
                hidden: true,
                components: {
                  Cell: VN_DATE_CELL_PATH,
                },
              },
            })
          }
          if (!hasNamedField(combinedFields, 'createdAt')) {
            timestampFields.push({
              name: 'createdAt',
              type: 'date',
              index: true,
              label: ({ t }) => t('general:createdAt'),
              admin: {
                disableBulkEdit: true,
                hidden: true,
                components: {
                  Cell: VN_DATE_CELL_PATH,
                },
              },
            })
          }
        }

        const nextDescriptionComponent =
          collection.admin?.components?.Description ??
          (collection.admin?.description ? VIEW_HEADER_META_PATH : undefined)

        return {
          ...collection,
          admin: {
            ...collection.admin,
            hideAPIURL: true,
            components: {
              ...collection.admin?.components,
              ...(nextDescriptionComponent ? { Description: nextDescriptionComponent } : {}),
            },
          },
          fields: [...combinedFields, ...systemOverrideFields, ...timestampFields],
        }
      }),
      globals: (incomingConfig.globals ?? []).map((global) => ({
        ...global,
        admin: {
          ...global.admin,
          hideAPIURL: true,
        },
        fields: enhanceAdminFieldsForUsability(global.fields),
      })),
    }),
  ],
})
