import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readWorkflow(): string {
  const workflowPath = path.join(ROOT_DIR, '.github/workflows/ci.yml')
  expect(fs.existsSync(workflowPath), 'Expected .github/workflows/ci.yml to exist').toBe(true)
  return fs.readFileSync(workflowPath, 'utf8')
}

function readInstalledPlaywrightVersion(): string {
  const pkgPath = path.join(ROOT_DIR, 'package.json')
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
    devDependencies?: Record<string, string>
  }
  const rawRange = pkg.devDependencies?.['@playwright/test'] ?? ''
  const version = rawRange.replace(/^[\^~]/, '').trim()
  expect(version, 'Expected @playwright/test version in package.json').toMatch(/^\d+\.\d+\.\d+$/)
  return version
}

function getJobBlock(ci: string, jobId: string): string {
  const startRegex = new RegExp(`^  ${jobId}:\\r?\\n`, 'm')
  const startMatch = startRegex.exec(ci)
  expect(startMatch, `Expected job "${jobId}" to exist in ci.yml`).not.toBeNull()
  const startIndex = startMatch?.index ?? 0
  const afterHeaderIndex = startIndex + (startMatch?.[0].length ?? 0)
  const rest = ci.slice(afterHeaderIndex)
  const nextJobMatch = /^  [a-zA-Z0-9_-]+:/m.exec(rest)
  return nextJobMatch
    ? ci.slice(startIndex, afterHeaderIndex + nextJobMatch.index)
    : ci.slice(startIndex)
}

