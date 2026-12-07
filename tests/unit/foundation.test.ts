import fs from 'node:fs'
import path from 'node:path'

import type { AccessArgs } from 'payload'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readJson<T>(relativePath: string): T {
  const raw = fs.readFileSync(path.join(ROOT_DIR, relativePath), 'utf8')
  return JSON.parse(raw) as T
}

describe('E0-01 — Project Foundation (Next.js + Payload 3 + PostgreSQL + TS strict + pnpm)', () => {
  it('configures package.json for pnpm, Next.js, Payload 3, and PostgreSQL', () => {
    const pkg = readJson<{
      packageManager?: string
      dependencies?: Record<string, string>
      scripts?: Record<string, string>
      engines?: Record<string, string>
    }>('package.json')

    expect(pkg.packageManager).toMatch(/^pnpm@/)
    expect(pkg.engines?.pnpm).toBeDefined()
    expect(pkg.dependencies?.next).toBeDefined()
    expect(pkg.dependencies?.payload).toMatch(/^3\./)
    expect(pkg.dependencies?.['@payloadcms/next']).toMatch(/^3\./)
    expect(pkg.dependencies?.['@payloadcms/db-postgres']).toMatch(/^3\./)
    expect(pkg.dependencies?.['@payloadcms/richtext-lexical']).toMatch(/^3\./)

    expect(pkg.scripts?.dev).toBeDefined()
    expect(pkg.scripts?.build).toBeDefined()
    expect(pkg.scripts?.lint).toBeDefined()
    expect(pkg.scripts?.typecheck).toBeDefined()
    expect(pkg.scripts?.test).toBeDefined()
    expect(pkg.scripts?.['generate:types']).toBeDefined()
    expect(pkg.scripts?.['generate:importmap']).toBeDefined()
  })

  it('enforces TypeScript strict mode and noUncheckedIndexedAccess in tsconfig.json', () => {
    const tsconfigPath = path.join(ROOT_DIR, 'tsconfig.json')
    expect(fs.existsSync(tsconfigPath)).toBe(true)

    const tsconfig = readJson<{
      compilerOptions?: {
        strict?: boolean
        noUncheckedIndexedAccess?: boolean
        noEmit?: boolean
        paths?: Record<string, string[]>
      }
    }>('tsconfig.json')

    expect(tsconfig.compilerOptions?.strict).toBe(true)
    expect(tsconfig.compilerOptions?.noUncheckedIndexedAccess).toBe(true)
    expect(tsconfig.compilerOptions?.noEmit).toBe(true)
    expect(tsconfig.compilerOptions?.paths?.['@/*']).toEqual(['./src/*'])
    expect(tsconfig.compilerOptions?.paths?.['@payload-config']).toEqual([
      './src/payload.config.ts',
    ])
  })

  it('provides .env.example matching docs and ignores .env in .gitignore', () => {
    const envExamplePath = path.join(ROOT_DIR, '.env.example')
    expect(fs.existsSync(envExamplePath)).toBe(true)

    const envExample = fs.readFileSync(envExamplePath, 'utf8')
    expect(envExample).toContain('DATABASE_URI=')
    expect(envExample).toContain('PAYLOAD_SECRET=')
    expect(envExample).toContain('NEXT_PUBLIC_SITE_URL=')
    expect(envExample).toContain('TZ=UTC')

    const gitignorePath = path.join(ROOT_DIR, '.gitignore')
    expect(fs.existsSync(gitignorePath)).toBe(true)
    const gitignoreLines = fs
      .readFileSync(gitignorePath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
    expect(gitignoreLines).toContain('.env')
  })

  it('configures Payload 3 with postgresAdapter, lexicalEditor, and base collections', async () => {
    const { default: configPromise } = await import('@/payload.config')
    const resolvedConfig = await configPromise

    expect(resolvedConfig.db.name).toBe('postgres')
    expect(resolvedConfig.admin.user).toBe('users')
    expect(resolvedConfig.typescript.outputFile).toMatch(/payload-types\.ts$/)

    const collectionSlugs = resolvedConfig.collections.map((c) => c.slug)
    expect(collectionSlugs).toContain('users')
    expect(collectionSlugs).toContain('media')
  })

  it('enforces explicit access control and secure auth defaults on Users collection', async () => {
    const { Users } = await import('@/collections/Users')

    expect(Users.slug).toBe('users')
    expect(typeof Users.auth).toBe('object')
    if (typeof Users.auth === 'object' && Users.auth !== null) {
      expect(Users.auth.maxLoginAttempts).toBeGreaterThan(0)
      expect(Users.auth.lockTime).toBeGreaterThan(0)
      expect(Users.auth.cookies?.sameSite).toBe('Lax')
    }

    expect(Users.access?.read).toBeTypeOf('function')
    expect(Users.access?.create).toBeTypeOf('function')
    expect(Users.access?.update).toBeTypeOf('function')
    expect(Users.access?.delete).toBeTypeOf('function')

    const anonReq = { req: { user: null } } as unknown as AccessArgs
    const authedReq = {
      req: { user: { id: 1, email: 'admin@bayacademy.com.vn', roles: ['admin'], active: true } },
    } as unknown as AccessArgs

    expect(await Users.access?.read?.(anonReq)).toBe(false)
    expect(await Users.access?.create?.(anonReq)).toBe(false)
    expect(await Users.access?.update?.(anonReq)).toBe(false)
    expect(await Users.access?.delete?.(anonReq)).toBe(false)

    expect(await Users.access?.read?.(authedReq)).toBe(true)
    expect(await Users.access?.create?.(authedReq)).toBe(true)
    expect(await Users.access?.update?.(authedReq)).toBe(true)
    expect(await Users.access?.delete?.(authedReq)).toBe(true)
  })

  it('enforces explicit access control and required alt field on Media collection', async () => {
    const { Media } = await import('@/collections/Media')

    expect(Media.slug).toBe('media')
    expect(Media.upload).toBeTruthy()

    const altField = Media.fields.find((f) => 'name' in f && f.name === 'alt')
    expect(altField).toBeDefined()
    expect(altField && 'required' in altField ? altField.required : false).toBe(true)

    const anonReq = { req: { user: null } } as unknown as AccessArgs
    const authedReq = {
      req: { user: { id: 1, email: 'admin@bayacademy.com.vn', roles: ['admin'], active: true } },
    } as unknown as AccessArgs

    expect(await Media.access?.read?.(anonReq)).toBe(true)
    expect(await Media.access?.create?.(anonReq)).toBe(false)
    expect(await Media.access?.update?.(anonReq)).toBe(false)
    expect(await Media.access?.delete?.(anonReq)).toBe(false)

    expect(await Media.access?.create?.(authedReq)).toBe(true)
    expect(await Media.access?.update?.(authedReq)).toBe(true)
    expect(await Media.access?.delete?.(authedReq)).toBe(true)
  })
})
