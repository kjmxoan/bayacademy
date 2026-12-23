import { defineConfig, devices } from '@playwright/test'
import 'dotenv/config'

// Ensure child tsx/payload helpers (e.g. e2e-editor.ts) resolve `server-only` identically to Next.js RSC.
if (!process.env.NODE_OPTIONS?.includes('--conditions=react-server')) {
  process.env.NODE_OPTIONS = [process.env.NODE_OPTIONS?.trim(), '--conditions=react-server']
    .filter(Boolean)
    .join(' ')
}

const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3000'

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  timeout: 30_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['github'], ['blob']] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 375, height: 812 },
      },
    },
  ],
  webServer: {
    command: process.env.CI ? 'pnpm start' : 'pnpm dev',
    url: `${baseURL}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      E2E_GOOGLE_OAUTH_MOCK: '1',
    },
  },
})
