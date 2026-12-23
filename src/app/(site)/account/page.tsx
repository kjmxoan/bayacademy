import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import React from 'react'

import { StudentAccountClient } from '@/components/account/StudentAccountClient'
import { BayWorldZoneHero } from '@/components/layout/BayWorldZoneHero'
import { Container } from '@/components/ui'
import { GOOGLE_NOTICE_COOKIE_NAME } from '@/domain/student/shared'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'
import { loadStudentAccountSettings, loadStudentRegistrations } from '@/lib/student-auth'
import {
  getAuthenticatedStudentFromHeaders,
  parseCookieHeader,
  toStudentPublicProfile,
} from '@/lib/student-auth-cookie'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const siteSeo = await loadSiteSeoSettings()
  return buildPublicPageMetadata({
    pageTitle: 'Tài khoản của tôi',
    summary: 'Quản lý hồ sơ cá nhân, đổi mật khẩu và theo dõi các khóa học bạn đã đăng ký.',
    pathname: '/account/',
    siteSeo,
    noindex: true,
    nofollow: true,
  })
}

export default async function AccountPage() {
  const payload = await getPayload({ config })
  const { accountsEnabled } = await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    notFound()
  }

  const reqHeaders = await headers()
  const student = await getAuthenticatedStudentFromHeaders(payload, reqHeaders).catch(() => null)
  if (!student) {
    redirect('/login/?next=/account/')
  }

  const registrations = await loadStudentRegistrations(payload, student)
  const incomingCookies = parseCookieHeader(reqHeaders.get('cookie'))
  const initialGoogleSecurityNotice = incomingCookies.get(GOOGLE_NOTICE_COOKIE_NAME) === '1'

  return (
    <>
      <BayWorldZoneHero
        testId="auth-hero"
        fallbackTheme="dark"
        fallbackClassName="bay-section-dark pb-12 pt-28 text-text sm:pb-14 sm:pt-32"
      >
        <Container>
          <p className="bay-mono-tag uppercase tracking-[0.14em]">BAY ACADEMY / TÀI KHOẢN</p>
          <h1 className="mt-2 font-heading text-3xl font-bold text-text sm:text-4xl">
            Tài khoản của tôi
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-text/80 sm:text-base">
            Theo dõi các khóa học đã đăng ký, cập nhật hồ sơ cá nhân và bảo mật tài khoản học viên.
          </p>
        </Container>
      </BayWorldZoneHero>

      <section className="bay-clean-page-body bg-surface py-12 sm:py-16">
        <Container>
          <StudentAccountClient
            initialProfile={toStudentPublicProfile(student)}
            registrations={registrations}
            initialGoogleSecurityNotice={initialGoogleSecurityNotice}
          />
        </Container>
      </section>
    </>
  )
}
