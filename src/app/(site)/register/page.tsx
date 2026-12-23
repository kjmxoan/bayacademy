import type { Metadata } from 'next'
import { headers } from 'next/headers'
import { notFound, redirect } from 'next/navigation'
import { getPayload } from 'payload'
import React from 'react'

import { StudentRegisterForm } from '@/components/account/StudentRegisterForm'
import { BayWorldZoneHero } from '@/components/layout/BayWorldZoneHero'
import { Container } from '@/components/ui'
import { getGoogleLoginStatusMessage, sanitizeStudentRedirectPath } from '@/domain/student/shared'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'
import { loadStudentAccountSettings } from '@/lib/student-auth'
import { getAuthenticatedStudentFromHeaders } from '@/lib/student-auth-cookie'
import config from '@/payload.config'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const siteSeo = await loadSiteSeoSettings()
  return buildPublicPageMetadata({
    pageTitle: 'Đăng ký tài khoản học viên',
    summary: 'Tạo tài khoản học viên BAY Academy để theo dõi khóa học và lịch khai giảng.',
    pathname: '/register/',
    siteSeo,
    noindex: true,
    nofollow: true,
  })
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; google?: string | string[] }>
}) {
  const payload = await getPayload({ config })
  const { accountsEnabled, googleLoginAvailable, consentText } =
    await loadStudentAccountSettings(payload)
  if (!accountsEnabled) {
    notFound()
  }

  const sp = await searchParams
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next
  const rawGoogle = Array.isArray(sp.google) ? sp.google[0] : sp.google
  const safeNext = sanitizeStudentRedirectPath(rawNext, '/account/')
  const googleAlertMessage = getGoogleLoginStatusMessage(rawGoogle)

  const reqHeaders = await headers()
  const student = await getAuthenticatedStudentFromHeaders(payload, reqHeaders).catch(() => null)
  if (student) {
    redirect(safeNext)
  }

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
            Đăng ký tài khoản học viên
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-text/80 sm:text-base">
            Tạo tài khoản để quản lý hồ sơ cá nhân và theo dõi các khóa học bạn đăng ký tại BAY
            Academy.
          </p>
        </Container>
      </BayWorldZoneHero>

      <section className="bay-clean-page-body bg-surface py-12 sm:py-16">
        <Container>
          <div className="mx-auto max-w-xl">
            <StudentRegisterForm
              consentText={consentText}
              googleLoginAvailable={googleLoginAvailable}
              nextPath={safeNext}
              googleAlertMessage={googleAlertMessage}
            />
          </div>
        </Container>
      </section>
    </>
  )
}
