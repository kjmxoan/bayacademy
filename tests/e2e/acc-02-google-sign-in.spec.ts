import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import path from 'node:path'

import { expect, type Page, test } from '@playwright/test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'

interface StaffAccount {
  id: number
  email: string
  password: string
}

interface MockGoogleIdentity {
  sub: string
  email: string
  name: string | null
  emailVerified: boolean
}

interface MockAuthCodeRecord extends MockGoogleIdentity {
  nonce: string
  codeChallenge: string
  redirectUri: string
}

const TSX_BIN = path.resolve(
  process.cwd(),
  process.platform === 'win32' ? 'node_modules/.bin/tsx.cmd' : 'node_modules/.bin/tsx',
)
const EDITOR_HELPER = path.resolve(process.cwd(), 'tests/e2e/helpers/e2e-editor.ts')
const SCREENSHOT_DIR = path.resolve(process.cwd(), 'docs/screenshots/acc-02')
const SHOULD_CAPTURE = process.env.CAPTURE_ACC02_SCREENSHOTS === '1'

const MOCK_CLIENT_ID = 'e2e-acc02-client-id.apps.googleusercontent.com'
const MOCK_CLIENT_SECRET = 'e2e-acc02-client-secret-value'

function runHelper(args: string[]): string {
  return execFileSync(TSX_BIN, [EDITOR_HELPER, ...args], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  }).trim()
}

function parseHelperJson<T>(output: string): T {
  const marker = 'E2E_EDITOR_JSON:'
  const line = output
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith(marker))
  if (!line) {
    throw new Error(`Missing ${marker} in helper output: ${output}`)
  }
  return JSON.parse(line.slice(marker.length)) as T
}

async function allocateFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        server.close(() => reject(new Error('Unable to allocate TCP port')))
        return
      }
      const { port } = address
      server.close((err) => (err ? reject(err) : resolve(port)))
    })
  })
}

function cloneNextBuildForIsolatedServer(destDirName: string): string {
  const srcRoot = path.resolve(process.cwd(), '.next')
  const destRoot = path.resolve(process.cwd(), destDirName)
  fs.rmSync(destRoot, { recursive: true, force: true })
  fs.mkdirSync(destRoot, { recursive: true })

  const excludedTopLevel = new Set(['cache', 'standalone', 'dev', 'types', 'diagnostics', 'trace'])
  for (const entry of fs.readdirSync(srcRoot, { withFileTypes: true })) {
    if (excludedTopLevel.has(entry.name)) {
      continue
    }
    const srcPath = path.join(srcRoot, entry.name)
    const destPath = path.join(destRoot, entry.name)
    if (entry.name === 'node_modules' || entry.name === 'static') {
      fs.symlinkSync(srcPath, destPath, process.platform === 'win32' ? 'junction' : 'dir')
      continue
    }
    fs.cpSync(srcPath, destPath, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (srcItem) => {
        const rel = path.relative(srcRoot, srcItem).split(path.sep).join('/')
        return !(rel === 'server/route-cache' || rel.startsWith('server/route-cache/'))
      },
    })
  }

  const requiredFilesPath = path.join(destRoot, 'required-server-files.json')
  if (fs.existsSync(requiredFilesPath)) {
    const parsed = JSON.parse(fs.readFileSync(requiredFilesPath, 'utf8')) as {
      config?: { distDir?: string }
    }
    if (parsed.config) {
      parsed.config.distDir = destDirName
      fs.writeFileSync(requiredFilesPath, JSON.stringify(parsed))
    }
  }
  return destRoot
}

async function waitForHealth(baseUrl: string, timeoutMs = 60_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError = 'no response'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`)
      if (res.status === 200) {
        return
      }
      lastError = `HTTP ${res.status}`
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
    }
    await new Promise((resolve) => setTimeout(resolve, 350))
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health (${lastError})`)
}

