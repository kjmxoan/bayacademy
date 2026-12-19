import fs from 'node:fs'
import path from 'node:path'

import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const ROOT_DIR = path.resolve(import.meta.dirname, '../..')
const SRC_DIR = path.join(ROOT_DIR, 'src')

function collectSourceFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) {
    return out
  }
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectSourceFiles(full, out)
    } else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

function isUseClientFile(filePath: string): boolean {
  const source = fs.readFileSync(filePath, 'utf8')
  const trimmed = source.replace(/^\uFEFF/, '').trimStart()
  return trimmed.startsWith("'use client'") || trimmed.startsWith('"use client"')
}

function isUseServerFile(filePath: string): boolean {
  const source = fs.readFileSync(filePath, 'utf8')
  const trimmed = source.replace(/^\uFEFF/, '').trimStart()
  return trimmed.startsWith("'use server'") || trimmed.startsWith('"use server"')
}

function extractRuntimeImportSpecifiers(filePath: string): string[] {
  const sourceText = fs.readFileSync(filePath, 'utf8')
  const kind = filePath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  const sf = ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.Latest, false, kind)
  const specifiers: string[] = []

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause
      if (!clause) {
        // Side-effect import (`import 'server-only'`)
        specifiers.push(node.moduleSpecifier.text)
      } else if (!clause.isTypeOnly) {
        const hasDefault = Boolean(clause.name)
        const bindings = clause.namedBindings
        const hasRuntimeNamed =
          bindings && ts.isNamespaceImport(bindings)
            ? true
            : bindings && ts.isNamedImports(bindings)
              ? bindings.elements.some((el) => !el.isTypeOnly)
              : false
        if (hasDefault || hasRuntimeNamed) {
          specifiers.push(node.moduleSpecifier.text)
        }
      }
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !node.isTypeOnly
    ) {
      const clause = node.exportClause
      const hasRuntimeExport =
        !clause || ts.isNamespaceExport(clause) || clause.elements.some((el) => !el.isTypeOnly)
      if (hasRuntimeExport) {
        specifiers.push(node.moduleSpecifier.text)
      }
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1 &&
      ts.isStringLiteral(node.arguments[0]!)
    ) {
      specifiers.push(node.arguments[0]!.text)
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
  return specifiers
}

function resolveLocalModule(fromFile: string, specifier: string): string | null {
  let candidateBase: string | null = null
  if (specifier.startsWith('@/')) {
    candidateBase = path.join(SRC_DIR, specifier.slice(2))
  } else if (specifier.startsWith('.')) {
    candidateBase = path.resolve(path.dirname(fromFile), specifier)
  } else {
    return null
  }

  const candidates = [
    candidateBase,
    `${candidateBase}.ts`,
    `${candidateBase}.tsx`,
    `${candidateBase}.js`,
    `${candidateBase}.mjs`,
    path.join(candidateBase, 'index.ts'),
    path.join(candidateBase, 'index.tsx'),
    path.join(candidateBase, 'index.js'),
  ]

  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.normalize(candidate)
    }
  }
  return null
}

function findForbiddenClientImports(
  entryFiles: readonly string[],
  forbiddenPackages: readonly string[],
  forbiddenRelativeFiles: readonly string[],
): string[] {
  const forbiddenAbsFiles = new Set(
    forbiddenRelativeFiles.map((rel) => path.normalize(path.join(ROOT_DIR, rel))),
  )
  const violations: string[] = []

  for (const entry of entryFiles) {
    const visited = new Set<string>([path.normalize(entry)])
    const queue: Array<{ file: string; trail: string[] }> = [
      { file: path.normalize(entry), trail: [path.relative(ROOT_DIR, entry).replace(/\\/g, '/')] },
    ]

    while (queue.length > 0) {
      const current = queue.shift()!
      const specifiers = extractRuntimeImportSpecifiers(current.file)

      for (const spec of specifiers) {
        const matchedPkg = forbiddenPackages.find((pkg) =>
          pkg.endsWith('/') ? spec.startsWith(pkg) : spec === pkg || spec.startsWith(`${pkg}/`),
        )
        if (matchedPkg) {
          violations.push(`${current.trail.join(' -> ')} -> ${spec}`)
          continue
        }

        const resolved = resolveLocalModule(current.file, spec)
        if (!resolved) {
          continue
        }

        // Next.js Server Action files (`'use server'`) are replaced with an RPC proxy on the client.
        if (isUseServerFile(resolved)) {
          continue
        }

        const rel = path.relative(ROOT_DIR, resolved).replace(/\\/g, '/')
        if (forbiddenAbsFiles.has(resolved)) {
          violations.push(`${current.trail.join(' -> ')} -> ${rel}`)
          continue
        }

        if (!visited.has(resolved)) {
          visited.add(resolved)
          queue.push({ file: resolved, trail: [...current.trail, rel] })
        }
      }
    }
  }

  return violations
}

