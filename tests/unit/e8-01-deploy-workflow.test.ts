import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readText(relativePath: string): string {
  const fullPath = path.join(ROOT_DIR, relativePath)
  expect(fs.existsSync(fullPath), `Expected file to exist: ${relativePath}`).toBe(true)
  return fs.readFileSync(fullPath, 'utf8')
}

describe('E8-01 — Deploy workflow, rollback scripts, Docker config, and ops docs (AC-OPS-03)', () => {
  it('defines .github/workflows/deploy.yml with workflow_run(CI success on main), workflow_dispatch(sha), GHCR push, and production environment approval', () => {
    const deployYml = readText('.github/workflows/deploy.yml')

    // Trigger on CI workflow_run (main) + manual workflow_dispatch with sha input
    expect(deployYml).toContain('workflow_run:')
    expect(deployYml).toMatch(/workflows:\s*\[\s*['"]?CI['"]?\s*\]/)
    expect(deployYml).toContain('types: [completed]')
    expect(deployYml).toContain("github.event.workflow_run.conclusion == 'success'")
    expect(deployYml).toContain('workflow_dispatch:')
    expect(deployYml).toMatch(/inputs:\s*\r?\n\s+sha:/)

    // GHCR image build & push with full SHA + latest, GIT_SHA + BUILD_TIME args, GHA cache
    expect(deployYml).toContain('ghcr.io/')
    expect(deployYml).toContain('/bay-academy')
    expect(deployYml).toContain('docker/login-action@')
    expect(deployYml).toContain('docker/setup-buildx-action@')
    expect(deployYml).toContain('docker/build-push-action@')
    expect(deployYml).toContain('GIT_SHA=')
    expect(deployYml).toContain('BUILD_TIME=')
    expect(deployYml).toContain('cache-from: type=gha')
    expect(deployYml).toContain('cache-to: type=gha,mode=max')
    expect(deployYml).toContain(':latest')

    // Production environment gate + pinned SSH known hosts + secrets never printed
    expect(deployYml).toMatch(/environment:\s*(?:production|\r?\n\s+name:\s*production)/)
    expect(deployYml).toContain('secrets.SSH_HOST')
    expect(deployYml).toContain('secrets.SSH_USER')
    expect(deployYml).toContain('secrets.SSH_KEY')
    expect(deployYml).toContain('secrets.SSH_KNOWN_HOSTS')
    expect(deployYml).toContain('secrets.GHCR_TOKEN')
    expect(deployYml).toContain('StrictHostKeyChecking=yes')
    expect(deployYml).toContain('UserKnownHostsFile=')
    expect(deployYml).not.toContain('StrictHostKeyChecking=no')
    expect(deployYml).not.toContain('set -x')
  })

  it('adds ShellCheck and deploy script tests to CI quality job', () => {
    const ciYml = readText('.github/workflows/ci.yml')

    expect(ciYml).toContain('shellcheck')
    expect(ciYml).toContain('deploy/*.sh')
    expect(ciYml).toContain('tests/scripts/test-deploy-scripts.sh')
  })

  it('passes GIT_SHA and BUILD_TIME build args and includes migration runner in Dockerfile, and uses IMAGE_TAG in docker-compose.prod.yml', () => {
    const dockerfile = readText('Dockerfile')
    expect(dockerfile).toContain('ARG GIT_SHA=""')
    expect(dockerfile).toContain('ARG BUILD_TIME=""')
    expect(dockerfile).toContain('ENV GIT_SHA=$GIT_SHA')
    expect(dockerfile).toContain('ENV BUILD_TIME=$BUILD_TIME')
    expect(dockerfile).toContain('scripts/migrate.mjs')

    const migrateScript = readText('scripts/migrate.mjs')
    expect(migrateScript).toContain('BAY_RUN_MIGRATIONS_ONLY')
    expect(migrateScript).toContain('instrumentation.js')

    const prodCompose = readText('docker-compose.prod.yml')
    expect(prodCompose).toContain('bay-academy')
    expect(prodCompose).toContain('${IMAGE_TAG:-latest}')
  })

  it('provides Unix-LF shell scripts deploy/deploy.sh and deploy/rollback.sh with strict mode, DRY_RUN support, and AC-OPS-03 rollback flow', () => {
    const deploySh = readText('deploy/deploy.sh')
    const rollbackSh = readText('deploy/rollback.sh')
    const testSh = readText('tests/scripts/test-deploy-scripts.sh')

    for (const [name, content] of [
      ['deploy/deploy.sh', deploySh],
      ['deploy/rollback.sh', rollbackSh],
      ['tests/scripts/test-deploy-scripts.sh', testSh],
    ] as const) {
      expect(
        content.startsWith('#!/usr/bin/env bash\n'),
        `${name} must use bash shebang + LF`,
      ).toBe(true)
      expect(content.includes('\r'), `${name} must not contain CR (\\r) line endings`).toBe(false)
      expect(content, `${name} must enable strict mode`).toContain('set -euo pipefail')
    }

    // deploy.sh required steps (3a-3f)
    expect(deploySh).toContain('PREVIOUS')
    expect(deploySh).toContain('CURRENT')
    expect(deploySh).toContain('docker login')
    expect(deploySh).toContain('docker pull')
    expect(deploySh).toContain('pg_dump -Fc')
    expect(deploySh).toContain('pre-deploy-')
    expect(deploySh).toContain('KEEP_BACKUPS="${KEEP_BACKUPS:-5}"')
    expect(deploySh).toContain('scripts/migrate.mjs')
    expect(deploySh).toContain('IMAGE_TAG=')
    expect(deploySh).toContain('up -d app')
    expect(deploySh).toContain('/api/health')
    expect(deploySh).toContain('HEALTH_TIMEOUT_SECONDS="${HEALTH_TIMEOUT_SECONDS:-60}"')
    expect(deploySh).toContain('rollback.sh')
    expect(deploySh).toContain('KEEP_IMAGES="${KEEP_IMAGES:-3}"')
    expect(deploySh).toContain('DRY_RUN')

    // rollback.sh required steps
    expect(rollbackSh).toContain('PREVIOUS')
    expect(rollbackSh).toContain('CURRENT')
    expect(rollbackSh).toContain('IMAGE_TAG=')
    expect(rollbackSh).toContain('up -d app')
    expect(rollbackSh).toContain('/api/health')
    expect(rollbackSh).toContain('DRY_RUN')
  })

  it('documents GHCR private visibility, secrets, Environment reviewers, first deploy, rollback, and dump restore in docs/06-deployment-ops.md', () => {
    const opsDoc = readText('docs/06-deployment-ops.md')

    expect(opsDoc).toContain('SSH_KNOWN_HOSTS')
    expect(opsDoc).toContain('Required reviewers')
    expect(opsDoc).toContain('production')
    expect(opsDoc).toContain('Private')
    expect(opsDoc).toContain('bay-academy')
    expect(opsDoc).toContain('rollback.sh')
    expect(opsDoc).toContain('pre-deploy-')
    expect(opsDoc).toContain('pg_restore')
    expect(opsDoc).toContain('StrictHostKeyChecking=yes')
    expect(opsDoc).toContain('PRIVACY_HASH_SALT')
  })
})
