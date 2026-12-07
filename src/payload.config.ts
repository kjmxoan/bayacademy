import { postgresAdapter } from '@payloadcms/db-postgres'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import path from 'path'
import { buildConfig } from 'payload'
import sharp from 'sharp'
import { fileURLToPath } from 'url'

import { Locations } from './collections/Locations'
import { MAX_MEDIA_FILE_SIZE_BYTES, Media } from './collections/Media'
import { People } from './collections/People'
import { Users } from './collections/Users'
import { SiteSettings } from './globals/SiteSettings'
import { resolvePayloadRuntimeEnv } from './lib/payload-env'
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
  collections: [Users, Media, Locations, People],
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
  plugins: [],
})
