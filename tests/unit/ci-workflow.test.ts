import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readWorkflow(): string {
  const workflowPath = path.join(ROOT_DIR, '.github/workflows/ci.yml')
  expect(fs.existsSync(workflowPath), 'Expected .github/workflows/ci.yml to exist').toBe(true)
  return fs.readFileSync(workflowPath, 'utf8')
}

describe('E0-04 — GitHub Actions CI workflow', () => {
  it('triggers on pull_request and push to main with read-only permissions', () => {
    const ci = readWorkflow()

    expect(ci).toMatch(/push:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toMatch(/pull_request:\s*\r?\n\s+branches:\s*\[?\s*main\s*\]?/)
    expect(ci).toContain('contents: read')
  })

  it('uses Node 24, pnpm via packageManager, pnpm cache, and PostgreSQL 16 service', () => {
    const ci = readWorkflow()

    expect(ci).toContain('pnpm/action-setup@')
    expect(ci).toContain('actions/setup-node@')
    expect(ci).toMatch(/node-version:\s*['"]?24['"]?/)
    expect(ci).toMatch(/cache:\s*['"]?pnpm['"]?/)
    expect(ci).toContain('image: postgres:16')
    expect(ci).toContain('pg_isready')
  })

  it('runs verification steps in strict fail-fast order: format:check -> lint -> typecheck -> test:unit -> test:integration -> build -> test:e2e', () => {
    const ci = readWorkflow()

    const orderedCommands = [
      'pnpm format:check',
      'pnpm lint',
      'pnpm typecheck',
      'pnpm test:unit',
      'pnpm test:integration',
      'pnpm build',
      'pnpm test:e2e',
    ]

    let lastIndex = -1
    for (const cmd of orderedCommands) {
      const idx = ci.indexOf(cmd)
      expect(idx, `Expected workflow to contain "${cmd}"`).toBeGreaterThan(-1)
      expect(idx, `Expected "${cmd}" to run after previous step`).toBeGreaterThan(lastIndex)
      lastIndex = idx
    }

    expect(ci).not.toContain('continue-on-error: true')
  })

  it('uses dummy CI values for PAYLOAD_SECRET and DATABASE_URI without real secrets', () => {
    const ci = readWorkflow()

    expect(ci).toContain('PAYLOAD_SECRET:')
    expect(ci).toContain('DATABASE_URI:')
    expect(ci).not.toContain('secrets.PAYLOAD_SECRET')
    expect(ci).not.toContain('secrets.DATABASE_URI')
  })

  it('includes a Docker image build job without pushing to a registry and validates Caddyfile', () => {
    const ci = readWorkflow()

    expect(ci).toMatch(/^\s{2}docker:/m)
    expect(ci).toContain('caddy validate')
    expect(ci).toContain('docker/build-push-action@')
    expect(ci).toContain('push: false')
  })
})
