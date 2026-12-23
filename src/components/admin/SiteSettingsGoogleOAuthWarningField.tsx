import React from 'react'

import {
  GOOGLE_OAUTH_MISSING_ENV_WARNING,
  hasGoogleOAuthEnv,
} from '@/lib/student-google-oauth-config'

/**
 * ACC-02: Server-rendered non-blocking amber warning displayed next to the
 * `features.googleLogin` checkbox in SiteSettings whenever `GOOGLE_OAUTH_CLIENT_ID`
 * or `GOOGLE_OAUTH_CLIENT_SECRET` is missing on the server.
 * Never exposes secret values to the client bundle.
 */
export function SiteSettingsGoogleOAuthWarningField() {
  if (hasGoogleOAuthEnv()) {
    return null
  }

  return (
    <div
      role="status"
      className="bay-bank-warning-box"
      data-testid="site-settings-google-oauth-warning"
    >
      <span className="bay-bank-warning-icon" aria-hidden="true">
        !
      </span>
      <span className="bay-bank-warning-text">{GOOGLE_OAUTH_MISSING_ENV_WARNING}</span>
    </div>
  )
}
