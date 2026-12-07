import { postgresAdapter } from '@payloadcms/db-postgres'
import { seoPlugin } from '@payloadcms/plugin-seo'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Classes } from './collections/Classes'
import { Courses } from './collections/Courses'
import { Locations } from './collections/Locations'
import { MAX_MEDIA_FILE_SIZE_BYTES, Media } from './collections/Media'
import { Pages } from './collections/Pages'
import { People } from './collections/People'
import { Posts } from './collections/Posts'
import { Services } from './collections/Services'
import { Testimonials } from './collections/Testimonials'
import { Users } from './collections/Users'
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
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    Media,
    Locations,
    People,
    Courses,
    Classes,
    Posts,
    Testimonials,
    Services,
    Pages,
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
      collections: ['courses', 'posts', 'services', 'pages'],
      uploadsCollection: 'media',
      tabbedUI: true,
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
        return extractRelationId(record?.heroImage ?? record?.cover) ?? ''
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
  ],
})