async function startMockGoogleOAuthServer(): Promise<{
  port: number
  tokenUrl: string
  jwksUrl: string
  registerCode: (code: string, record: MockAuthCodeRecord) => void
  close: () => Promise<void>
}> {
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  jwk.kid = 'e2e-google-key-1'
  jwk.alg = 'RS256'
  jwk.use = 'sig'

  const codes = new Map<string, MockAuthCodeRecord>()

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1')

    if (req.method === 'GET' && reqUrl.pathname === '/jwks') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ keys: [jwk] }))
      return
    }

    if (req.method === 'POST' && reqUrl.pathname === '/token') {
      const chunks: Buffer[] = []
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
      }
      const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'))
      const code = form.get('code') ?? ''
      const clientId = form.get('client_id') ?? ''
      const clientSecret = form.get('client_secret') ?? ''
      const codeVerifier = form.get('code_verifier') ?? ''
      const grantType = form.get('grant_type') ?? ''
      const redirectUri = form.get('redirect_uri') ?? ''

      const record = codes.get(code)
      codes.delete(code)

      const computedChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url')

      if (
        !record ||
        grantType !== 'authorization_code' ||
        clientId !== MOCK_CLIENT_ID ||
        clientSecret !== MOCK_CLIENT_SECRET ||
        redirectUri !== record.redirectUri ||
        computedChallenge !== record.codeChallenge
      ) {
        res.writeHead(400, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ error: 'invalid_grant' }))
        return
      }

      const nowSec = Math.floor(Date.now() / 1000)
      const idToken = await new SignJWT({
        iss: 'https://accounts.google.com',
        aud: MOCK_CLIENT_ID,
        sub: record.sub,
        email: record.email,
        email_verified: record.emailVerified,
        ...(record.name ? { name: record.name } : {}),
        nonce: record.nonce,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'e2e-google-key-1', typ: 'JWT' })
        .setIssuedAt(nowSec - 5)
        .setExpirationTime(nowSec + 300)
        .sign(privateKey)

      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(
        JSON.stringify({
          id_token: idToken,
          access_token: 'mock-unused-access-token',
          token_type: 'Bearer',
          expires_in: 3600,
        }),
      )
      return
    }

    res.writeHead(404)
    res.end('Not found')
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const addr = server.address()
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind mock Google OAuth server')
  }

  return {
    port: addr.port,
    tokenUrl: `http://127.0.0.1:${addr.port}/token`,
    jwksUrl: `http://127.0.0.1:${addr.port}/jwks`,
    registerCode: (code, record) => {
      codes.set(code, record)
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve())
      }),
  }
}

async function interceptGoogleAuthorize(
  page: Page,
  registerCode: (code: string, record: MockAuthCodeRecord) => void,
  options: {
    identity?: MockGoogleIdentity
    overrideState?: string
    oauthError?: string
  },
): Promise<void> {
  await page.route('**/api/student-auth/google/start**', async (route) => {
    const startRes = await route.fetch({ maxRedirects: 0 })
    expect(startRes.status()).toBe(302)

    const location = startRes.headers()['location'] ?? ''
    const authUrl = new URL(location)
    expect(authUrl.origin).toBe('https://accounts.google.com')
    expect(authUrl.pathname).toBe('/o/oauth2/v2/auth')

    const redirectUri = authUrl.searchParams.get('redirect_uri') ?? ''
    const state = authUrl.searchParams.get('state') ?? ''
    const nonce = authUrl.searchParams.get('nonce') ?? ''
    const codeChallenge = authUrl.searchParams.get('code_challenge') ?? ''
    const codeChallengeMethod = authUrl.searchParams.get('code_challenge_method') ?? ''
    const scope = authUrl.searchParams.get('scope') ?? ''
    const prompt = authUrl.searchParams.get('prompt') ?? ''

    expect(codeChallengeMethod).toBe('S256')
    expect(scope).toBe('openid email profile')
    expect(prompt).toBe('select_account')

    const callbackUrl = new URL(redirectUri)
    callbackUrl.searchParams.set('state', options.overrideState ?? state)

    if (options.oauthError) {
      callbackUrl.searchParams.set('error', options.oauthError)
    } else if (options.identity) {
      const code = `mock-code-${crypto.randomBytes(12).toString('hex')}`
      registerCode(code, {
        ...options.identity,
        nonce,
        codeChallenge,
        redirectUri,
      })
      callbackUrl.searchParams.set('code', code)
    }

    const setCookieHeader = startRes.headers()['set-cookie']
    await route.fulfill({
      status: 302,
      headers: {
        ...(setCookieHeader ? { 'set-cookie': setCookieHeader } : {}),
        location: callbackUrl.toString(),
      },
    })
  })
}

