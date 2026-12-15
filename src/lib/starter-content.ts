import fs from 'node:fs/promises'
import path from 'node:path'

import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { isAdminUser } from '@/access'
import { resolveMediaDir } from '@/collections/Media'
import { DomainError } from '@/domain/errors'
import { revalidatePublicCache } from '@/lib/cache'
import { getTxDb } from '@/lib/db-tx'
import {
  STARTER_CONTENT_COUNT_DESCRIPTORS,
  STARTER_CONTENT_EXCLUDED_ITEMS,
  type StarterContentCounts,
  type StarterContentDryRunResponse,
  type StarterContentExecuteResponse,
  type StarterContentExistingCounts,
  type StarterContentLastRunSummary,
  type StarterContentPageState,
  type StarterContentRunResponse,
} from '@/lib/starter-content-types'
import { formatVnDateTime, toUtcIso } from '@/lib/time'
import {
  type CreatedMediaArtifact,
  extractStarterContentCreatedCounts,
  getStarterContentDryRunCounts,
  seedStarterContent,
  type StarterContentResult,
} from '@/seed/seed'

export {
  STARTER_CONTENT_COUNT_DESCRIPTORS,
  STARTER_CONTENT_EXCLUDED_ITEMS,
  type StarterContentCounts,
  type StarterContentDryRunResponse,
  type StarterContentExecuteResponse,
  type StarterContentExistingCounts,
  type StarterContentLastRunSummary,
  type StarterContentPageState,
  type StarterContentRunResponse,
}

/**
 * Fixed 32-bit PostgreSQL advisory lock key dedicated to serializing concurrent
 * starter-content seed executions inside a transaction.
 */
const STARTER_CONTENT_ADVISORY_LOCK_KEY = 720891401

export type StarterContentErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'CSRF_FORBIDDEN'
  | 'ALREADY_POPULATED'
  | 'INVALID_BODY'
  | 'SEED_FAILED'

export class StarterContentError extends DomainError<StarterContentErrorCode> {
  readonly statusCode: number
  readonly existingCounts?: StarterContentExistingCounts

  constructor(
    code: StarterContentErrorCode,
    message: string,
    statusCode: number,
    existingCounts?: StarterContentExistingCounts,
  ) {
    super(code, message)
    this.name = 'StarterContentError'
    this.statusCode = statusCode
    this.existingCounts = existingCounts
  }
}

export interface StarterContentActorUser {
  id?: number | string
  email?: string | null
  name?: string | null
  roles?: unknown
  active?: unknown
}

/**
 * Pure empty-content guard for OPS-01:
 * Starter content may ONLY run when the database has zero courses, zero classes, and zero people.
 */
export function isStarterContentDatabaseEmpty(counts: StarterContentExistingCounts): boolean {
  return counts.courses === 0 && counts.classes === 0 && counts.people === 0
}

export function sumStarterContentCounts(counts: StarterContentCounts): number {
  return (
    counts.media +
    counts.locations +
    counts.people +
    counts.vocabularies +
    counts.terms +
    counts.courses +
    counts.classes +
    counts.projects +
    counts.studentStories +
    counts.posts +
    counts.pages +
    counts.slots +
    counts.placementItems +
    counts.siteSettings +
    counts.navigation
  )
}

export function assertAdminStarterContentAccess(
  user: StarterContentActorUser | null | undefined,
): asserts user is StarterContentActorUser & { id: number | string } {
  if (!user || user.id === undefined || user.id === null) {
    throw new StarterContentError(
      'UNAUTHORIZED',
      'Vui lòng đăng nhập tài khoản Quản trị viên để tiếp tục.',
      401,
    )
  }
  if (user.active === false || !isAdminUser(user)) {
    throw new StarterContentError(
      'FORBIDDEN',
      'Chỉ Quản trị viên (Admin) mới có quyền nạp nội dung khởi tạo.',
      403,
    )
  }
}

function resolveActorName(user: StarterContentActorUser): string {
  const name = typeof user.name === 'string' ? user.name.trim() : ''
  const email = typeof user.email === 'string' ? user.email.trim() : ''
  if (name && email) {
    return `${name} (${email})`
  }
  return name || email || `Quản trị viên #${String(user.id ?? '')}`
}