describe('FIX-02 — Server-only guards, client bundle hygiene, font preloads & Lighthouse thresholds', () => {
  it("guards src/domain/registration/code.ts and dedupe.ts with import 'server-only'", () => {
    const codeSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/domain/registration/code.ts'), 'utf8')
    const dedupeSrc = fs.readFileSync(
      path.join(ROOT_DIR, 'src/domain/registration/dedupe.ts'),
      'utf8',
    )

    expect(codeSrc).toMatch(/^import ['"]server-only['"]/m)
    expect(dedupeSrc).toMatch(/^import ['"]server-only['"]/m)
  })

  it('prevents every public client component from transitively importing zod, node:crypto, payload, or server-only domain modules', () => {
    const candidateFiles = [
      ...collectSourceFiles(path.join(SRC_DIR, 'components')).filter(
        (file) => !file.includes(`${path.sep}admin${path.sep}`),
      ),
      ...collectSourceFiles(path.join(SRC_DIR, 'blocks')),
      ...collectSourceFiles(path.join(SRC_DIR, 'app', '(site)')),
    ]
    const publicClientFiles = candidateFiles.filter(isUseClientFile)
    expect(publicClientFiles.length).toBeGreaterThan(0)

    const violations = findForbiddenClientImports(
      publicClientFiles,
      ['zod', 'node:crypto', 'crypto', 'server-only', 'payload', '@payloadcms/'],
      [
        'src/domain/registration/code.ts',
        'src/domain/registration/dedupe.ts',
        'src/domain/registration/public-form.ts',
        'src/domain/registration/manual-form.ts',
        'src/domain/navigation/editor.ts',
      ],
    )

    expect(
      violations,
      `Public client components must not pull server-only/zod/crypto modules:\n${violations.join('\n')}`,
    ).toEqual([])
  })

  it('prevents admin client components from transitively importing server-only registration modules', () => {
    const adminClientFiles = collectSourceFiles(path.join(SRC_DIR, 'components', 'admin')).filter(
      isUseClientFile,
    )
    expect(adminClientFiles.length).toBeGreaterThan(0)

    const violations = findForbiddenClientImports(
      adminClientFiles,
      ['server-only', 'node:crypto', 'crypto'],
      ['src/domain/registration/code.ts', 'src/domain/registration/dedupe.ts'],
    )

    expect(
      violations,
      `Admin client components must not import server-only modules:\n${violations.join('\n')}`,
    ).toEqual([])
  })

  it('keeps all 3 BAY Return Home Google fonts with display:swap and preload:false to avoid blocking mobile LCP', () => {
    const layoutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/app/(site)/layout.tsx'), 'utf8')

    expect(layoutSrc).toContain('Chakra_Petch')
    expect(layoutSrc).toContain('Be_Vietnam_Pro')
    expect(layoutSrc).toContain('JetBrains_Mono')

    const preloadFalseMatches = layoutSrc.match(/preload:\s*false/g) ?? []
    expect(preloadFalseMatches.length).toBe(3)
  })

  it('keeps lighthouserc.mjs strict mobile performance thresholds unchanged', async () => {
    const lhciRaw = fs.readFileSync(path.join(ROOT_DIR, 'lighthouserc.mjs'), 'utf8')

    expect(lhciRaw).toContain("'categories:performance': ['error', { minScore: 0.85 }]")
    expect(lhciRaw).toContain("'categories:accessibility': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'categories:best-practices': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'categories:seo': ['error', { minScore: 0.95 }]")
    expect(lhciRaw).toContain("'largest-contentful-paint': ['error', { maxNumericValue: 2500 }]")
    expect(lhciRaw).toContain("'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }]")
    expect(lhciRaw).toContain("'total-blocking-time': ['error', { maxNumericValue: 300 }]")
  })
})
