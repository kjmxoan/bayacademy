import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  detectProjectFavicon,
  evaluateLaunchReadiness,
  parseSystemStatus,
} from '@/lib/system-status'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readText(relativePath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8')
}

describe('E8-04 — Launch readiness evaluator, delta-restart schema, scripts, workflow, and checklist docs', () => {
  it('marks all 6 Launch Readiness checks as ok when production config, real data, >=2 admins, settings, legal pages, and OG/favicon are ready', () => {
    const result = evaluateLaunchReadiness({
      env: { SITE_ENV: 'production' },
      siteSettings: {
        seo: { defaultOgImage: 42 },
        contact: {
          hotline: '0909 123 456',
          email: 'lienhe@bayacademy.com.vn',
          zaloUrl: 'https://zalo.me/bayacademy',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '10203040506070',
          accountName: 'CONG TY BAY ACADEMY',
        },
      },
      input: {
        sampleCounts: {
          testUsers: 0,
          sampleCourses: 0,
          sampleInstructors: 0,
          sampleRegistrations: 0,
        },
        activeAdminCount: 2,
        privacyPolicyPublished: true,
        privacyPolicyHasDraftBanner: false,
        termsPublished: true,
        hasDefaultOgImage: true,
        hasFavicon: true,
      },
    })

    expect(result.isReady).toBe(true)
    expect(result.passedCount).toBe(6)
    expect(result.totalCount).toBe(6)
    expect(result.items.map((item) => item.id)).toEqual([
      'site_env',
      'sample_data',
      'admin_accounts',
      'site_settings_ready',
      'legal_pages',
      'og_and_favicon',
    ])
    for (const item of result.items) {
      expect(item.status).toBe('ok')
      expect(item.guidance.length).toBeGreaterThan(5)
    }

    // Never expose bank account number or raw secrets
    const serialized = JSON.stringify(result)
    expect(serialized).not.toContain('10203040506070')
  })

  it('flags staging SITE_ENV, sample/seed data counts, single admin (<2), missing settings, draft/missing legal pages, and missing OG/favicon cleanly', () => {
    const result = evaluateLaunchReadiness({
      env: { SITE_ENV: 'staging' },
      siteSettings: {
        seo: { defaultOgImage: null },
        contact: {
          hotline: '0909 123 456',
          email: '',
          zaloUrl: '',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '998877665544',
          accountName: '',
        },
      },
      input: {
        sampleCounts: {
          testUsers: 2,
          sampleCourses: 8,
          sampleInstructors: 4,
          sampleRegistrations: 5,
        },
        activeAdminCount: 1,
        privacyPolicyPublished: true,
        privacyPolicyHasDraftBanner: true,
        termsPublished: false,
        hasDefaultOgImage: false,
        hasFavicon: true,
      },
    })

    expect(result.isReady).toBe(false)
    expect(result.passedCount).toBe(0)
    expect(result.totalCount).toBe(6)

    const byId = new Map(result.items.map((i) => [i.id, i]))
    expect(byId.get('site_env')?.status).toBe('warn')
    expect(byId.get('sample_data')?.status).toBe('warn')
    expect(byId.get('sample_data')?.summary).toContain('2 tài khoản .test')
    expect(byId.get('sample_data')?.summary).toContain('8 khóa học mẫu')
    expect(byId.get('sample_data')?.summary).toContain('4 giảng viên mẫu')
    expect(byId.get('sample_data')?.summary).toContain('5 phiếu đăng ký thử')

    expect(byId.get('admin_accounts')?.status).toBe('warn')
    expect(byId.get('admin_accounts')?.summary).toContain('1 tài khoản')
    expect(byId.get('admin_accounts')?.guidance).toContain('ít nhất 2')

    expect(byId.get('site_settings_ready')?.status).toBe('warn')
    expect(byId.get('site_settings_ready')?.summary).toContain('Zalo')
    expect(byId.get('site_settings_ready')?.summary).toContain('Email')
    expect(byId.get('site_settings_ready')?.summary).toContain('Tên chủ tài khoản')

    expect(byId.get('legal_pages')?.status).toBe('warn')
    expect(byId.get('legal_pages')?.summary).toContain('Điều khoản sử dụng')

    expect(byId.get('og_and_favicon')?.status).toBe('warn')
    expect(byId.get('og_and_favicon')?.summary).toContain('OG Image')

    expect(JSON.stringify(result)).not.toContain('998877665544')
  })

  it('flags zero active admins as error and warns when both legal pages are published but privacy policy still has [Bản mẫu]', () => {
    const result = evaluateLaunchReadiness({
      env: { SITE_ENV: 'production' },
      siteSettings: null,
      input: {
        sampleCounts: {
          testUsers: 0,
          sampleCourses: 0,
          sampleInstructors: 0,
          sampleRegistrations: 0,
        },
        activeAdminCount: 0,
        privacyPolicyPublished: true,
        privacyPolicyHasDraftBanner: true,
        termsPublished: true,
        hasDefaultOgImage: true,
        hasFavicon: true,
      },
    })

    const byId = new Map(result.items.map((i) => [i.id, i]))
    expect(byId.get('admin_accounts')?.status).toBe('error')
    expect(byId.get('legal_pages')?.status).toBe('warn')
    expect(byId.get('legal_pages')?.summary).toContain('[Bản mẫu]')
  })

  it('detects project favicon (src/app/icon.svg) and parses system-status.json with optional restartDelta', () => {
    expect(detectProjectFavicon(ROOT_DIR)).toBe(true)

    const withDelta = parseSystemStatus(
      JSON.stringify({
        schemaVersion: 1,
        checkedAt: '2026-12-10T06:00:00Z',
        overallStatus: 'ok',
        checks: {
          apiHealth: {
            status: 'ok',
            httpStatus: 200,
            db: 'ok',
            sha: 'abc1234',
            latencyMs: 12,
            message: 'OK',
          },
          containers: {
            status: 'ok',
            app: { status: 'running', restarts: 10, restartDelta: 0, health: 'healthy' },
            db: { status: 'running', restarts: 0, restartDelta: 0, health: 'healthy' },
            caddy: { status: 'running', restarts: 0, restartDelta: 0, health: 'none' },
            message: 'OK',
          },
          disk: {
            status: 'ok',
            usedPercent: 30,
            usedGb: 18,
            totalGb: 60,
            availGb: 42,
            message: 'OK',
          },
          memory: {
            status: 'ok',
            ramUsedPercent: 45,
            ramUsedMb: 900,
            ramTotalMb: 2000,
            swapUsedPercent: 2,
            swapUsedMb: 40,
            swapTotalMb: 2048,
            message: 'OK',
          },
          backup: {
            status: 'ok',
            lastStatus: 'success',
            ageHours: 3.0,
            lastSuccessAt: '2026-12-10T03:00:00Z',
            message: 'OK',
          },
          originCert: {
            status: 'ok',
            daysRemaining: 4000,
            expiresAt: '2037-11-22T00:00:00Z',
            message: 'OK',
          },
        },
      }),
    )

    expect(withDelta).not.toBeNull()
    expect(withDelta?.checks.containers.app.restarts).toBe(10)
    expect(withDelta?.checks.containers.app.restartDelta).toBe(0)
  })

  it('provides Unix-LF preflight.sh, smoke.sh, smoke.yml (no secrets), CI/deploy wiring, and launch checklist docs', () => {
    for (const scriptPath of [
      'deploy/preflight.sh',
      'deploy/smoke.sh',
      'deploy/healthwatch.sh',
      'tests/scripts/test-preflight.sh',
      'tests/scripts/test-smoke.sh',
      'tests/scripts/test-healthwatch.sh',
    ]) {
      const content = readText(scriptPath)
      expect(content.startsWith('#!/usr/bin/env bash\n'), `${scriptPath} shebang`).toBe(true)
      expect(content.includes('\r'), `${scriptPath} Unix LF`).toBe(false)
      expect(content, `${scriptPath} strict mode`).toContain('set -euo pipefail')
    }

    const smokeWorkflow = readText('.github/workflows/smoke.yml')
    expect(smokeWorkflow).toContain('name: Smoke production')
    expect(smokeWorkflow).toContain('workflow_dispatch:')
    expect(smokeWorkflow).not.toContain('secrets.')
    expect(smokeWorkflow).toContain('deploy/smoke.sh')

    const deployWorkflow = readText('.github/workflows/deploy.yml')
    expect(deployWorkflow).toContain('deploy/preflight.sh')

    const ciWorkflow = readText('.github/workflows/ci.yml')
    expect(ciWorkflow).toContain('tests/scripts/test-preflight.sh')
    expect(ciWorkflow).toContain('tests/scripts/test-smoke.sh')

    const hwScript = readText('deploy/healthwatch.sh')
    expect(hwScript).toContain('restart_prev:')
    expect(hwScript).toContain('compute_restart_delta')

    const checklistDoc = readText('docs/07-launch-checklist.md')
    expect(checklistDoc).toContain('T-7')
    expect(checklistDoc).toContain('T-1')
    expect(checklistDoc).toContain('T+1')
    expect(checklistDoc).toContain('Bộ Công Thương')
    expect(checklistDoc).toContain('preflight.sh --launch')
    expect(checklistDoc).toContain('smoke.sh')
    expect(checklistDoc).toContain('--expect-indexing')
    expect(checklistDoc).toContain('Google Search Console')
    expect(checklistDoc).toContain('GHCR')
    expect(checklistDoc).toContain('GHCR_TOKEN')
    expect(checklistDoc).toContain('private')

    const opsDoc = readText('docs/06-deployment-ops.md')
    expect(opsDoc).toContain('07-launch-checklist.md')
  })
})