function toNumericId(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

async function readExistingContentCounts(
  payload: Payload,
  req?: Partial<PayloadRequest>,
): Promise<StarterContentExistingCounts> {
  const reqOpts = req ? { req: { ...req } } : {}
  const [coursesRes, classesRes, peopleRes] = await Promise.all([
    payload.count({
      collection: 'courses',
      overrideAccess: true,
      ...reqOpts,
    }),
    payload.count({
      collection: 'classes',
      overrideAccess: true,
      ...reqOpts,
    }),
    payload.count({
      collection: 'people',
      overrideAccess: true,
      ...reqOpts,
    }),
  ])

  return {
    courses: coursesRes.totalDocs,
    classes: classesRes.totalDocs,
    people: peopleRes.totalDocs,
  }
}

function buildAlreadyPopulatedMessage(counts: StarterContentExistingCounts): string {
  return `Đã có nội dung (${counts.courses} khóa học, ${counts.classes} lớp học, ${counts.people} giảng viên), không thể nạp lại nội dung khởi tạo.`
}

function formatAuditSummary(counts: StarterContentCounts, totalCreated: number): string {
  return (
    `Nạp nội dung khởi tạo thành công (${totalCreated} mục): ` +
    `${counts.courses} khóa học, ${counts.classes} lớp học, ${counts.people} giảng viên, ` +
    `${counts.locations} địa điểm, ${counts.projects} dự án, ${counts.studentStories} câu chuyện, ` +
    `${counts.posts} bài viết, ${counts.pages} trang tĩnh, ${counts.media} ảnh mẫu, ` +
    `${counts.slots} vị trí hiển thị, ${counts.placementItems} mục hiển thị.`
  )
}

function collectMediaFilenames(artifacts: readonly CreatedMediaArtifact[]): string[] {
  const filenames = new Set<string>()
  for (const artifact of artifacts) {
    if (typeof artifact.filename === 'string' && artifact.filename.trim().length > 0) {
      filenames.add(path.basename(artifact.filename.trim()))
    }
    if (artifact.sizes && typeof artifact.sizes === 'object') {
      for (const sizeEntry of Object.values(artifact.sizes)) {
        const sizeFilename = sizeEntry?.filename
        if (typeof sizeFilename === 'string' && sizeFilename.trim().length > 0) {
          filenames.add(path.basename(sizeFilename.trim()))
        }
      }
    }
  }
  return Array.from(filenames)
}

async function cleanupMediaFilesOnDisk(artifacts: readonly CreatedMediaArtifact[]): Promise<void> {
  const filenames = collectMediaFilenames(artifacts)
  if (filenames.length === 0) {
    return
  }
  const mediaRoot = path.resolve(resolveMediaDir())
  for (const filename of filenames) {
    const filePath = path.join(mediaRoot, filename)
    await fs.unlink(filePath).catch(() => {})
  }
}

async function cleanupCreatedRecordsBestEffort(
  payload: Payload,
  partial: Partial<StarterContentResult>,
): Promise<void> {
  const deleteOrder: Array<{
    collection:
      | 'placement-items'
      | 'slots'
      | 'pages'
      | 'posts'
      | 'student-stories'
      | 'projects'
      | 'classes'
      | 'courses'
      | 'terms'
      | 'vocabularies'
      | 'people'
      | 'locations'
      | 'media'
    ids: readonly number[] | undefined
  }> = [
    { collection: 'placement-items', ids: partial.placementItems?.ids },
    { collection: 'slots', ids: partial.slots?.ids },
    { collection: 'pages', ids: partial.pages?.ids },
    { collection: 'posts', ids: partial.posts?.ids },
    { collection: 'student-stories', ids: partial.studentStories?.ids },
    { collection: 'projects', ids: partial.projects?.ids },
    { collection: 'classes', ids: partial.classes?.ids },
    { collection: 'courses', ids: partial.courses?.ids },
    { collection: 'terms', ids: partial.terms?.ids },
    { collection: 'vocabularies', ids: partial.vocabularies?.ids },
    { collection: 'people', ids: partial.people?.ids },
    { collection: 'locations', ids: partial.locations?.ids },
    { collection: 'media', ids: partial.media?.ids },
  ]

  for (const entry of deleteOrder) {
    if (!entry.ids || entry.ids.length === 0) {
      continue
    }
    for (const id of [...entry.ids].reverse()) {
      await payload
        .delete({
          collection: entry.collection,
          id,
          overrideAccess: true,
          context: { disableRevalidate: true },
        })
        .catch(() => {})
    }
  }
}

function revalidateStarterContentCaches(): void {
  const entities = [
    'site-settings',
    'navigation',
    'slots',
    'placement-items',
    'courses',
    'classes',
    'locations',
    'people',
    'projects',
    'student-stories',
    'posts',
    'pages',
    'terms',
    'vocabularies',
    'media',
  ] as const

  for (const entity of entities) {
    revalidatePublicCache(entity)
  }
}

/**
 * Loads read-only state for the Admin `/admin/noi-dung-khoi-tao` view.
 */
export async function loadStarterContentPageState(
  payload: Payload,
): Promise<StarterContentPageState> {
  const [existingCounts, latestAuditRes] = await Promise.all([
    readExistingContentCounts(payload),
    payload
      .find({
        collection: 'system-audit-logs',
        where: { action: { equals: 'starter_content_seed' } },
        sort: '-at',
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      .catch(() => ({ docs: [] })),
  ])

  const previewCounts = getStarterContentDryRunCounts()
  const latestDoc = latestAuditRes.docs[0]
  const lastRun: StarterContentLastRunSummary | null =
    latestDoc && typeof latestDoc.at === 'string'
      ? {
          id: latestDoc.id,
          actorName: latestDoc.actorName,
          atUtc: latestDoc.at,
          atVn: formatVnDateTime(latestDoc.at),
          totalCreated: latestDoc.totalCreated,
          summary: latestDoc.summary,
        }
      : null

  return {
    isEmpty: isStarterContentDatabaseEmpty(existingCounts),
    existingCounts,
    previewCounts,
    totalPreviewCount: sumStarterContentCounts(previewCounts),
    lastRun,
  }
}

export interface ExecuteStarterContentOptions {
  actor: StarterContentActorUser | null | undefined
  dryRun?: boolean
  now?: Date
  /**
   * Optional internal hook executed inside the transaction right after seeding
   * and before committing — used strictly by integration tests to verify atomic
   * transaction rollback + orphan media file cleanup.
   */
  beforeCommit?: (result: StarterContentResult) => Promise<void> | void
}

export async function executeStarterContentSeed(
  payload: Payload,
  options: ExecuteStarterContentOptions,
): Promise<StarterContentRunResponse> {
  assertAdminStarterContentAccess(options.actor)

  const dryRun = options.dryRun === true
  const now = options.now ?? new Date()

  // Fast pre-check before starting any transaction
  const preCounts = await readExistingContentCounts(payload)
  if (!isStarterContentDatabaseEmpty(preCounts)) {
    throw new StarterContentError(
      'ALREADY_POPULATED',
      buildAlreadyPopulatedMessage(preCounts),
      409,
      preCounts,
    )
  }

  if (dryRun) {
    const plannedCounts = getStarterContentDryRunCounts()
    const totalPlanned = sumStarterContentCounts(plannedCounts)
    return {
      ok: true,
      dryRun: true,
      plannedCounts,
      totalPlanned,
      message: `Chế độ xem trước: dự kiến tạo ${totalPlanned} mục nội dung khởi tạo (không tạo tài khoản người dùng, phiếu đăng ký, nhật ký chăm sóc hay khoản thu).`,
    }
  }

  const actorName = resolveActorName(options.actor)
  const actorNumericId = toNumericId(options.actor.id)
  const nowUtc = toUtcIso(now)
  const nowVn = formatVnDateTime(now)
  const createdMediaArtifacts: CreatedMediaArtifact[] = []

  const supportsTransactions =
    typeof payload.db?.beginTransaction === 'function' &&
    typeof payload.db?.commitTransaction === 'function' &&
    typeof payload.db?.rollbackTransaction === 'function'

  let transactionID: string | number | null = null
  let committed = false
  let seedResult: StarterContentResult | undefined

  try {
    if (supportsTransactions) {
      const startedTx = await payload.db.beginTransaction()
      if (startedTx !== null && startedTx !== undefined) {
        transactionID = startedTx
      }
    }

    const txReq: Partial<PayloadRequest> | undefined =
      transactionID !== null ? { transactionID } : undefined

    // Serialize concurrent requests on PostgreSQL with a transaction-scoped advisory lock
    if (transactionID !== null) {
      const txDb = getTxDb(payload, transactionID)
      if (txDb) {
        await txDb.execute(sql`SELECT pg_advisory_xact_lock(${STARTER_CONTENT_ADVISORY_LOCK_KEY})`)
      }
    }

    // Re-check empty guard INSIDE the transaction after acquiring the advisory lock
    const lockedCounts = await readExistingContentCounts(payload, txReq)
    if (!isStarterContentDatabaseEmpty(lockedCounts)) {
      throw new StarterContentError(
        'ALREADY_POPULATED',
        buildAlreadyPopulatedMessage(lockedCounts),
        409,
        lockedCounts,
      )
    }

    seedResult = await seedStarterContent(payload, {
      now,
      req: txReq,
      disableRevalidate: true,
      onMediaCreated: (artifact) => {
        createdMediaArtifacts.push(artifact)
      },
    })

    if (options.beforeCommit) {
      await options.beforeCommit(seedResult)
    }

    const createdCounts = extractStarterContentCreatedCounts(seedResult)
    const totalCreated = sumStarterContentCounts(createdCounts)
    const summary = formatAuditSummary(createdCounts, totalCreated)

    const auditDoc = await payload.create({
      collection: 'system-audit-logs',
      data: {
        action: 'starter_content_seed',
        ...(actorNumericId !== null ? { actor: actorNumericId } : {}),
        actorName,
        at: nowUtc,
        totalCreated,
        summary,
        counts: createdCounts as unknown as Record<string, unknown>,
      },
      overrideAccess: true,
      ...(txReq ? { req: { ...txReq } } : {}),
    })

    if (transactionID !== null) {
      await payload.db.commitTransaction(transactionID)
      committed = true
    }

    // Structured non-sensitive audit log (strictly whitelisted fields — never env vars or secrets)
    payload.logger?.info({
      msg: '[starter-content] Completed starter content initialization',
      action: 'starter_content_seed',
      auditLogId: auditDoc.id,
      actorId: actorNumericId ?? String(options.actor.id),
      actorName,
      at: nowUtc,
      totalCreated,
      counts: createdCounts,
    })

    revalidateStarterContentCaches()

    return {
      ok: true,
      dryRun: false,
      createdCounts,
      totalCreated,
      auditLogId: auditDoc.id,
      actorName,
      executedAtUtc: nowUtc,
      executedAtVn: nowVn,
      message: summary,
    }
  } catch (err) {
    if (transactionID !== null && !committed) {
      await payload.db.rollbackTransaction(transactionID).catch(() => {})
    } else if (transactionID === null && seedResult) {
      await cleanupCreatedRecordsBestEffort(payload, seedResult)
    }

    // Always clean up media files written to disk during a failed/rolled-back attempt
    await cleanupMediaFilesOnDisk(createdMediaArtifacts)

    if (err instanceof StarterContentError) {
      throw err
    }

    payload.logger?.error({
      msg: '[starter-content] Failed to initialize starter content; rolled back',
      action: 'starter_content_seed',
      actorId: actorNumericId ?? String(options.actor.id),
      errorName: err instanceof Error ? err.name : 'UnknownError',
    })

    throw new StarterContentError(
      'SEED_FAILED',
      'Không thể nạp nội dung khởi tạo do lỗi xử lý dữ liệu. Hệ thống đã tự động hoàn tác, không để lại dữ liệu dở dang.',
      500,
    )
  }
}
