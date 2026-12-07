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
    expect(dockerignore).toContain('certs')
    expect(dockerignore).toContain('*.pem')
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
    expect(caddyBlock).toContain('./certs:/etc/caddy/certs:ro')

    expect(prodCompose).toContain('driver: json-file')
    expect(prodCompose).toMatch(/max-size:\s*['"]?10m['"]?/)
    expect(prodCompose).toMatch(/max-file:\s*['"]?3['"]?/)

    expect(prodCompose).toMatch(/^\s{2}pgdata:/m)
    expect(prodCompose).toMatch(/^\s{2}media:/m)
    expect(prodCompose).toMatch(/^\s{2}caddy_data:/m)
  })

  it('defines Caddyfile with Cloudflare Origin TLS, trusted_proxies (IPv4+IPv6), CF-Connecting-IP, www redirect, and reverse proxy', () => {
    const caddyfile = readText('Caddyfile')

    expect(caddyfile).toContain('www.bayacademy.com.vn')
    expect(caddyfile).toContain('permanent')
    expect(caddyfile).toContain('bayacademy.com.vn')
    expect(caddyfile).toContain('encode')
    expect(caddyfile).toContain('reverse_proxy app:3000')

    // Cloudflare Origin Certificate configured in both site blocks
    const tlsDirective = 'tls /etc/caddy/certs/origin.pem /etc/caddy/certs/origin-key.pem'
    const tlsMatches = caddyfile.match(
      new RegExp(tlsDirective.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
    )
    expect(tlsMatches?.length).toBeGreaterThanOrEqual(2)

    // Trusted Cloudflare IPv4 + IPv6 proxy ranges and real client IP header
    expect(caddyfile).toContain('trusted_proxies static')
    expect(caddyfile).toContain('client_ip_headers CF-Connecting-IP')

    const expectedCloudflareCidrs = [
      // IPv4 (https://www.cloudflare.com/ips-v4)
      '173.245.48.0/20',
      '103.21.244.0/22',
      '103.22.200.0/22',
      '103.31.4.0/22',
      '141.101.64.0/18',
      '108.162.192.0/18',
      '190.93.240.0/20',
      '188.114.96.0/20',
      '197.234.240.0/22',
      '198.41.128.0/17',
      '162.158.0.0/15',
      '104.16.0.0/13',
      '104.24.0.0/14',
      '172.64.0.0/13',
      '131.0.72.0/22',
      // IPv6 (https://www.cloudflare.com/ips-v6)
      '2400:cb00::/32',
      '2606:4700::/32',
      '2803:f800::/32',
      '2405:b500::/32',
      '2405:8100::/32',
      '2a06:98c0::/29',
      '2c0f:f248::/32',
    ]
    for (const cidr of expectedCloudflareCidrs) {
      expect(caddyfile, `Expected Cloudflare CIDR ${cidr} in Caddyfile`).toContain(cidr)
    }

    // Never commit private certificate files
    const gitignore = readText('.gitignore')
    expect(gitignore).toMatch(/^\s*certs\/\s*$/m)
    expect(gitignore).toMatch(/^\s*\*\.pem\s*$/m)
  })
})
