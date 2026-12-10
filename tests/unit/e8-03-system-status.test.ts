import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  aggregateSystemStatus,
  consumeTelegramTestRateLimit,
  DEFAULT_SYSTEM_STATUS_PATH,
  HEALTHWATCH_STALE_MINUTES,
  parseSystemStatus,
  readSystemStatus,
  resetTelegramTestRateLimiter,
  TELEGRAM_TEST_RATE_LIMIT_WINDOW_MS,
} from '@/lib/system-status'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bay-system-status-'))
  tempDirs.push(dir)
  return dir
}

function readText(relativePath: string): string {
  const fullPath = path.join(ROOT_DIR, relativePath)
  expect(fs.existsSync(fullPath), `Expected file to exist: ${relativePath}`).toBe(true)
  return fs.readFileSync(fullPath, 'utf8')
}

const VALID_SYSTEM_STATUS_JSON = JSON.stringify({
  schemaVersion: 1,
  checkedAt: '2026-12-10T06:00:00Z',
  overallStatus: 'ok',
  checks: {
    apiHealth: {
      status: 'ok',
      httpStatus: 200,
      db: 'ok',
      sha: '8d0116b000000000000000000000000000000000',
      latencyMs: 18,
      message: 'API khỏe mạnh (HTTP 200)',
    },
    containers: {
      status: 'ok',
      app: { status: 'running', restarts: 0, health: 'healthy' },
      db: { status: 'running', restarts: 0, health: 'healthy' },
      caddy: { status: 'running', restarts: 0, health: 'none' },
      message: 'Cả 3 container app, db, caddy đang chạy ổn định',
    },
    disk: {
      status: 'ok',
      mount: '/srv/bay',
      usedPercent: 42,
      usedGb: 25.1,
      totalGb: 60,
      availGb: 34.9,
      message: 'Ổ đĩa dùng 42% (25.1/60 GB)',
    },
    memory: {
      status: 'ok',
      ramUsedPercent: 58,
      ramUsedMb: 1160,
      ramTotalMb: 2000,
      swapUsedPercent: 5,
      swapUsedMb: 100,
      swapTotalMb: 2048,
      message: 'RAM 58%, Swap 5%',
    },
    backup: {
      status: 'ok',
      lastStatus: 'success',
      ageHours: 4.2,
      lastSuccessAt: '2026-12-10T01:45:00Z',
      message: 'Sao lưu gần nhất cách đây 4.2 giờ',
    },
    originCert: {
      status: 'ok',
      daysRemaining: 5400,
      expiresAt: '2041-12-01T00:00:00Z',
      message: 'Chứng chỉ Origin còn 5400 ngày',
    },
  },
})

afterEach(() => {
  resetTelegramTestRateLimiter()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
})

