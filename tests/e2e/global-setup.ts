import { execSync } from 'node:child_process'

/**
 * Ensures PostgreSQL migrations and idempotent sample academy data are applied once
 * before Playwright projects (`desktop` and `mobile`) execute.
 */
export default function globalSetup(): void {
  if (process.env.E2E_SKIP_DB_SETUP === '1' || !process.env.DATABASE_URI?.trim()) {
    return
  }

  execSync('pnpm payload migrate', { stdio: 'inherit' })
  execSync('pnpm seed -- --force', { stdio: 'inherit' })
}
