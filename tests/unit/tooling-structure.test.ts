import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readJson<T>(relativePath: string): T {
  const raw = fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8')
  return JSON.parse(raw) as T
}

describe('E0-02 — ESLint, Prettier, Vitest, Playwright, and AGENTS.md directory layout', () => {
  it('creates all required source and test directories defined in AGENTS.md', () => {
    const requiredDirs = [
      'src/app/(site)',
      'src/app/(payload)',
      'src/collections',
      'src/globals',
      'src/domain/registration',
      'src/domain/placement',
      'src/domain/class',
      'src/access',
      'src/hooks',
      'src/blocks',
      'src/components',
      'src/lib',
      'src/migrations',
      'tests/unit',
      'tests/integration',
      'tests/e2e',
      'tests/factories',
    ]

    for (const dir of requiredDirs) {
      const fullPath = path.join(ROOT_DIR, dir)
      expect(fs.existsSync(fullPath), `Expected directory to exist: ${dir}`).toBe(true)
      expect(fs.statSync(fullPath).isDirectory(), `Expected path to be directory: ${dir}`).toBe(
        true,
      )
    }
  })

  it('configures Prettier rules, ignore file, and format scripts', () => {
    const prettierrcPath = path.join(ROOT_DIR, '.prettierrc.json')
    expect(fs.existsSync(prettierrcPath)).toBe(true)

    const prettierConfig = readJson<{
      singleQuote?: boolean
      semi?: boolean
      trailingComma?: string
      printWidth?: number
    }>('.prettierrc.json')

    expect(prettierConfig.singleQuote).toBe(true)
    expect(prettierConfig.semi).toBe(false)
    expect(prettierConfig.trailingComma).toBe('all')
    expect(prettierConfig.printWidth).toBe(100)

    const prettierIgnorePath = path.join(ROOT_DIR, '.prettierignore')
    expect(fs.existsSync(prettierIgnorePath)).toBe(true)
    const prettierIgnore = fs.readFileSync(prettierIgnorePath, 'utf8')
    expect(prettierIgnore).toContain('.next')
    expect(prettierIgnore).toContain('src/payload-types.ts')
    expect(prettierIgnore).toContain('pnpm-lock.yaml')

    const pkg = readJson<{ scripts?: Record<string, string> }>('package.json')
    expect(pkg.scripts?.format).toBeDefined()
    expect(pkg.scripts?.['format:check']).toBeDefined()
  })

  it('configures ESLint with Prettier compatibility and domain boundary rule', () => {
    const eslintConfigRaw = fs.readFileSync(path.join(ROOT_DIR, 'eslint.config.mjs'), 'utf8')
    expect(eslintConfigRaw).toContain('eslint-config-prettier')
    expect(eslintConfigRaw).toContain('@typescript-eslint/no-explicit-any')
    expect(eslintConfigRaw).toContain('src/domain/')
    expect(eslintConfigRaw).toContain('no-restricted-imports')
  })

  it('configures separate Vitest unit and integration test configs', async () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'vitest.config.ts'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT_DIR, 'vitest.integration.config.ts'))).toBe(true)

    const { default: unitConfig } = await import('../../vitest.config')
    const { default: integrationConfig } = await import('../../vitest.integration.config')

    expect(unitConfig.test?.include).toContain('tests/unit/**/*.test.{ts,tsx}')
    expect(integrationConfig.test?.include).toContain('tests/integration/**/*.test.ts')
    expect(integrationConfig.test?.fileParallelism).toBe(false)

    const pkg = readJson<{ scripts?: Record<string, string> }>('package.json')
    expect(pkg.scripts?.['test:unit']).toBeDefined()
    expect(pkg.scripts?.['test:integration']).toBeDefined()
    expect(pkg.scripts?.['test:e2e']).toBeDefined()
  })

  it('configures Playwright for both 375px mobile and 1280px desktop viewports', async () => {
    expect(fs.existsSync(path.join(ROOT_DIR, 'playwright.config.ts'))).toBe(true)
    expect(fs.existsSync(path.join(ROOT_DIR, 'tests/e2e/smoke.spec.ts'))).toBe(true)

    const { default: pwConfig } = await import('../../playwright.config')

    expect(pwConfig.testDir).toBe('./tests/e2e')
    const projectNames = (pwConfig.projects ?? []).map((p) => p.name)
    expect(projectNames).toContain('desktop')
    expect(projectNames).toContain('mobile')

    const desktopProject = pwConfig.projects?.find((p) => p.name === 'desktop')
    const mobileProject = pwConfig.projects?.find((p) => p.name === 'mobile')

    expect(desktopProject?.use?.viewport?.width).toBe(1280)
    expect(mobileProject?.use?.viewport?.width).toBe(375)
    expect(mobileProject?.use?.viewport?.height).toBe(812)
  })
})
