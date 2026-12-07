import 'dotenv/config'

/**
 * Isolate local integration tests in a dedicated `<db>_test` database so local
 * dev data is never truncated. In CI, `DATABASE_URI` already points to a dedicated DB.
 */
function resolveIntegrationDatabaseUri(): void {
  if (process.env.TEST_DATABASE_URI) {
    process.env.DATABASE_URI = process.env.TEST_DATABASE_URI
    return
  }

  if (process.env.CI === 'true') {
    return
  }

  const currentUri = process.env.DATABASE_URI
  if (!currentUri) {
    return
  }

  const parsed = new URL(currentUri)
  const dbName = parsed.pathname.replace(/^\//, '')
  if (dbName && !dbName.endsWith('_test')) {
    parsed.pathname = `/${dbName}_test`
    process.env.DATABASE_URI = parsed.toString()
  }
}

resolveIntegrationDatabaseUri()