describe('E8-03 — system-status.json parser, dashboard aggregator, redaction, and rate limit', () => {
  it('parses valid system-status.json and rejects invalid JSON/schema cleanly', () => {
    const parsed = parseSystemStatus(VALID_SYSTEM_STATUS_JSON)
    expect(parsed).not.toBeNull()
    expect(parsed?.overallStatus).toBe('ok')
    expect(parsed?.checks.disk.usedPercent).toBe(42)
    expect(parsed?.checks.originCert.daysRemaining).toBe(5400)

    expect(parseSystemStatus('{not-json')).toBeNull()
    expect(
      parseSystemStatus(
        JSON.stringify({
          schemaVersion: 2,
          checkedAt: '2026-12-10T06:00:00Z',
          overallStatus: 'ok',
          checks: {},
        }),
      ),
    ).toBeNull()
    expect(
      parseSystemStatus(
        JSON.stringify({
          schemaVersion: 1,
          checkedAt: 'invalid-date',
          overallStatus: 'ok',
          checks: {},
        }),
      ),
    ).toBeNull()
  })

  it('reads system-status.json returning ok, stale (>30m), missing, and invalid without throwing', () => {
    expect(DEFAULT_SYSTEM_STATUS_PATH).toBe('/srv/bay/state/system-status.json')
    expect(HEALTHWATCH_STALE_MINUTES).toBe(30)

    const dir = makeTempDir()
    const missing = readSystemStatus({ filePath: path.join(dir, 'absent.json') })
    expect(missing.state).toBe('missing')
    expect(missing.record).toBeNull()

    const badFile = path.join(dir, 'bad.json')
    fs.writeFileSync(badFile, '{"bad": true}')
    const invalid = readSystemStatus({ filePath: badFile })
    expect(invalid.state).toBe('invalid')
    expect(invalid.record).toBeNull()

    const okFile = path.join(dir, 'system-status.json')
    fs.writeFileSync(okFile, VALID_SYSTEM_STATUS_JSON)
    const fresh = readSystemStatus({
      filePath: okFile,
      now: new Date('2026-12-10T06:12:00Z'), // 12 min later
    })
    expect(fresh.state).toBe('ok')
    expect(fresh.ageMinutes).toBe(12)
    expect(fresh.isStale).toBe(false)

    const stale = readSystemStatus({
      filePath: okFile,
      now: new Date('2026-12-10T06:45:00Z'), // 45 min later (> 30m)
    })
    expect(stale.state).toBe('stale')
    expect(stale.ageMinutes).toBe(45)
    expect(stale.isStale).toBe(true)
  })

  it('aggregates 4 overview cards, 4 integration groups, and banner severity accurately', () => {
    const now = new Date('2026-12-10T06:10:00Z')
    const systemRecord = parseSystemStatus(VALID_SYSTEM_STATUS_JSON)
    expect(systemRecord).not.toBeNull()

    const degradedRecord = structuredClone(systemRecord!)
    degradedRecord.overallStatus = 'warn'
    degradedRecord.checks.disk.status = 'warn'
    degradedRecord.checks.disk.usedPercent = 88

    const snapshot = aggregateSystemStatus({
      now,
      appUptimeSeconds: 93600,
      dbHealth: { ok: true, latencyMs: 12 },
      backupSnapshot: {
        state: 'ok',
        filePath: '/srv/bay/state/backup-status.json',
        status: {
          schemaVersion: 1,
          status: 'success',
          lastRunAt: '2026-12-10T01:45:00Z',
          lastSuccessAt: '2026-12-10T01:45:00Z',
          backupName: 'bay-20261210-0845-8d0116b',
          sizeBytes: 15_728_640,
          sha256: 'a'.repeat(64),
          durationSeconds: 15,
          remoteRetained: 16,
          localRetained: 2,
          error: null,
        },
        ageHours: 4.4,
        isStale: false,
        message: 'Sao lưu tự động hoạt động bình thường.',
      },
      systemSnapshot: {
        state: 'ok',
        record: degradedRecord,
        ageMinutes: 10,
        isStale: false,
        message: 'Cần chú ý ổ đĩa',
      },
      env: {
        GIT_SHA: '8d0116b000000000000000000000000000000000',
        BUILD_TIME: '2026-12-10T05:00:00Z',
        TELEGRAM_BOT_TOKEN: '123456:SECRET_TELEGRAM_TOKEN_DO_NOT_LEAK',
        TELEGRAM_CHAT_ID: '-100999888777',
        BACKUP_S3_ENDPOINT: 'https://secret-account.r2.cloudflarestorage.com',
        BACKUP_S3_BUCKET: 'bayacademy-backups-secret-bucket',
        BACKUP_S3_ACCESS_KEY: 'AKIA_SUPER_SECRET_ACCESS_KEY',
        BACKUP_S3_SECRET_KEY: 'SUPER_SECRET_S3_KEY_VALUE_999',
        BACKUP_AGE_RECIPIENT: 'age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsecret',
        PAYLOAD_SECRET: 'SUPER_SECRET_PAYLOAD_KEY_0123456789ABCDEF',
        DATABASE_URI: 'postgres://bay:SUPER_SECRET_DB_PASS@db:5432/bay',
        PRIVACY_HASH_SALT: 'SUPER_SECRET_PRIVACY_SALT_0123456789ABCDEF',
      },
      siteSettings: {
        contact: {
          hotline: '0901234567',
          email: 'info@bayacademy.com.vn',
          zaloUrl: 'https://zalo.me/bayacademy',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '00110099887766',
          accountName: 'BAY ACADEMY',
        },
      },
      lastTelegramDelivery: {
        ok: true,
        at: '2026-12-10T05:55:00Z',
        kind: 'notification',
      },
    })

    // 4 overview cards in exact order
    expect(snapshot.overviewCards.map((c) => c.id)).toEqual([
      'website',
      'database',
      'backup',
      'server',
    ])
    expect(snapshot.overviewCards[0]?.status).toBe('ok')
    expect(snapshot.overviewCards[1]?.status).toBe('ok')
    expect(snapshot.overviewCards[2]?.status).toBe('ok')
    expect(snapshot.overviewCards[3]?.status).toBe('warn')

    // Yellow warning banner with clear Vietnamese action item
    expect(snapshot.banner?.level).toBe('warn')
    expect(snapshot.banner?.items.length).toBeGreaterThan(0)

    // 4 integration groups
    expect(snapshot.integrationGroups.map((g) => g.id)).toEqual([
      'internal_notifications',
      'payment_and_contact',
      'server_and_backup',
      'recommended_connections',
    ])
    const recommendedGroup = snapshot.integrationGroups.find(
      (g) => g.id === 'recommended_connections',
    )
    expect(recommendedGroup?.items.map((i) => i.id)).toEqual(['gsc', 'ga4', 'zalo_oa'])
    for (const item of recommendedGroup?.items ?? []) {
      expect(item.status).toBe('not_connected')
    }

    // STRICT SECURITY REDACTION: snapshot MUST NOT leak any env secret, accountNumber, or server file paths
    const serialized = JSON.stringify(snapshot)
    const forbiddenSubstrings = [
      'SECRET_TELEGRAM_TOKEN_DO_NOT_LEAK',
      '-100999888777',
      'secret-account.r2.cloudflarestorage.com',
      'bayacademy-backups-secret-bucket',
      'AKIA_SUPER_SECRET_ACCESS_KEY',
      'SUPER_SECRET_S3_KEY_VALUE_999',
      'age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsecret',
      'SUPER_SECRET_PAYLOAD_KEY_0123456789ABCDEF',
      'SUPER_SECRET_DB_PASS',
      'SUPER_SECRET_PRIVACY_SALT_0123456789ABCDEF',
      '00110099887766',
      '/srv/bay/state/backup-status.json',
      '/srv/bay/state/system-status.json',
    ]
    for (const forbidden of forbiddenSubstrings) {
      expect(serialized, `Snapshot must NOT leak "${forbidden}"`).not.toContain(forbidden)
    }
  })

  it('handles missing state files gracefully (dev/CI) with "Chưa có dữ liệu" and never crashes', () => {
    const snapshot = aggregateSystemStatus({
      now: new Date('2026-12-10T06:00:00Z'),
      appUptimeSeconds: 45,
      dbHealth: { ok: true, latencyMs: 5 },
      backupSnapshot: {
        state: 'missing',
        filePath: '/srv/bay/state/backup-status.json',
        status: null,
        ageHours: null,
        isStale: true,
        message: 'Chưa có dữ liệu chạy sao lưu tự động.',
      },
      systemSnapshot: {
        state: 'missing',
        record: null,
        ageMinutes: null,
        isStale: true,
        message: 'Chưa có dữ liệu giám sát máy chủ.',
      },
      env: {},
      siteSettings: null,
      lastTelegramDelivery: null,
    })

    const backupCard = snapshot.overviewCards.find((c) => c.id === 'backup')
    const serverCard = snapshot.overviewCards.find((c) => c.id === 'server')
    expect(backupCard?.status).toBe('unconfigured')
    expect(backupCard?.primaryMetric).toContain('Chưa có dữ liệu')
    expect(serverCard?.status).toBe('unconfigured')
    expect(serverCard?.primaryMetric).toContain('Chưa có dữ liệu')
  })

  it('enforces 1 request per minute rate limit on Telegram test API', () => {
    vi.useFakeTimers()
    try {
      const start = new Date('2026-12-10T06:00:00Z')
      vi.setSystemTime(start)
      expect(TELEGRAM_TEST_RATE_LIMIT_WINDOW_MS).toBe(60_000)

      const first = consumeTelegramTestRateLimit(start.getTime())
      expect(first.allowed).toBe(true)

      const second = consumeTelegramTestRateLimit(start.getTime() + 10_000)
      expect(second.allowed).toBe(false)
      expect(second.retryAfterSeconds).toBeGreaterThan(0)
      expect(second.retryAfterSeconds).toBeLessThanOrEqual(60)

      const afterWindow = consumeTelegramTestRateLimit(start.getTime() + 61_000)
      expect(afterWindow.allowed).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('provides Unix-LF healthwatch.sh, logrotate-bay.conf, CI/deploy wiring, and ops monitoring docs', () => {
    const hwSh = readText('deploy/healthwatch.sh')
    expect(hwSh.startsWith('#!/usr/bin/env bash\n')).toBe(true)
    expect(hwSh.includes('\r')).toBe(false)
    expect(hwSh).toContain('set -euo pipefail')
    expect(hwSh).toContain('system-status.json')
    expect(hwSh).toContain('backup-status.json')
    expect(hwSh).toContain('origin.pem')
    expect(hwSh).toContain('openssl')
    expect(hwSh).toContain('21600')
    expect(hwSh).toContain('--config -')
    expect(hwSh).toContain('DRY_RUN')

    const logrotate = readText('deploy/logrotate-bay.conf')
    expect(logrotate).toContain('/srv/bay/backups/cron.log')
    expect(logrotate).toContain('healthwatch.log')
    expect(logrotate).toContain('copytruncate')

    const testHw = readText('tests/scripts/test-healthwatch.sh')
    expect(testHw.startsWith('#!/usr/bin/env bash\n')).toBe(true)
    expect(testHw.includes('\r')).toBe(false)

    const deployYml = readText('.github/workflows/deploy.yml')
    expect(deployYml).toContain('deploy/healthwatch.sh')

    const ciYml = readText('.github/workflows/ci.yml')
    expect(ciYml).toContain('tests/scripts/test-healthwatch.sh')

    const opsDoc = readText('docs/06-deployment-ops.md')
    expect(opsDoc).toContain('UptimeRobot')
    expect(opsDoc).toContain('Better Stack')
    expect(opsDoc).toContain('healthwatch.sh')
    expect(opsDoc).toContain('logrotate-bay.conf')
    expect(opsDoc).toContain('/admin/tinh-trang-he-thong')
  })
})
