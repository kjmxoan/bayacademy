import fs from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

function resolveChromePath() {
  const fromEnv = process.env.CHROME_PATH?.trim()
  if (fromEnv && fs.existsSync(fromEnv)) {
    return fromEnv
  }

  try {
    const playwright = require('@playwright/test')
    const executablePath = playwright?.chromium?.executablePath?.()
    if (typeof executablePath === 'string' && executablePath && fs.existsSync(executablePath)) {
      return executablePath
    }
  } catch {
    // Fall back to LHCI built-in Chrome discovery
  }

  return undefined
}

const port = process.env.LHCI_PORT?.trim() || '3000'
const baseUrl = (process.env.LHCI_BASE_URL?.trim() || `http://localhost:${port}`).replace(
  /\/+$/,
  '',
)
const skipServer = process.env.LHCI_SKIP_SERVER === '1'
const chromePath = resolveChromePath()

/** @type {import('@lhci/cli').LighthouseCiConfig} */
const config = {
  ci: {
    collect: {
      url: [`${baseUrl}/`, `${baseUrl}/courses/`, `${baseUrl}/courses/chung-chi-uav-hang-a/`],
      numberOfRuns: 3,
      ...(skipServer
        ? {}
        : {
            startServerCommand: `pnpm exec next start -p ${port}`,
            startServerReadyPattern: 'Ready in|started server|Local:',
            startServerReadyTimeout: 60000,
          }),
      ...(chromePath ? { chromePath } : {}),
      settings: {
        // Mobile preset with Chrome DevTools simulated slow-4G + 4x CPU throttling.
        // Using `devtools` instead of post-hoc Lantern `simulate` avoids the known localhost
        // race where unthrottled 0.1ms-RTT react-dom (71 KB) executes before Chrome's first
        // paint and gets falsely added to the SSR hero <img> LCP critical path.
        formFactor: 'mobile',
        throttlingMethod: 'devtools',
        chromeFlags: '--no-sandbox --disable-dev-shm-usage --headless=new',
      },
    },
    assert: {
      assertMatrix: [
        {
          matchingUrlPattern: '.*',
          aggregationMethod: 'median',
          assertions: {
            'categories:performance': ['error', { minScore: 0.85 }],
            'categories:accessibility': ['error', { minScore: 0.95 }],
            'categories:best-practices': ['error', { minScore: 0.95 }],
            'categories:seo': ['error', { minScore: 0.95 }],
            'largest-contentful-paint': ['error', { maxNumericValue: 2500 }],
            'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
            'total-blocking-time': ['error', { maxNumericValue: 300 }],
          },
        },
        {
          matchingUrlPattern: '.*',
          aggregationMethod: 'median',
          assertions: {
            'categories:performance': ['warn', { minScore: 0.9 }],
          },
        },
      ],
    },
    upload: {
      target: 'filesystem',
      outputDir: '.lighthouseci/report',
    },
  },
}

export default config
