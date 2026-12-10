import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readText(relativePath: string): string {
  const fullPath = path.join(ROOT_DIR, relativePath)
  expect(fs.existsSync(fullPath), `Expected file to exist: ${relativePath}`).toBe(true)
  return fs.readFileSync(fullPath, 'utf8')
}

describe('E8-02 — Backup, restore, restore-drill scripts, env config, CI, and ops docs (AC-OPS-02)', () => {
  it('declares encrypted S3 backup env vars in .env.example with empty defaults (no real secrets)', () => {
    const envExample = readText('.env.example')
    const requiredKeys = [
      'BACKUP_S3_ENDPOINT',
      'BACKUP_S3_BUCKET',
      'BACKUP_S3_ACCESS_KEY',
      'BACKUP_S3_SECRET_KEY',
      'BACKUP_AGE_RECIPIENT',
    ]

    for (const key of requiredKeys) {
      expect(envExample, `Expected ${key}= in .env.example`).toMatch(
        new RegExp(`^${key}=\\s*$`, 'm'),
      )
    }
    expect(envExample).not.toContain('AGE-SECRET-KEY-')
  })

  it('provides Unix-LF strict bash scripts for backup, restore, restore-drill, and automated script tests', () => {
    const scripts = [
      'deploy/backup.sh',
      'deploy/restore.sh',
      'deploy/restore-drill.sh',
      'tests/scripts/test-backup-restore.sh',
    ] as const

    for (const scriptPath of scripts) {
      const content = readText(scriptPath)
      expect(
        content.startsWith('#!/usr/bin/env bash\n'),
        `${scriptPath} must start with bash shebang and LF`,
      ).toBe(true)
      expect(content.includes('\r'), `${scriptPath} must not contain CR (\\r)`).toBe(false)
      expect(content, `${scriptPath} must set strict mode`).toContain('set -euo pipefail')
    }

    const backupSh = readText('deploy/backup.sh')
    expect(backupSh).toContain('pg_dump -Fc')
    expect(backupSh).toContain('media.tar.gz')
    expect(backupSh).toContain('age')
    expect(backupSh).toContain('BACKUP_AGE_RECIPIENT')
    expect(backupSh).toContain('BACKUP_S3_ENDPOINT')
    expect(backupSh).toContain('BACKUP_S3_BUCKET')
    expect(backupSh).toContain('BACKUP_S3_ACCESS_KEY')
    expect(backupSh).toContain('BACKUP_S3_SECRET_KEY')
    expect(backupSh).toContain('KEEP_REMOTE_DAILY="${KEEP_REMOTE_DAILY:-14}"')
    expect(backupSh).toContain('KEEP_REMOTE_SUNDAYS="${KEEP_REMOTE_SUNDAYS:-4}"')
    expect(backupSh).toContain('KEEP_LOCAL_BACKUPS="${KEEP_LOCAL_BACKUPS:-2}"')
    expect(backupSh).toContain('backup-status.json')
    expect(backupSh).toContain('TELEGRAM_BOT_TOKEN')
    expect(backupSh).toContain('TELEGRAM_CHAT_ID')
    expect(backupSh).toContain('flock')
    expect(backupSh).toContain('DRY_RUN')

    const restoreSh = readText('deploy/restore.sh')
    expect(restoreSh).toContain('bay_restore_check')
    expect(restoreSh).toContain('--confirm-overwrite')
    expect(restoreSh).toContain('--target')
    expect(restoreSh).toContain('pre-restore-')
    expect(restoreSh).toContain('pg_restore')
    expect(restoreSh).toContain('registrations')
    expect(restoreSh).toContain('classes')
    expect(restoreSh).toContain('payments')
    expect(restoreSh).toContain('Asia/Ho_Chi_Minh')
    expect(restoreSh).toContain(
      'Chưa có bản deploy nào (thiếu /srv/bay/CURRENT). Hãy chạy Deploy trước rồi mới khôi phục.',
    )
    expect(restoreSh).toContain('trap on_exit EXIT')
    expect(restoreSh).toContain('DRY_RUN')

    const drillSh = readText('deploy/restore-drill.sh')
    expect(drillSh).toContain('restore.sh')
    expect(drillSh).toContain('docker-compose.yml')
    expect(drillSh).toContain('payload migrate')
    expect(drillSh).toContain('/api/health')
    expect(drillSh).toContain('DRY_RUN')
  })

  it('mounts ./state:/srv/bay/state:ro on app service in docker-compose.prod.yml and pre-creates state dir in deploy.sh', () => {
    const prodCompose = readText('docker-compose.prod.yml')
    const lines = prodCompose.split(/\r?\n/)
    const appStart = lines.findIndex((line) => line === '  app:')
    expect(appStart).toBeGreaterThanOrEqual(0)
    const appLines: string[] = []
    for (let i = appStart; i < lines.length; i++) {
      const line = lines[i] ?? ''
      if (i > appStart && (/^  [a-zA-Z0-9_-]+:/.test(line) || /^[a-zA-Z0-9_-]+:/.test(line))) {
        break
      }
      appLines.push(line)
    }
    const appBlock = appLines.join('\n')
    expect(appBlock).toContain('./state:/srv/bay/state:ro')

    const deploySh = readText('deploy/deploy.sh')
    expect(deploySh).toContain('mkdir -p "${DEPLOY_DIR}/state"')
  })

  it('runs shellcheck and backup/restore script tests in CI quality job and syncs scripts in deploy.yml', () => {
    const ciYml = readText('.github/workflows/ci.yml')
    expect(ciYml).toContain('shellcheck deploy/*.sh tests/scripts/*.sh')
    expect(ciYml).toContain('tests/scripts/test-backup-restore.sh')

    const deployYml = readText('.github/workflows/deploy.yml')
    expect(deployYml).toContain('deploy/backup.sh')
    expect(deployYml).toContain('deploy/restore.sh')
  })

  it('documents R2 setup, age key creation & 2-location storage, cron, test backup, restore drill, and server loss recovery in docs/06-deployment-ops.md', () => {
    const opsDoc = readText('docs/06-deployment-ops.md')

    expect(opsDoc).toContain('Cloudflare R2')
    expect(opsDoc).toContain('age-keygen')
    expect(opsDoc).toContain('BACKUP_AGE_RECIPIENT')
    expect(opsDoc).toContain('BACKUP_S3_ENDPOINT')
    expect(opsDoc).toContain('BACKUP_S3_BUCKET')
    expect(opsDoc).toContain('USB')
    expect(opsDoc).toContain('0 19 * * *')
    expect(opsDoc).toContain('backup-status.json')
    expect(opsDoc).toContain('restore-drill.sh')
    expect(opsDoc).toContain('--confirm-overwrite')
    expect(opsDoc).toContain('bay_restore_check')
    expect(opsDoc).toContain('mất')

    // Disaster Recovery must run Deploy workflow BEFORE restore.sh --confirm-overwrite
    const drIndex = opsDoc.indexOf('### Xử lý khi mất hoàn toàn máy chủ')
    expect(drIndex).toBeGreaterThan(-1)
    const drSection = opsDoc.slice(drIndex)
    const deployStepIdx = drSection.indexOf('Chạy workflow `Deploy`')
    const restoreOverwriteIdx = drSection.indexOf('--confirm-overwrite')
    expect(deployStepIdx).toBeGreaterThan(-1)
    expect(restoreOverwriteIdx).toBeGreaterThan(deployStepIdx)
    expect(drSection).not.toContain('up -d db')
  })
})
