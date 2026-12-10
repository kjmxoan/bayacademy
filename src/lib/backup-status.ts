import fs from 'node:fs'

import { z } from 'zod'

export const DEFAULT_BACKUP_STATUS_PATH = '/srv/bay/state/backup-status.json'
export const BACKUP_STALE_HOURS = 26

const isoTimestampSchema = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: 'Invalid ISO timestamp',
})

export const backupStatusSchema = z.object({
  schemaVersion: z.literal(1),
  status: z.enum(['success', 'error']),
  lastRunAt: isoTimestampSchema,
  lastSuccessAt: isoTimestampSchema.nullable(),
  backupName: z.string().min(1).nullable(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z
    .string()
    .regex(/^[0-9a-f]{64}$/i)
    .nullable(),
  durationSeconds: z.number().int().nonnegative().nullable(),
  remoteRetained: z.number().int().nonnegative().nullable(),
  localRetained: z.number().int().nonnegative().nullable(),
  error: z.string().nullable(),
})

export type BackupStatusRecord = z.infer<typeof backupStatusSchema>

export type BackupHealthState = 'ok' | 'stale' | 'error' | 'missing' | 'invalid'

export interface BackupHealthSnapshot {
  state: BackupHealthState
  filePath: string
  status: BackupStatusRecord | null
  ageHours: number | null
  isStale: boolean
  message: string
}

export interface ReadBackupStatusOptions {
  filePath?: string
  now?: Date
  staleHours?: number
  env?: Record<string, string | undefined>
}

export function resolveBackupStatusPath(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.BACKUP_STATUS_FILE?.trim()
  return configured || DEFAULT_BACKUP_STATUS_PATH
}

/**
 * Strictly parses a raw JSON string written by `deploy/backup.sh`.
 * Returns `null` on syntax errors or schema mismatches.
 */
export function parseBackupStatus(rawJson: string): BackupStatusRecord | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawJson)
  } catch {
    return null
  }

  const validated = backupStatusSchema.safeParse(parsed)
  if (!validated.success) {
    return null
  }

  return validated.data
}

function computeAgeHours(isoTimestamp: string | null, now: Date): number | null {
  if (!isoTimestamp) {
    return null
  }
  const timestampMs = Date.parse(isoTimestamp)
  if (Number.isNaN(timestampMs)) {
    return null
  }
  const diffMs = Math.max(0, now.getTime() - timestampMs)
  return Math.round((diffMs / 3_600_000) * 10) / 10
}

/**
 * Reads `/srv/bay/state/backup-status.json` (or `BACKUP_STATUS_FILE`) and evaluates freshness.
 * Never throws so Admin status dashboards can render degraded/missing states cleanly.
 */
export function readBackupStatus(options?: ReadBackupStatusOptions): BackupHealthSnapshot {
  const filePath = options?.filePath ?? resolveBackupStatusPath(options?.env)
  const now = options?.now ?? new Date()
  const staleHours = options?.staleHours ?? BACKUP_STALE_HOURS

  let raw: string
  try {
    raw = fs.readFileSync(filePath, 'utf8')
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code)
        : ''
    if (code === 'ENOENT') {
      return {
        state: 'missing',
        filePath,
        status: null,
        ageHours: null,
        isStale: true,
        message: 'Chưa có dữ liệu chạy sao lưu tự động.',
      }
    }
    return {
      state: 'invalid',
      filePath,
      status: null,
      ageHours: null,
      isStale: true,
      message: 'Không đọc được tệp trạng thái sao lưu.',
    }
  }

  const record = parseBackupStatus(raw)
  if (!record) {
    return {
      state: 'invalid',
      filePath,
      status: null,
      ageHours: null,
      isStale: true,
      message: 'Tệp trạng thái sao lưu không đúng định dạng.',
    }
  }

  const ageHours = computeAgeHours(record.lastSuccessAt, now)
  const isStale = ageHours === null || ageHours > staleHours

  if (record.status === 'error') {
    const reason = record.error?.trim() || 'Lỗi không xác định'
    return {
      state: 'error',
      filePath,
      status: record,
      ageHours,
      isStale,
      message: `Lần sao lưu gần nhất thất bại: ${reason}`,
    }
  }

  if (isStale) {
    return {
      state: 'stale',
      filePath,
      status: record,
      ageHours,
      isStale: true,
      message:
        ageHours === null
          ? 'Chưa có bản sao lưu thành công nào.'
          : `Bản sao lưu thành công gần nhất đã quá ${staleHours} giờ (${ageHours} giờ trước).`,
    }
  }

  return {
    state: 'ok',
    filePath,
    status: record,
    ageHours,
    isStale: false,
    message: 'Sao lưu tự động hoạt động bình thường.',
  }
}
