import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import {
  BACKUP_STALE_HOURS,
  DEFAULT_BACKUP_STATUS_PATH,
  parseBackupStatus,
  readBackupStatus,
} from '@/lib/backup-status'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bay-backup-status-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('E8-02 — backup-status.json reader for Admin status dashboard (E8-03)', () => {
  it('parses valid success and error backup-status.json records', () => {
    const okRaw = JSON.stringify({
      schemaVersion: 1,
      status: 'success',
      lastRunAt: '2026-12-10T19:00:12Z',
      lastSuccessAt: '2026-12-10T19:00:12Z',
      backupName: 'bay-20261211-0200-005c419',
      sizeBytes: 15_432_100,
      sha256: 'a'.repeat(64),
      durationSeconds: 18,
      remoteRetained: 16,
      localRetained: 2,
      error: null,
    })

    const parsedOk = parseBackupStatus(okRaw)
    expect(parsedOk).not.toBeNull()
    expect(parsedOk?.status).toBe('success')
    expect(parsedOk?.backupName).toBe('bay-20261211-0200-005c419')
    expect(parsedOk?.sizeBytes).toBe(15_432_100)
    expect(parsedOk?.error).toBeNull()

    const errRaw = JSON.stringify({
      schemaVersion: 1,
      status: 'error',
      lastRunAt: '2026-12-11T19:00:05Z',
      lastSuccessAt: '2026-12-10T19:00:12Z',
      backupName: 'bay-20261212-0200-005c419',
      sizeBytes: 0,
      sha256: null,
      durationSeconds: 5,
      remoteRetained: null,
      localRetained: null,
      error: 'Upload lên S3 thất bại',
    })

    const parsedErr = parseBackupStatus(errRaw)
    expect(parsedErr).not.toBeNull()
    expect(parsedErr?.status).toBe('error')
    expect(parsedErr?.lastSuccessAt).toBe('2026-12-10T19:00:12Z')
    expect(parsedErr?.error).toBe('Upload lên S3 thất bại')
  })

  it('rejects corrupt JSON, wrong status enum, negative sizeBytes, and invalid timestamps', () => {
    expect(parseBackupStatus('{not valid json')).toBeNull()
    expect(
      parseBackupStatus(
        JSON.stringify({
          schemaVersion: 1,
          status: 'unknown',
          lastRunAt: '2026-12-10T19:00:12Z',
          lastSuccessAt: null,
          backupName: null,
          sizeBytes: 0,
          sha256: null,
          durationSeconds: null,
          remoteRetained: null,
          localRetained: null,
          error: null,
        }),
      ),
    ).toBeNull()
    expect(
      parseBackupStatus(
        JSON.stringify({
          schemaVersion: 1,
          status: 'success',
          lastRunAt: 'not-a-date',
          lastSuccessAt: null,
          backupName: null,
          sizeBytes: -10,
          sha256: null,
          durationSeconds: null,
          remoteRetained: null,
          localRetained: null,
          error: null,
        }),
      ),
    ).toBeNull()
  })

  it('returns state=ok when latest backup succeeded within stale threshold', () => {
    const dir = makeTempDir()
    const statusFile = path.join(dir, 'backup-status.json')
    fs.writeFileSync(
      statusFile,
      JSON.stringify({
        schemaVersion: 1,
        status: 'success',
        lastRunAt: '2026-12-10T19:00:00Z',
        lastSuccessAt: '2026-12-10T19:00:00Z',
        backupName: 'bay-20261211-0200-005c419',
        sizeBytes: 2_048_000,
        sha256: 'b'.repeat(64),
        durationSeconds: 12,
        remoteRetained: 14,
        localRetained: 2,
        error: null,
      }),
    )

    const snapshot = readBackupStatus({
      filePath: statusFile,
      now: new Date('2026-12-11T05:00:00Z'), // 10 hours later
    })

    expect(snapshot.state).toBe('ok')
    expect(snapshot.isStale).toBe(false)
    expect(snapshot.ageHours).toBe(10)
    expect(snapshot.status?.backupName).toBe('bay-20261211-0200-005c419')
  })

  it('returns state=stale when lastSuccessAt exceeds BACKUP_STALE_HOURS', () => {
    const dir = makeTempDir()
    const statusFile = path.join(dir, 'backup-status.json')
    fs.writeFileSync(
      statusFile,
      JSON.stringify({
        schemaVersion: 1,
        status: 'success',
        lastRunAt: '2026-12-08T19:00:00Z',
        lastSuccessAt: '2026-12-08T19:00:00Z',
        backupName: 'bay-20261209-0200-005c419',
        sizeBytes: 2_048_000,
        sha256: 'c'.repeat(64),
        durationSeconds: 12,
        remoteRetained: 14,
        localRetained: 2,
        error: null,
      }),
    )

    const snapshot = readBackupStatus({
      filePath: statusFile,
      now: new Date('2026-12-10T10:00:00Z'), // 39 hours later (> 26h)
    })

    expect(BACKUP_STALE_HOURS).toBe(26)
    expect(snapshot.state).toBe('stale')
    expect(snapshot.isStale).toBe(true)
    expect(snapshot.ageHours).toBe(39)
  })

  it('returns state=error with preserved lastSuccessAt age when latest run failed', () => {
    const dir = makeTempDir()
    const statusFile = path.join(dir, 'backup-status.json')
    fs.writeFileSync(
      statusFile,
      JSON.stringify({
        schemaVersion: 1,
        status: 'error',
        lastRunAt: '2026-12-10T19:00:05Z',
        lastSuccessAt: '2026-12-09T19:00:00Z',
        backupName: 'bay-20261211-0200-005c419',
        sizeBytes: 0,
        sha256: null,
        durationSeconds: 5,
        remoteRetained: null,
        localRetained: null,
        error: 'Upload thất bại',
      }),
    )

    const snapshot = readBackupStatus({
      filePath: statusFile,
      now: new Date('2026-12-10T21:00:00Z'), // 26h since lastSuccessAt
    })

    expect(snapshot.state).toBe('error')
    expect(snapshot.ageHours).toBe(26)
    expect(snapshot.message).toContain('Upload thất bại')
  })

  it('returns state=missing or state=invalid gracefully without throwing', () => {
    const dir = makeTempDir()

    const missing = readBackupStatus({
      filePath: path.join(dir, 'does-not-exist.json'),
    })
    expect(missing.state).toBe('missing')
    expect(missing.status).toBeNull()

    const corruptPath = path.join(dir, 'corrupt.json')
    fs.writeFileSync(corruptPath, 'not-json-at-all')
    const invalid = readBackupStatus({ filePath: corruptPath })
    expect(invalid.state).toBe('invalid')
    expect(invalid.status).toBeNull()

    expect(DEFAULT_BACKUP_STATUS_PATH).toBe('/srv/bay/state/backup-status.json')
  })
})