describe('E0-04, infra/faster-ci, chore/ci-e2e-speedup & E7-04 — GitHub Actions CI workflow', () => {
  it('triggers on push to main, pull_request (with ready_for_review & labeled), and workflow_dispatch with safe concurrency', () => {
    const ci = readWorkflow()

    expect(ci).toMatch(/push:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toMatch(/pull_request:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toContain('ready_for_review')
    expect(ci).toContain('workflow_dispatch:')
    expect(ci).toContain('contents: read')
    expect(ci).toContain('group: ${{ github.workflow }}-${{ github.ref }}')
    expect(ci).toContain("cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}")
  })

  it('skips heavy jobs on draft PRs and docs-only PRs, and gates mobile E2E and Lighthouse by labels/main', () => {
    const ci = readWorkflow()
    const changesJob = getJobBlock(ci, 'changes')

    expect(changesJob).toContain('pull-requests: read')
    expect(changesJob).toContain('github.event.pull_request.draft')
    expect(changesJob).toContain('dorny/paths-filter@')
    expect(changesJob).toContain("predicate-quantifier: 'every'")
    expect(changesJob).toContain("'!**/*.md'")
    expect(changesJob).toContain("'!docs/**'")
    expect(changesJob).toContain("'Dockerfile'")
    expect(changesJob).toContain("'package.json'")
    expect(changesJob).toContain("'pnpm-lock.yaml'")
    expect(changesJob).toContain("'Caddyfile'")
    expect(changesJob).toContain("'docker-compose*.yml'")
    expect(changesJob).toContain("github.event_name == 'push'")
    expect(changesJob).toContain("github.event_name == 'workflow_dispatch'")
    expect(changesJob).toContain("'e2e-full'")
    expect(changesJob).toContain("'perf'")
    expect(changesJob).toContain('e2e_projects:')
    expect(changesJob).toContain('lighthouse:')
  })

  it('runs quality, integration, and a dedicated Next.js build job with Node 24, pnpm cache, and .next/cache', () => {
    const ci = readWorkflow()

    const qualityJob = getJobBlock(ci, 'quality')
    const integrationJob = getJobBlock(ci, 'integration')
    const buildJob = getJobBlock(ci, 'build')

    expect(ci).toContain('pnpm/action-setup@')
    expect(ci).toContain('actions/setup-node@')
    expect(ci).toMatch(/node-version:\s*['"]?24['"]?/)
    expect(ci).toMatch(/cache:\s*['"]?pnpm['"]?/)
    expect(ci).not.toContain('continue-on-error: true')

    // quality runs format:check -> lint -> typecheck -> test:unit in order
    const qualityCommands = ['pnpm format:check', 'pnpm lint', 'pnpm typecheck', 'pnpm test:unit']
    let lastIndex = -1
    for (const cmd of qualityCommands) {
      const idx = qualityJob.indexOf(cmd)
      expect(idx, `Expected quality job to contain "${cmd}"`).toBeGreaterThan(-1)
      expect(idx, `Expected "${cmd}" to run after previous step`).toBeGreaterThan(lastIndex)
      lastIndex = idx
    }

    // integration uses postgres:16 and skips on docs-only PRs
    expect(integrationJob).toContain('needs: changes')
    expect(integrationJob).toContain("needs.changes.outputs.code == 'true'")
    expect(integrationJob).toContain('image: postgres:16')
    expect(integrationJob).toContain('pg_isready')
    expect(integrationJob).toContain('pnpm test:integration')

    // build runs Next.js build once, caches .next/cache, and uploads artifact for E2E shards
    expect(buildJob).toContain('needs: changes')
    expect(buildJob).toContain("needs.changes.outputs.code == 'true'")
    expect(buildJob).toContain('actions/cache@')
    expect(buildJob).toContain('path: .next/cache')
    expect(buildJob).toContain("hashFiles('pnpm-lock.yaml')")
    expect(buildJob).toContain("hashFiles('src/**')")
    expect(buildJob).toContain('pnpm build')
    expect(buildJob).toContain('actions/upload-artifact@')
    expect(buildJob).toContain('name: next-build')
  })

  it('runs E2E in 3 parallel shards inside the matching Playwright container without install-deps/apt', () => {
    const ci = readWorkflow()
    const e2eJob = getJobBlock(ci, 'e2e')
    const pwVersion = readInstalledPlaywrightVersion()

    expect(e2eJob).toContain('needs: [changes, build]')
    expect(e2eJob).toContain("needs.changes.outputs.code == 'true'")
    expect(e2eJob).toContain('fail-fast: false')
    expect(e2eJob).toContain("shard: ['1/3', '2/3', '3/3']")
    expect(e2eJob).toContain(`image: mcr.microsoft.com/playwright:v${pwVersion}-noble`)
    expect(e2eJob).toContain('options: --ipc=host')
    expect(e2eJob).toContain('image: postgres:16')
    expect(e2eJob).toContain('@postgres:5432/bay_ci')
    expect(e2eJob).toContain('actions/download-artifact@')
    expect(e2eJob).toContain('name: next-build')
    expect(e2eJob).toContain('pnpm payload migrate')
    expect(e2eJob).toContain('pnpm seed -- --force')
    expect(e2eJob).toContain('E2E_PROJECTS: ${{ needs.changes.outputs.e2e_projects }}')
    expect(e2eJob).toContain('pnpm test:e2e --shard=${{ matrix.shard }}')
    expect(e2eJob).toContain('pnpm test:e2e --project=desktop --shard=${{ matrix.shard }}')
    expect(e2eJob).toContain('blob-report-')
    expect(e2eJob).toContain('path: blob-report/')

    // Container image already includes browsers & OS deps — no apt or playwright install-deps
    expect(e2eJob).not.toContain('install-deps')
    expect(e2eJob).not.toContain('playwright install')
    expect(e2eJob).not.toContain('apt-get')
  })

  it('merges blob reports for flaky test summary and uploads a merged HTML report on failure', () => {
    const ci = readWorkflow()
    const mergeJob = getJobBlock(ci, 'merge-e2e-reports')

    expect(mergeJob).toContain('needs: [changes, e2e]')
    expect(mergeJob).toContain('actions/download-artifact@')
    expect(mergeJob).toContain('pattern: blob-report-*')
    expect(mergeJob).toContain('merge-multiple: true')
    expect(mergeJob).toContain('playwright merge-reports --reporter=json')
    expect(mergeJob).toContain('tests/e2e/helpers/flaky-summary.ts')
    expect(mergeJob).toContain("needs.e2e.result != 'success'")
    expect(mergeJob).toContain('playwright merge-reports --reporter=html')
    expect(mergeJob).toContain('name: playwright-report')
    expect(mergeJob).toContain('path: playwright-report/')
  })

  it('uses dummy CI values for PAYLOAD_SECRET and DATABASE_URI without real secrets', () => {
    const ci = readWorkflow()

    expect(ci).toContain('PAYLOAD_SECRET:')
    expect(ci).toContain('DATABASE_URI:')
    expect(ci).not.toContain('secrets.PAYLOAD_SECRET')
    expect(ci).not.toContain('secrets.DATABASE_URI')
  })

  it('runs Docker build only when triggered by path filter (or push main) without pushing and validates Caddyfile', () => {
    const ci = readWorkflow()
    const dockerJob = getJobBlock(ci, 'docker')

    expect(dockerJob).toContain('needs: changes')
    expect(dockerJob).toContain("needs.changes.outputs.docker == 'true'")
    expect(dockerJob).toContain('caddy validate')
    expect(dockerJob).toContain('docker/build-push-action@')
    expect(dockerJob).toContain('push: false')
  })

  it('runs Lighthouse CI only on push to main, perf-labeled PRs, or workflow_dispatch and uploads artifacts', () => {
    const ci = readWorkflow()
    const lhJob = getJobBlock(ci, 'lighthouse')
    const pwVersion = readInstalledPlaywrightVersion()

    expect(lhJob).toContain('needs: [changes, build]')
    expect(lhJob).toContain(
      "needs.changes.outputs.code == 'true' && needs.changes.outputs.lighthouse == 'true'",
    )
    expect(lhJob).toContain(`image: mcr.microsoft.com/playwright:v${pwVersion}-noble`)
    expect(lhJob).toContain("SITE_ENV: 'production'")
    expect(lhJob).toContain('pnpm test:lhci')
    expect(lhJob).toContain('actions/upload-artifact@')
    expect(lhJob).toContain('name: lighthouse-report')
    expect(lhJob).toContain('path: .lighthouseci/')
    expect(lhJob).toContain('include-hidden-files: true')
  })

  it('defines a ci-ok aggregator job waiting for quality, integration, build, all e2e shards, docker, and lighthouse (treating skipped as pass)', () => {
    const ci = readWorkflow()
    const ciOkJob = getJobBlock(ci, 'ci-ok')

    expect(ciOkJob).toContain(
      'needs: [changes, quality, integration, build, e2e, docker, lighthouse]',
    )
    expect(ciOkJob).toContain('BUILD_RESULT')
    expect(ciOkJob).toContain('E2E_RESULT')
    expect(ciOkJob).toContain('LIGHTHOUSE_RESULT')
    expect(ciOkJob).toContain('always()')
    expect(ciOkJob).toContain('skipped')
  })

  it('keeps retries: 2 and emits blob reports on CI in playwright.config.ts', () => {
    const pwConfigRaw = fs.readFileSync(path.join(ROOT_DIR, 'playwright.config.ts'), 'utf8')

    expect(pwConfigRaw).toContain('retries: process.env.CI ? 2 : 0')
    expect(pwConfigRaw).toContain("['blob']")
    expect(pwConfigRaw).toContain("['github']")
  })
})
