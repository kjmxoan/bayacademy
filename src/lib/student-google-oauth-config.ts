export const GOOGLE_OAUTH_MISSING_ENV_WARNING =
  'Chưa cấu hình GOOGLE_OAUTH_CLIENT_ID/SECRET trên server'

export interface GoogleLoginFeatureSettingsInput {
  features?: {
    accounts?: boolean | null
    googleLogin?: boolean | null
  } | null
}

/**
 * Returns true only when BOTH server-only Google OAuth credentials are configured.
 * Never reads `NEXT_PUBLIC_*` variables.
 */
export function hasGoogleOAuthEnv(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.GOOGLE_OAUTH_CLIENT_ID?.trim() && env.GOOGLE_OAUTH_CLIENT_SECRET?.trim())
}

/**
 * Returns true when all 3 conditions hold:
 * 1. `features.accounts` is enabled in Site Settings
 * 2. `features.googleLogin` is enabled in Site Settings
 * 3. Both `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` are set on the server
 */
export function isGoogleLoginAvailable(
  settings: GoogleLoginFeatureSettingsInput | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  return (
    settings?.features?.accounts === true &&
    settings?.features?.googleLogin === true &&
    hasGoogleOAuthEnv(env)
  )
}
