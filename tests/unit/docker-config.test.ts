import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')

function readText(relativePath: string): string {
  const fullPath = path.join(ROOT_DIR, relativePath)
  expect(fs.existsSync(fullPath), `Expected file to exist: ${relativePath}`).toBe(true)
  return fs.readFileSync(fullPath, 'utf8')
}

function getServiceBlock(composeYaml: string, serviceName: string): string {
  const lines = composeYaml.split(/\r?\n/)
  const startIndex = lines.findIndex((line) => line === `  ${serviceName}:`)
  expect(startIndex, `Expected service "${serviceName}" in compose file`).toBeGreaterThanOrEqual(0)

  const blockLines: string[] = []
  for (let i = startIndex; i < lines.length; i++) {
    const line = lines[i] ?? ''
    if (i > startIndex && (/^  [a-zA-Z0-9_-]+:/.test(line) || /^[a-zA-Z0-9_-]+:/.test(line))) {
      break
    }
    blockLines.push(line)
  }
  return blockLines.join('\n')
}

describe('E0-03 — Docker Compose (local + prod), Caddyfile, and standalone Dockerfile', () => {
  it('configures Next.js standalone output and keeps public directory available', () => {
    const nextConfig = readText('next.config.ts')
    expect(nextConfig).toMatch(/output:\s*['"]standalone['"]/)
    expect(fs.existsSync(path.join(ROOT_DIR, 'public'))).toBe(true)
  })

  it('defines a multi-stage standalone Dockerfile running as a non-root user', () => {
    const dockerfile = readText('Dockerfile')

    expect(dockerfile).toMatch(/FROM\s+node:\S+\s+AS\s+base/i)
    expect(dockerfile).toMatch(/FROM\s+base\s+AS\s+deps/i)
    expect(dockerfile).toMatch(/FROM\s+(?:base|deps)\s+AS\s+builder/i)
    expect(dockerfile).toMatch(/FROM\s+base\s+AS\s+runner/i)
    expect(dockerfile).toContain('.next/standalone')
    expect(dockerfile).toContain('.next/static')
    expect(dockerfile).toContain('adduser')
    expect(dockerfile).toMatch(/^\s*USER\s+(?!root\b)\S+/m)
    expect(dockerfile).toContain('EXPOSE 3000')
    expect(dockerfile).toContain('/api/health')
    expect(dockerfile).toContain('CMD ["node", "server.js"]')

    const dockerignore = readText('.dockerignore')
    expect(dockerignore).toContain('node_modules')
    expect(dockerignore).toContain('.next')
    expect(dockerignore).toContain('.env')
    expect(dockerignore).toContain('.git')
    expect(dockerignore).toContain('media')
  })

  it('defines local docker-compose.yml with PostgreSQL 16 db service', () => {
    const compose = readText('docker-compose.yml')
    const dbBlock = getServiceBlock(compose, 'db')

    expect(dbBlock).toMatch(/image:\s*postgres:16/)
    expect(dbBlock).toContain('5432:5432')
    expect(dbBlock).toContain('pgdata:/var/lib/postgresql/data')
    expect(dbBlock).toContain('pg_isready')
    expect(compose).toMatch(/^volumes:\s*$/m)
    expect(compose).toMatch(/^\s{2}pgdata:/m)
  })

  it('defines docker-compose.prod.yml matching 06-deployment-ops.md (app 1g, db 512m, caddy, log rotation)', () => {
    const prodCompose = readText('docker-compose.prod.yml')

    const appBlock = getServiceBlock(prodCompose, 'app')
    expect(appBlock).toMatch(/mem_limit:\s*1g\b/)
    expect(appBlock).toContain('media:/app/media')
    expect(appBlock).toContain('/api/health')
    expect(appBlock).not.toMatch(/^\s+ports:/m)

    const dbBlock = getServiceBlock(prodCompose, 'db')
    expect(dbBlock).toMatch(/image:\s*postgres:16/)
    expect(dbBlock).toMatch(/mem_limit:\s*512m\b/)
    expect(dbBlock).toContain('pgdata:/var/lib/postgresql/data')
    expect(dbBlock).not.toMatch(/^\s+ports:/m)

    const caddyBlock = getServiceBlock(prodCompose, 'caddy')
    expect(caddyBlock).toMatch(/image:\s*caddy:2/)
    expect(caddyBlock).toContain('443:443')
    expect(caddyBlock).toContain('80:80')
    expect(caddyBlock).toContain('caddy_data:/data')
    expect(caddyBlock).toContain('./Caddyfile:/etc/caddy/Caddyfile:ro')

    expect(prodCompose).toContain('driver: json-file')
    expect(prodCompose).toMatch(/max-size:\s*['"]?10m['"]?/)
    expect(prodCompose).toMatch(/max-file:\s*['"]?3['"]?/)

    expect(prodCompose).toMatch(/^\s{2}pgdata:/m)
    expect(prodCompose).toMatch(/^\s{2}media:/m)
    expect(prodCompose).toMatch(/^\s{2}caddy_data:/m)
  })

  it('defines Caddyfile with www 301 redirect, compression, and reverse proxy to app:3000', () => {
    const caddyfile = readText('Caddyfile')

    expect(caddyfile).toContain('www.bayacademy.com.vn')
    expect(caddyfile).toContain('permanent')
    expect(caddyfile).toContain('bayacademy.com.vn')
    expect(caddyfile).toContain('encode')
    expect(caddyfile).toContain('reverse_proxy app:3000')
  })
})
