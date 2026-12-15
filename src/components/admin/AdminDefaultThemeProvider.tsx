'use client'

import { useConfig, useTheme } from '@payloadcms/ui'
import React, { useEffect } from 'react'

const INIT_STORAGE_KEY = 'bay_admin_theme_initialized'

function hasThemeCookie(cookieName: string): boolean {
  if (typeof document === 'undefined') {
    return false
  }
  const prefix = `${cookieName}=`
  return document.cookie
    .split(';')
    .map((part) => part.trim())
    .some((part) => part.startsWith(prefix) && part.slice(prefix.length).length > 0)
}

/**
 * UX-06: Defaults Admin UI to light theme on first visit (even when OS prefers dark),
 * while preserving the user's freedom to switch to Dark / Auto in `/admin/account`.
 */
export function AdminDefaultThemeProvider({ children }: { children: React.ReactNode }) {
  const { config } = useConfig()
  const { setTheme } = useTheme()
  const cookieName = `${config.cookiePrefix || 'payload'}-theme`

  useEffect(() => {
    try {
      const alreadyInitialized = window.localStorage.getItem(INIT_STORAGE_KEY) === '1'
      if (!alreadyInitialized && !hasThemeCookie(cookieName)) {
        setTheme('light')
      }
      if (!alreadyInitialized) {
        window.localStorage.setItem(INIT_STORAGE_KEY, '1')
      }
    } catch {
      if (!hasThemeCookie(cookieName)) {
        setTheme('light')
      }
    }
  }, [cookieName, setTheme])

  return <>{children}</>
}
