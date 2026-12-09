import { describe, expect, it } from 'vitest'

import {
  extractPlaywrightSummary,
  formatPlaywrightSummaryMarkdown,
  type PlaywrightJsonReport,
  stripAnsi,
} from '../e2e/helpers/flaky-summary'

describe('Playwright flaky test summary helper', () => {
  it('strips ANSI escape codes from error messages', () => {
    expect(stripAnsi('\u001b[31mError:\u001b[39m locator not found')).toBe(
      'Error: locator not found',
    )
  })

  it('counts passed, flaky, failed, and skipped tests across nested suites and extracts flaky details', () => {
    const report: PlaywrightJsonReport = {
      suites: [
        {
          title: 'tests/e2e/public-pages.spec.ts',
          file: 'tests/e2e/public-pages.spec.ts',
          suites: [
            {
              title: 'Public pages',
              file: 'tests/e2e/public-pages.spec.ts',
              specs: [
                {
                  title: 'renders homepage',
                  file: 'tests/e2e/public-pages.spec.ts',
                  line: 66,
                  tests: [
                    {
                      projectName: 'desktop',
                      status: 'expected',
                      results: [{ retry: 0, status: 'passed' }],
                    },
                  ],
                },
                {
                  title: 'renders draft preview',
                  file: 'tests/e2e/public-pages.spec.ts',
                  line: 323,
                  tests: [
                    {
                      projectName: 'desktop',
                      status: 'flaky',
                      results: [
                        {
                          retry: 0,
                          status: 'failed',
                          error: {
                            message:
                              '\u001b[31mError: expect(locator).toBeVisible() failed\u001b[39m\nLocator: [data-testid="draft-preview-banner"] | hidden',
                          },
                        },
                        { retry: 1, status: 'passed' },
                      ],
                    },
                    {
                      projectName: 'mobile',
                      status: 'unexpected',
                      results: [
                        { retry: 0, status: 'failed' },
                        { retry: 1, status: 'failed' },
                        { retry: 2, status: 'failed' },
                      ],
                    },
                  ],
                },
                {
                  title: 'skipped spec',
                  file: 'tests/e2e/public-pages.spec.ts',
                  line: 500,
                  tests: [
                    {
                      projectName: 'desktop',
                      status: 'skipped',
                      results: [{ retry: 0, status: 'skipped' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }

    const summary = extractPlaywrightSummary(report)
    expect(summary.total).toBe(4)
    expect(summary.passed).toBe(1)
    expect(summary.flaky).toBe(1)
    expect(summary.failed).toBe(1)
    expect(summary.skipped).toBe(1)
    expect(summary.flakyTests).toHaveLength(1)
    expect(summary.flakyTests[0]).toEqual({
      project: 'desktop',
      title: 'Public pages › renders draft preview',
      location: 'tests/e2e/public-pages.spec.ts:323',
      attempts: 2,
      retries: 1,
      firstError:
        'Error: expect(locator).toBeVisible() failed — Locator: [data-testid="draft-preview-banner"] | hidden',
    })

    const md = formatPlaywrightSummaryMarkdown(summary, 'Playwright E2E Summary (3 Shards)')
    expect(md).toContain('### Playwright E2E Summary (3 Shards)')
    expect(md).toContain('| 4 | 1 | 1 | 1 | 1 |')
    expect(md).toContain('#### Flaky Tests (1)')
    expect(md).toContain('`desktop`')
    expect(md).toContain('`tests/e2e/public-pages.spec.ts:323`')
    expect(md).toContain('\\| hidden')
  })

  it('reports zero flaky tests clearly when all tests pass on first try', () => {
    const report: PlaywrightJsonReport = {
      suites: [
        {
          title: 'tests/e2e/smoke.spec.ts',
          file: 'tests/e2e/smoke.spec.ts',
          specs: [
            {
              title: 'smoke check',
              line: 10,
              tests: [
                {
                  projectName: 'desktop',
                  status: 'expected',
                  results: [{ retry: 0, status: 'passed' }],
                },
              ],
            },
          ],
        },
      ],
    }

    const summary = extractPlaywrightSummary(report)
    expect(summary.flaky).toBe(0)
    expect(summary.passed).toBe(1)

    const md = formatPlaywrightSummaryMarkdown(summary)
    expect(md).toContain('No flaky tests detected')
    expect(md).not.toContain('#### Flaky Tests')
  })
})
