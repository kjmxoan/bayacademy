import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export interface PlaywrightJsonError {
  message?: string
}

export interface PlaywrightJsonResult {
  retry?: number
  status?: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted' | string
  duration?: number
  error?: PlaywrightJsonError
  errors?: PlaywrightJsonError[]
}

export interface PlaywrightJsonTest {
  projectName?: string
  status?: 'expected' | 'unexpected' | 'flaky' | 'skipped' | string
  results?: PlaywrightJsonResult[]
}

export interface PlaywrightJsonSpec {
  title: string
  ok?: boolean
  file?: string
  line?: number
  column?: number
  tests?: PlaywrightJsonTest[]
}

export interface PlaywrightJsonSuite {
  title?: string
  file?: string
  suites?: PlaywrightJsonSuite[]
  specs?: PlaywrightJsonSpec[]
}

export interface PlaywrightJsonReport {
  suites?: PlaywrightJsonSuite[]
  stats?: {
    expected?: number
    skipped?: number
    unexpected?: number
    flaky?: number
    duration?: number
  }
}

export interface FlakyTestEntry {
  project: string
  title: string
  location: string
  attempts: number
  retries: number
  firstError: string
}

export interface PlaywrightSummaryData {
  total: number
  passed: number
  flaky: number
  failed: number
  skipped: number
  flakyTests: FlakyTestEntry[]
}

const ANSI_ESCAPE_REGEX = /\u001b\[[0-9;]*[a-zA-Z]/g

export function stripAnsi(input: string): string {
  return input.replace(ANSI_ESCAPE_REGEX, '')
}

function escapeMarkdownCell(input: string): string {
  return input.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim()
}

function extractFirstFailureSnippet(results: PlaywrightJsonResult[]): string {
  const failedAttempt = results.find(
    (attempt) =>
      attempt.status === 'failed' ||
      attempt.status === 'timedOut' ||
      attempt.status === 'interrupted',
  )
  const rawMessage =
    failedAttempt?.error?.message ??
    failedAttempt?.errors?.find((err) => Boolean(err.message))?.message ??
    ''
  const clean = stripAnsi(rawMessage)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' — ')

  if (!clean) {
    return 'Passed after retry'
  }
  return clean.length > 180 ? `${clean.slice(0, 177)}...` : clean
}

function isFlakyTest(test: PlaywrightJsonTest): boolean {
  if (test.status === 'flaky') {
    return true
  }
  const results = test.results ?? []
  if (results.length < 2) {
    return false
  }
  const finalStatus = results[results.length - 1]?.status
  const hadPriorFailure = results
    .slice(0, -1)
    .some(
      (attempt) =>
        attempt.status === 'failed' ||
        attempt.status === 'timedOut' ||
        attempt.status === 'interrupted',
    )
  return finalStatus === 'passed' && hadPriorFailure
}

function walkSuites(
  suites: PlaywrightJsonSuite[],
  parentTitles: string[],
  inheritedFile: string | undefined,
  summary: PlaywrightSummaryData,
): void {
  for (const suite of suites) {
    const currentFile = suite.file || inheritedFile
    const nextTitles =
      suite.title && suite.title !== currentFile ? [...parentTitles, suite.title] : parentTitles

    for (const spec of suite.specs ?? []) {
      const specFile = spec.file || currentFile || 'unknown'
      const location = spec.line ? `${specFile}:${spec.line}` : specFile
      const fullTitle = [...nextTitles, spec.title].filter(Boolean).join(' › ')

      for (const test of spec.tests ?? []) {
        summary.total += 1
        const results = test.results ?? []
        const flaky = isFlakyTest(test)

        if (flaky) {
          summary.flaky += 1
          summary.flakyTests.push({
            project: test.projectName || 'default',
            title: fullTitle || spec.title,
            location,
            attempts: results.length || 2,
            retries: Math.max(1, (results.length || 2) - 1),
            firstError: extractFirstFailureSnippet(results),
          })
        } else if (test.status === 'expected') {
          summary.passed += 1
        } else if (test.status === 'skipped') {
          summary.skipped += 1
        } else {
          summary.failed += 1
        }
      }
    }

    if (suite.suites && suite.suites.length > 0) {
      walkSuites(suite.suites, nextTitles, currentFile, summary)
    }
  }
}

export function extractPlaywrightSummary(report: PlaywrightJsonReport): PlaywrightSummaryData {
  const summary: PlaywrightSummaryData = {
    total: 0,
    passed: 0,
    flaky: 0,
    failed: 0,
    skipped: 0,
    flakyTests: [],
  }

  walkSuites(report.suites ?? [], [], undefined, summary)
  return summary
}

export function formatPlaywrightSummaryMarkdown(
  summary: PlaywrightSummaryData,
  title = 'Playwright E2E Summary',
): string {
  const lines: string[] = [
    `### ${title}`,
    '',
    `| Total | Passed | Flaky | Failed | Skipped |`,
    `| ---: | ---: | ---: | ---: | ---: |`,
    `| ${summary.total} | ${summary.passed} | ${summary.flaky} | ${summary.failed} | ${summary.skipped} |`,
    '',
  ]

  if (summary.flakyTests.length === 0) {
    lines.push('No flaky tests detected (all passing tests succeeded on the first attempt).')
  } else {
    lines.push(`#### Flaky Tests (${summary.flakyTests.length})`)
    lines.push('')
    lines.push('| Project | Test | Location | Retries | First failure |')
    lines.push('| --- | --- | --- | ---: | --- |')
    for (const item of summary.flakyTests) {
      lines.push(
        `| \`${escapeMarkdownCell(item.project)}\` | ${escapeMarkdownCell(item.title)} | \`${escapeMarkdownCell(item.location)}\` | ${item.retries} | ${escapeMarkdownCell(item.firstError)} |`,
      )
    }
  }

  return `${lines.join('\n')}\n`
}

function parseCliArgs(argv: string[]): {
  reportPath: string
  title: string
  onlyIfFlaky: boolean
} {
  let reportPath = ''
  let title = 'Playwright E2E Summary'
  let onlyIfFlaky = false

  for (const arg of argv) {
    if (arg.startsWith('--title=')) {
      title = arg.slice('--title='.length) || title
    } else if (arg === '--only-if-flaky') {
      onlyIfFlaky = true
    } else if (!arg.startsWith('--') && !reportPath) {
      reportPath = arg
    }
  }

  if (!reportPath) {
    throw new Error(
      'Usage: tsx tests/e2e/helpers/flaky-summary.ts <report.json> [--title=...] [--only-if-flaky]',
    )
  }

  return { reportPath, title, onlyIfFlaky }
}

function runCli(): void {
  const { reportPath, title, onlyIfFlaky } = parseCliArgs(process.argv.slice(2))
  const resolved = path.resolve(process.cwd(), reportPath)
  const raw = fs.readFileSync(resolved, 'utf8')
  const parsed = JSON.parse(raw) as PlaywrightJsonReport
  const summary = extractPlaywrightSummary(parsed)

  if (onlyIfFlaky && summary.flakyTests.length === 0) {
    console.log(
      `[flaky-summary] ${title}: 0 flaky tests (${summary.passed}/${summary.total} passed).`,
    )
    return
  }

  const markdown = formatPlaywrightSummaryMarkdown(summary, title)
  const summaryFile = process.env.GITHUB_STEP_SUMMARY?.trim()
  if (summaryFile) {
    fs.appendFileSync(summaryFile, `\n${markdown}`, 'utf8')
  }
  console.log(markdown)
}

const isEntryPoint =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isEntryPoint) {
  runCli()
}
