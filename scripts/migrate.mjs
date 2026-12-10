import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const currentDir = path.dirname(fileURLToPath(import.meta.url))
const instrumentationPath = path.resolve(currentDir, '../.next/server/instrumentation.js')

process.env.NEXT_RUNTIME = 'nodejs'
process.env.BAY_RUN_MIGRATIONS_ONLY = '1'

try {
  const instrumentation = require(instrumentationPath)
  if (typeof instrumentation?.register !== 'function') {
    throw new Error('Compiled instrumentation module does not export register().')
  }
  await instrumentation.register()
  console.log('[migrate] Database migrations completed successfully.')
  process.exit(0)
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`[migrate] Database migration failed: ${message}`)
  process.exit(1)
}
