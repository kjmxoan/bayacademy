import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readWorkflow(): string {
  const workflowPath = path.join(ROOT_DIR, '.github/workflows/ci.yml')
  expect(fs.existsSync(workflowPath), 'Expected .github/workflows/ci.yml to exist').toBe(true)
  return fs.readFileSync(workflowPath, 'utf8')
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

describe('E0-04 & infra/faster-ci — GitHub Actions CI workflow', () => {
  it('triggers on pull_request and push to main with read-only permissions', () => {
    const ci = readWorkflow()

    expect(ci).toMatch(/push:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toMatch(/pull_request:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toContain('contents: read')
  })

  it('uses dorny/paths-filter to skip heavy jobs on docs-only PRs and gate Docker builds', () => {
    const ci = readWorkflow()
    const changesJob = getJobBlock(ci, 'changes')

    expect(changesJob).toContain('pull-requests: read')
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
  })

  it('runs quality, integration, and build-e2e as parallel jobs with Node 24, pnpm cache, and Postgres 16', () => {
    const ci = readWorkflow()

    const qualityJob = getJobBlock(ci, 'quality')
    const integrationJob = getJobBlock(ci, 'integration')
    const buildE2eJob = getJobBlock(ci, 'build-e2e')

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

    // build-e2e uses postgres:16, skips on docs-only PRs, and runs build -> e2e
    expect(buildE2eJob).toContain('needs: changes')
    expect(buildE2eJob).toContain("needs.changes.outputs.code == 'true'")
    expect(buildE2eJob).toContain('image: postgres:16')
    expect(buildE2eJob.indexOf('pnpm build')).toBeGreaterThan(-1)
    expect(buildE2eJob.indexOf('pnpm test:e2e')).toBeGreaterThan(buildE2eJob.indexOf('pnpm build'))
  })

  it('caches .next/cache by lockfile + src hash and Playwright browsers by version', () => {
    const ci = readWorkflow()
    const buildE2eJob = getJobBlock(ci, 'build-e2e')

    expect(buildE2eJob).toContain('actions/cache@')
    expect(buildE2eJob).toContain('path: .next/cache')
    expect(buildE2eJob).toContain("hashFiles('pnpm-lock.yaml')")
    expect(buildE2eJob).toContain("hashFiles('src/**')")
    expect(buildE2eJob).toContain('path: ~/.cache/ms-playwright')
    expect(buildE2eJob).toContain('playwright-version.outputs.version')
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

  it('defines a ci-ok aggregator job needing quality, integration, build-e2e, and docker for branch protection', () => {
    const ci = readWorkflow()
    const ciOkJob = getJobBlock(ci, 'ci-ok')

    expect(ciOkJob).toContain('quality')
    expect(ciOkJob).toContain('integration')
    expect(ciOkJob).toContain('build-e2e')
    expect(ciOkJob).toContain('docker')
    expect(ciOkJob).toContain('always()')
    expect(ciOkJob).toContain('skipped')
  })
})