test.describe('ACC-02 — Google Sign-In OAuth PKCE, linking, takeover protection & UI', () => {
  test('hides Google button when disabled/missing env, verifies full mocked OAuth flows, anti-takeover session/password wipe, invalid state, external next guard, and captures screenshots', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === 'mobile',
      'Explicit 1440px and 390px viewports are verified in a single deterministic run',
    )
    test.setTimeout(180_000)

    const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    const newStudentEmail = `e2e.acc02.new.${unique}@example.com`
    const verifiedEmail = `e2e.acc02.verified.${unique}@example.com`
    const takeoverEmail = `e2e.acc02.takeover.${unique}@example.com`
    const nextGuardEmail = `e2e.acc02.next.${unique}@example.com`
    const createdEmails = [newStudentEmail, verifiedEmail, takeoverEmail, nextGuardEmail]

    const admin = parseHelperJson<StaffAccount>(runHelper(['create-role', 'admin']))
    let adminToken = ''
    let originalSiteSettings: Record<string, unknown> | null = null

    let mockGoogle: Awaited<ReturnType<typeof startMockGoogleOAuthServer>> | null = null
    let oauthAppChild: ChildProcess | null = null
    let oauthDistAbsPath: string | null = null

    try {
      const loginRes = await request.post('/api/users/login', {
        data: { email: admin.email, password: admin.password },
      })
      expect(loginRes.ok()).toBe(true)
      adminToken = ((await loginRes.json()) as { token?: string }).token ?? ''
      expect(adminToken).toBeTruthy()
      const authHeaders = { Authorization: `JWT ${adminToken}` }

      const settingsRes = await request.get('/api/globals/site-settings?depth=0', {
        headers: authHeaders,
      })
      expect(settingsRes.ok()).toBe(true)
      originalSiteSettings = (await settingsRes.json()) as Record<string, unknown>
      const origFeatures =
        (originalSiteSettings.features as Record<string, unknown> | undefined) ?? {}

      const setFeaturesOnServer = async (
        targetBaseUrl: string,
        features: { accounts: boolean; googleLogin: boolean },
      ) => {
        const res = await fetch(`${targetBaseUrl}/api/globals/site-settings`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `JWT ${adminToken}`,
          },
          body: JSON.stringify({
            features: {
              ...origFeatures,
              store: origFeatures.store === true,
              onlinePayment: origFeatures.onlinePayment === true,
              accounts: features.accounts,
              googleLogin: features.googleLogin,
            },
          }),
        })
        expect(res.ok).toBe(true)
      }

      if (SHOULD_CAPTURE) {
        fs.mkdirSync(SCREENSHOT_DIR, { recursive: true })
      }

      // ------------------------------------------------------------------
      // PART A: Primary server (missing GOOGLE_OAUTH_CLIENT_ID/SECRET env)
      // - Button hidden when toggle OFF or when env missing
      // - Admin shows missing-env warning next to googleLogin checkbox
      // ------------------------------------------------------------------
      await setFeaturesOnServer(baseURL!, { accounts: true, googleLogin: false })

      const primaryCtx = await browser.newContext({
        baseURL,
        viewport: { width: 1440, height: 900 },
      })
      try {
        const primaryPage = await primaryCtx.newPage()
        await primaryPage.goto('/login/', { waitUntil: 'networkidle' })
        await expect(primaryPage.getByTestId('google-auth-btn')).toHaveCount(0)

        // Enable toggle on server WITHOUT env vars -> button STILL hidden on /login/ & /register/
        await setFeaturesOnServer(baseURL!, { accounts: true, googleLogin: true })
        await primaryPage.goto('/login/', { waitUntil: 'networkidle' })
        await expect(primaryPage.getByTestId('google-auth-btn')).toHaveCount(0)
        await primaryPage.goto('/register/', { waitUntil: 'networkidle' })
        await expect(primaryPage.getByTestId('google-auth-btn')).toHaveCount(0)

        // Admin Site Settings > Vận hành shows checkbox & missing-env warning
        const adminCookieLogin = await primaryCtx.request.post('/api/users/login', {
          data: { email: admin.email, password: admin.password },
        })
        expect(adminCookieLogin.ok()).toBe(true)

        await primaryPage.goto('/admin/globals/site-settings', { waitUntil: 'networkidle' })
        const opsTab = primaryPage.getByRole('button', { name: 'Vận hành' })
        await expect(opsTab).toBeVisible({ timeout: 20_000 })
        await opsTab.click()

        const googleWarning = primaryPage.getByTestId('site-settings-google-oauth-warning')
        await expect(googleWarning).toBeVisible({ timeout: 15_000 })
        await expect(googleWarning).toContainText(
          'Chưa cấu hình GOOGLE_OAUTH_CLIENT_ID/SECRET trên server',
        )
        await expect(primaryPage.getByText('Cho phép đăng nhập bằng Google')).toBeVisible()

        if (SHOULD_CAPTURE) {
          await googleWarning.scrollIntoViewIfNeeded()
          await primaryPage.waitForTimeout(200)
          await primaryPage.screenshot({
            path: path.join(SCREENSHOT_DIR, 'admin-google-toggle.png'),
            fullPage: false,
          })
        }
      } finally {
        await primaryCtx.close().catch(() => {})
      }

      // ------------------------------------------------------------------
      // PART B: Start mock Google token+JWKS server + isolated Next.js server with Google env
      // ------------------------------------------------------------------
      mockGoogle = await startMockGoogleOAuthServer()
      const oauthPort = await allocateFreePort()
      const oauthBaseUrl = `http://127.0.0.1:${oauthPort}`
      const distDirName = `.next-e2e-acc02-${process.pid}-${Date.now()}`
      const hasProdBuild = fs.existsSync(path.resolve(process.cwd(), '.next', 'BUILD_ID'))
      const nextBin = path.resolve(process.cwd(), 'node_modules/next/dist/bin/next')

      if (hasProdBuild) {
        oauthDistAbsPath = cloneNextBuildForIsolatedServer(distDirName)
      } else {
        oauthDistAbsPath = path.resolve(process.cwd(), distDirName)
      }

      const childArgs = hasProdBuild
        ? [nextBin, 'start', '-H', '127.0.0.1', '-p', String(oauthPort)]
        : [nextBin, 'dev', '-H', '127.0.0.1', '-p', String(oauthPort)]

      oauthAppChild = spawn(process.execPath, childArgs, {
        cwd: process.cwd(),
        env: {
          ...process.env,
          NODE_ENV: hasProdBuild ? 'production' : 'development',
          SITE_ENV: 'local',
          E2E_GOOGLE_OAUTH_MOCK: '1',
          NEXT_PUBLIC_SITE_URL: oauthBaseUrl,
          NEXT_DIST_DIR: distDirName,
          GOOGLE_OAUTH_CLIENT_ID: MOCK_CLIENT_ID,
          GOOGLE_OAUTH_CLIENT_SECRET: MOCK_CLIENT_SECRET,
          GOOGLE_OAUTH_TOKEN_URL_OVERRIDE: mockGoogle.tokenUrl,
          GOOGLE_OAUTH_JWKS_URL_OVERRIDE: mockGoogle.jwksUrl,
        },
        stdio: 'ignore',
      })

      await waitForHealth(oauthBaseUrl)

      // 1. Toggle OFF hides Google button even when env IS configured
      await setFeaturesOnServer(oauthBaseUrl, { accounts: true, googleLogin: false })
      const ctxToggleCheck = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.10' },
      })
      try {
        const page = await ctxToggleCheck.newPage()
        await page.goto('/login/', { waitUntil: 'networkidle' })
        await expect(page.getByTestId('google-auth-btn')).toHaveCount(0)

        // Enable toggle -> Google button appears on /login/ (1440) and /register/ (390)
        await setFeaturesOnServer(oauthBaseUrl, { accounts: true, googleLogin: true })
        await page.goto('/login/', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        const googleLoginBtn = page.getByTestId('google-auth-btn')
        await expect(googleLoginBtn).toBeVisible()
        await expect(googleLoginBtn).toContainText('Tiếp tục với Google')
        const btnBox = await googleLoginBtn.boundingBox()
        expect(btnBox && Math.round(btnBox.height)).toBeGreaterThanOrEqual(44)
        await expect(page.getByText('hoặc dùng email')).toBeVisible()

        if (SHOULD_CAPTURE) {
          await page.waitForTimeout(150)
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'login-google-1440.png'),
            fullPage: false,
          })
        }

        // Register page @ 390px
        await page.setViewportSize({ width: 390, height: 844 })
        await page.goto('/register/', { waitUntil: 'networkidle' })
        await page.evaluate(() => document.fonts.ready)
        await expect(page.getByTestId('google-auth-btn')).toBeVisible()
        await expect(page.getByTestId('google-register-legal')).toContainText(
          'Bằng việc tiếp tục với Google, bạn đồng ý với Điều khoản sử dụng và Chính sách bảo mật',
        )

        if (SHOULD_CAPTURE) {
          await page.waitForTimeout(150)
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'register-google-390.png'),
            fullPage: false,
          })
        }
      } finally {
        await ctxToggleCheck.close().catch(() => {})
      }

      // 2. New student Google signup -> /account/, header avatar, "Đã liên kết Google", no password form
      const ctxNew = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.11' },
      })
      try {
        const page = await ctxNew.newPage()
        await interceptGoogleAuthorize(page, mockGoogle.registerCode, {
          identity: {
            sub: `google-sub-new-${unique}`,
            email: newStudentEmail,
            name: 'Nguyễn Minh Khôi',
            emailVerified: true,
          },
        })

        await page.goto('/login/', { waitUntil: 'networkidle' })
        await page.getByTestId('google-auth-btn').click()

        await expect(page).toHaveURL(/\/account\/?$/, { timeout: 20_000 })
        await page.evaluate(() => document.fonts.ready)
        await expect(page.getByTestId('account-display-name')).toHaveText('Nguyễn Minh Khôi')
        await expect(page.getByTestId('account-google-linked-badge')).toHaveText(
          'Đã liên kết Google',
        )
        await expect(page.getByTestId('account-password-form')).toHaveCount(0)
        await expect(page.getByTestId('account-google-no-password')).toContainText(
          'Bạn đăng nhập bằng Google nên không cần mật khẩu.',
        )

        // Header shows 28px avatar with initial "K"
        const headerTrigger = page.getByTestId('header-account-menu-trigger')
        await expect(headerTrigger).toBeVisible({ timeout: 15_000 })
        await expect(headerTrigger.getByTestId('header-account-avatar')).toHaveText('K')

        if (SHOULD_CAPTURE) {
          await page.waitForTimeout(150)
          await page.screenshot({
            path: path.join(SCREENSHOT_DIR, 'account-google-linked-1440.png'),
            fullPage: true,
          })
        }
      } finally {
        await ctxNew.close().catch(() => {})
      }

      // 3. Linking with existing verified email account -> keeps authProvider='password' & old password
      const ctxVerifiedPrep = await browser.newContext({
        baseURL: oauthBaseUrl,
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.12' },
      })
      const ctxVerifiedGoogle = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.13' },
      })
      try {
        const regRes = await ctxVerifiedPrep.request.post('/api/student-auth/register', {
          data: {
            fullName: 'Trần Hữu Nghĩa',
            email: verifiedEmail,
            phone: `094${String(Date.now()).slice(-7)}`,
            password: 'VerifiedPass123',
            confirmPassword: 'VerifiedPass123',
            consentConfirmed: true,
          },
        })
        expect(regRes.ok()).toBe(true)
        const regJson = (await regRes.json()) as { student?: { id?: number } }
        const verifiedStudentId = regJson.student?.id
        expect(verifiedStudentId).toBeTruthy()

        // Mark student emailVerified=true via Admin API
        const patchVerified = await fetch(`${oauthBaseUrl}/api/students/${verifiedStudentId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `JWT ${adminToken}`,
          },
          body: JSON.stringify({ emailVerified: true }),
        })
        expect(patchVerified.ok).toBe(true)

        const gPage = await ctxVerifiedGoogle.newPage()
        await interceptGoogleAuthorize(gPage, mockGoogle.registerCode, {
          identity: {
            sub: `google-sub-verified-${unique}`,
            email: verifiedEmail,
            name: 'Trần Hữu Nghĩa',
            emailVerified: true,
          },
        })

        await gPage.goto('/login/', { waitUntil: 'networkidle' })
        await gPage.getByTestId('google-auth-btn').click()
        await expect(gPage).toHaveURL(/\/account\/?$/, { timeout: 20_000 })
        await expect(gPage.getByTestId('account-google-linked-badge')).toBeVisible()
        await expect(gPage.getByTestId('account-password-form')).toBeVisible()
        await expect(gPage.getByTestId('account-google-security-notice')).toHaveCount(0)

        // Old password still works
        const oldPwdLogin = await ctxVerifiedPrep.request.post('/api/student-auth/login', {
          data: { email: verifiedEmail, password: 'VerifiedPass123' },
        })
        expect(oldPwdLogin.ok()).toBe(true)
      } finally {
        await ctxVerifiedPrep.close().catch(() => {})
        await ctxVerifiedGoogle.close().catch(() => {})
      }

      // 4. Account takeover prevention: Browser A registers email+password (unverified),
      //    Browser B signs in with Google -> Browser A cookie rejected by /me & old password rejected by /login
      const ctxBrowserA = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.14' },
      })
      const ctxBrowserB = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.15' },
      })
      try {
        const regA = await ctxBrowserA.request.post('/api/student-auth/register', {
          data: {
            fullName: 'Người Chiếm Tài Khoản',
            email: takeoverEmail,
            phone: `095${String(Date.now()).slice(-7)}`,
            password: 'AttackerPass123',
            confirmPassword: 'AttackerPass123',
            consentConfirmed: true,
          },
        })
        expect(regA.ok()).toBe(true)

        // Confirm Browser A currently has a valid session
        const meABefore = await ctxBrowserA.request.get('/api/student-auth/me')
        expect(meABefore.ok()).toBe(true)
        const meABeforeJson = (await meABefore.json()) as { student?: { email?: string } | null }
        expect(meABeforeJson.student?.email).toBe(takeoverEmail.toLowerCase())

        // Browser B logs in with Google for the same email
        const pageB = await ctxBrowserB.newPage()
        await interceptGoogleAuthorize(pageB, mockGoogle.registerCode, {
          identity: {
            sub: `google-sub-takeover-${unique}`,
            email: takeoverEmail,
            name: 'Chủ Email Thật',
            emailVerified: true,
          },
        })
        await pageB.goto('/login/', { waitUntil: 'networkidle' })
        await pageB.getByTestId('google-auth-btn').click()
        await expect(pageB).toHaveURL(/\/account\/?$/, { timeout: 20_000 })

        // One-time security notice appears on first visit to /account/
        await expect(pageB.getByTestId('account-google-security-notice')).toHaveText(
          'Tài khoản đã được xác minh qua Google. Mật khẩu cũ đã bị vô hiệu hóa vì lý do bảo mật.',
        )
        await expect(pageB.getByTestId('account-google-linked-badge')).toBeVisible()
        await expect(pageB.getByTestId('account-password-form')).toHaveCount(0)

        // Reload -> one-time security notice is cleared!
        await pageB.reload({ waitUntil: 'networkidle' })
        await expect(pageB.getByTestId('account-google-security-notice')).toHaveCount(0)

        // Browser A's cookie MUST now be rejected by /api/student-auth/me
        const meAAfter = await ctxBrowserA.request.get('/api/student-auth/me')
        expect(meAAfter.ok()).toBe(true)
        const meAAfterJson = (await meAAfter.json()) as { student?: unknown }
        expect(meAAfterJson.student).toBeNull()

        // Browser A's old password MUST now be rejected by /api/student-auth/login
        const loginAAfter = await ctxBrowserA.request.post('/api/student-auth/login', {
          data: { email: takeoverEmail, password: 'AttackerPass123' },
        })
        expect(loginAAfter.status()).toBe(401)
      } finally {
        await ctxBrowserA.close().catch(() => {})
        await ctxBrowserB.close().catch(() => {})
      }

      // 5. Wrong state -> /login/?google=error with role="alert"
      // 6. Cancelled -> /login/?google=cancelled with role="alert"
      const ctxErrors = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.16' },
      })
      try {
        const errPage = await ctxErrors.newPage()
        await interceptGoogleAuthorize(errPage, mockGoogle.registerCode, {
          overrideState: 'tampered-invalid-state',
          identity: {
            sub: `google-sub-unused-${unique}`,
            email: `unused.${unique}@example.com`,
            name: 'Unused',
            emailVerified: true,
          },
        })
        await errPage.goto('/login/', { waitUntil: 'networkidle' })
        await errPage.getByTestId('google-auth-btn').click()
        await expect(errPage).toHaveURL(/\/login\/\?google=error/, { timeout: 15_000 })
        await expect(errPage.getByTestId('google-auth-alert')).toHaveAttribute('role', 'alert')

        // Cancelled flow
        await errPage.unroute('**/api/student-auth/google/start**')
        await interceptGoogleAuthorize(errPage, mockGoogle.registerCode, {
          oauthError: 'access_denied',
        })
        await errPage.getByTestId('google-auth-btn').click()
        await expect(errPage).toHaveURL(/\/login\/\?google=cancelled/, { timeout: 15_000 })
        await expect(errPage.getByTestId('google-auth-alert')).toContainText(
          'Bạn đã hủy đăng nhập bằng Google.',
        )
      } finally {
        await ctxErrors.close().catch(() => {})
      }

      // 7. External next (?next=https://evil.example/phish) is ignored -> redirects to /account/
      const ctxNextGuard = await browser.newContext({
        baseURL: oauthBaseUrl,
        viewport: { width: 1440, height: 900 },
        extraHTTPHeaders: { 'x-forwarded-for': '203.0.113.17' },
      })
      try {
        const nextPage = await ctxNextGuard.newPage()
        await interceptGoogleAuthorize(nextPage, mockGoogle.registerCode, {
          identity: {
            sub: `google-sub-next-${unique}`,
            email: nextGuardEmail,
            name: 'Lê Bảo Ngọc',
            emailVerified: true,
          },
        })
        await nextPage.goto('/api/student-auth/google/start?next=https://evil.example/phish', {
          waitUntil: 'networkidle',
        })
        await expect(nextPage).toHaveURL(
          new RegExp(`^${oauthBaseUrl.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/account/?$`),
          {
            timeout: 20_000,
          },
        )
      } finally {
        await ctxNextGuard.close().catch(() => {})
      }
    } finally {
      if (oauthAppChild && !oauthAppChild.killed) {
        oauthAppChild.kill('SIGTERM')
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            oauthAppChild?.kill('SIGKILL')
            resolve()
          }, 5_000)
          oauthAppChild?.once('exit', () => {
            clearTimeout(timer)
            resolve()
          })
        })
      }
      if (oauthDistAbsPath) {
        fs.rmSync(oauthDistAbsPath, { recursive: true, force: true })
      }
      if (mockGoogle) {
        await mockGoogle.close().catch(() => {})
      }
      if (adminToken && originalSiteSettings) {
        await request
          .post('/api/globals/site-settings', {
            headers: { Authorization: `JWT ${adminToken}` },
            data: {
              features: originalSiteSettings.features ?? {
                store: false,
                accounts: false,
                googleLogin: false,
                onlinePayment: false,
              },
            },
          })
          .catch(() => {})
      }
      for (const email of createdEmails) {
        runHelper(['delete-student', email])
      }
      if (admin?.id) {
        runHelper(['delete', String(admin.id)])
      }
    }
  })
})
