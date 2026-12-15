import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React from 'react'

import { CourseClassList } from '@/components/course/CourseClassList'
import { CourseFaqAccordion } from '@/components/course/CourseFaqAccordion'
import { CourseRegistrationProvider } from '@/components/course/CourseRegistrationContext'
import { type CourseSectionTabItem, CourseSectionTabs } from '@/components/course/CourseSectionTabs'
import { CourseStoriesSection } from '@/components/course/CourseStoriesSection'
import { CourseTestimonialsSection } from '@/components/course/CourseTestimonialsSection'
import { CourseTuitionCard } from '@/components/course/CourseTuitionCard'
import { CourseWaitlistGroups } from '@/components/course/CourseWaitlistGroups'
import { RegistrationCta } from '@/components/course/RegistrationCta'
import { JsonLd } from '@/components/seo/JsonLd'
import {
  Button,
  Container,
  DraftPreviewBanner,
  MediaPlaceholder,
  Price,
  RichText,
  SectionHeader,
} from '@/components/ui'
import { loadCourseDetailData } from '@/lib/course-data'
import { buildBreadcrumbJsonLd } from '@/lib/jsonld'
import { resolveAuthorizedDraftContext } from '@/lib/preview-server'
import { buildPublicPageMetadata } from '@/lib/seo'
import { loadSiteSeoSettings } from '@/lib/site-seo'

export const revalidate = 60

export async function generateStaticParams(): Promise<Array<{ slug: string }>> {
  return []
}

export async function generateMetadata(props: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadCourseDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    const siteSeo = await loadSiteSeoSettings()
    return buildPublicPageMetadata({
      pageTitle: 'Không tìm thấy khóa học',
      pathname: `/courses/${slug}/`,
      siteSeo,
      noindex: true,
      nofollow: true,
    })
  }

  const isPreviewOrDraft = data.course.isDraft || isDraftPreview

  return buildPublicPageMetadata({
    pageTitle: data.course.title,
    metaTitle: data.seoMeta.metaTitle,
    metaDescription: data.seoMeta.metaDescription,
    summary: data.course.summary,
    pathname: `/courses/${data.course.slug}/`,
    siteSeo: data.siteSeo,
    ogType: 'website',
    metaImage: data.seoMeta.metaImage,
    coverImage: data.course.heroImage,
    noindex: isPreviewOrDraft,
    nofollow: isPreviewOrDraft,
  })
}

export default async function CourseDetailPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params
  const { isDraftPreview, user } = await resolveAuthorizedDraftContext()
  const data = await loadCourseDetailData(slug, { draft: isDraftPreview, user })

  if (!data) {
    notFound()
  }

  const { course } = data
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Trang chủ', path: '/' },
    { name: 'Khóa học', path: '/courses/' },
    { name: course.title, path: `/courses/${course.slug}/` },
  ])
  const overviewSections: Array<{ id: string; title: string; content: unknown }> = [
    { id: 'gioi-thieu', title: 'Giới thiệu khóa học', content: course.intro },
    { id: 'dau-ra', title: 'Đầu ra sau khóa học', content: course.outcomes },
    { id: 'doi-tuong', title: 'Đối tượng phù hợp', content: course.audienceNote },
    { id: 'dieu-kien', title: 'Điều kiện đầu vào', content: course.prerequisites },
  ].filter((section) => section.content !== null)

  const sectionTabs: CourseSectionTabItem[] = [
    ...(overviewSections.length > 0 ? [{ id: 'tong-quan', label: 'Tổng quan' }] : []),
    ...(course.curriculum !== null ? [{ id: 'lo-trinh', label: 'Chương trình' }] : []),
    { id: 'lich-khai-giang', label: 'Lịch khai giảng' },
    ...(course.instructors.length > 0 ? [{ id: 'giang-vien', label: 'Giảng viên' }] : []),
    ...(course.faq.length > 0 ? [{ id: 'cau-hoi-thuong-gap', label: 'FAQ' }] : []),
  ]

  return (
    <CourseRegistrationProvider
      courseId={course.id}
      courseTitle={course.title}
      acceptsWaitlist={course.acceptsWaitlist}
      classes={course.classes}
      availableLocations={course.availableLocations}
      waitlistThreshold={course.waitlistThreshold}
      consentText={course.consentText}
      privacyPolicyHref={course.privacyPolicyHref}
      nowIso={course.nowIso}
      contact={course.contact}
    >
      <JsonLd data={data.courseJsonLd} />
      <JsonLd data={breadcrumbJsonLd} />
      {data.videoJsonLdList.map((videoJsonLd, index) => (
        <JsonLd key={`course-video-jsonld-${index}`} data={videoJsonLd} />
      ))}
      {course.isDraft ? (
        <DraftPreviewBanner
          exitRedirectPath={`/courses/${course.slug}/`}
          testId="course-preview-banner"
        />
      ) : null}

      {/* Light-theme Course Hero (Tech-Aviation Hybrid: light for information, single orange CTA) */}
      <section className="border-b border-border bg-bg py-10 text-text sm:py-14">
        <Container>
          <nav aria-label="Breadcrumb" className="mb-5 text-xs text-muted">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link
                  href="/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-accent-text sm:min-h-0 sm:min-w-0"
                >
                  Trang chủ
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link
                  href="/courses/"
                  className="inline-flex min-h-[44px] min-w-[44px] items-center transition-colors hover:text-accent-text sm:min-h-0 sm:min-w-0"
                >
                  Khóa học
                </Link>
              </li>
              <li aria-hidden="true">/</li>
              <li className="font-semibold text-text">{course.title}</li>
            </ol>
          </nav>

          <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="space-y-5 lg:col-span-7">
              {course.terms.length > 0 || course.learningModeLabel ? (
                <div className="flex flex-wrap items-center gap-2">
                  {course.terms.map((term) => (
                    <Link
                      key={term.id}
                      href={term.href}
                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center sm:min-h-0 sm:min-w-0"
                    >
                      <span className="inline-flex h-7 items-center rounded-chip border border-border bg-surface px-3 text-xs font-bold text-text transition-colors hover:border-accent-text hover:text-accent-text">
                        {term.name}
                      </span>
                    </Link>
                  ))}
                  {course.learningModeLabel ? (
                    <span className="inline-flex h-7 items-center rounded-chip border border-border bg-surface px-3 text-xs font-semibold text-muted">
                      {course.learningModeLabel}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <h1 className="text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
                {course.title}
              </h1>

              {course.summary ? (
                <p className="max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
                  {course.summary}
                </p>
              ) : null}

              <div
                data-testid="course-hero-pricing"
                className="flex flex-col gap-1.5 border-y border-border py-4"
              >
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Học phí
                </span>
                <Price
                  value={course.priceLabel}
                  dataTestId="course-display-price"
                  className="text-2xl font-extrabold leading-tight text-text sm:text-3xl"
                />
                {course.hasDisplayedClasses ? (
                  <p className="text-sm text-muted">
                    Hiện có <strong className="font-bold text-text">{course.classes.length}</strong>{' '}
                    đợt khai giảng sắp tới
                  </p>
                ) : course.acceptsWaitlist ? (
                  <p className="text-sm text-muted">Đang mở đăng ký sớm đợt khai giảng tiếp theo</p>
                ) : (
                  <p className="text-sm text-muted">Hiện chưa có lịch khai giảng</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {course.hasAcceptingClasses ? (
                  <RegistrationCta
                    mode="course"
                    courseId={course.id}
                    courseSlug={course.slug}
                    courseTitle={course.title}
                    label="Đăng ký học ngay"
                    variant="primary"
                    size="lg"
                    contact={course.contact}
                  />
                ) : course.acceptsWaitlist ? (
                  <RegistrationCta
                    mode={course.hasDisplayedClasses ? 'waitlist' : 'early_bird'}
                    courseId={course.id}
                    courseSlug={course.slug}
                    courseTitle={course.title}
                    label={course.hasDisplayedClasses ? 'Đăng ký chờ đợt sau' : 'Đăng ký sớm'}
                    variant="primary"
                    size="lg"
                    contact={course.contact}
                  />
                ) : (
                  <>
                    {course.contact.zaloUrl ? (
                      <a
                        href={course.contact.zaloUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid="course-hero-zalo-cta"
                        className="inline-flex h-12 items-center justify-center rounded-btn bg-zalo px-6 text-base font-bold text-zalo-on transition-opacity hover:opacity-95"
                      >
                        Nhắn Zalo tư vấn
                      </a>
                    ) : null}
                    {course.contact.hotlineHref ? (
                      <Button
                        variant={course.contact.zaloUrl ? 'secondary' : 'primary'}
                        size="lg"
                        href={course.contact.hotlineHref}
                      >
                        {course.contact.hotline ? `Gọi ${course.contact.hotline}` : 'Gọi tư vấn'}
                      </Button>
                    ) : null}
                    {!course.contact.zaloUrl && !course.contact.hotlineHref ? (
                      <Button variant="primary" size="lg" href="#lich-khai-giang">
                        Liên hệ tư vấn
                      </Button>
                    ) : null}
                  </>
                )}
                {course.hasDisplayedClasses ? (
                  <Button variant="secondary" size="lg" href="#lich-khai-giang">
                    Xem lịch khai giảng
                  </Button>
                ) : course.acceptsWaitlist ? (
                  <Button variant="secondary" size="lg" href="#lich-khai-giang">
                    Điền form bên dưới
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="overflow-hidden rounded-card border border-border bg-surface lg:col-span-5">
              {course.heroImage ? (
                <div className="relative aspect-[16/10] w-full">
                  <Image
                    src={course.heroImage.url}
                    alt={course.heroImage.alt || course.title}
                    fill
                    loading="eager"
                    decoding="sync"
                    fetchPriority="high"
                    sizes="(max-width: 1024px) 100vw, 480px"
                    className="object-cover"
                  />
                </div>
              ) : (
                <MediaPlaceholder alt={course.title} aspectClassName="aspect-[16/10] w-full" />
              )}
            </div>
          </div>
        </Container>
      </section>

      {/* UX-01 #2a: Sticky section tabs beneath header */}
      <CourseSectionTabs tabs={sectionTabs} />

      {/* Main light-theme content body + sticky tuition card (mobile below hero, desktop sticky right col) */}
      <section className="bg-bg py-10 sm:py-14">
        <Container>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            {/* Sticky tuition card: below hero on mobile, sticky right column on desktop */}
            <div className="order-first lg:sticky lg:top-[136px] lg:order-last lg:col-span-4">
              <CourseTuitionCard course={course} />
            </div>

            {/* Primary course sections column */}
            <div className="space-y-12 lg:col-span-8">
              {/* Overview sections (#tong-quan) */}
              {overviewSections.length > 0 ? (
                <div id="tong-quan" className="scroll-mt-32 space-y-6">
                  <SectionHeader eyebrow="Tổng quan" title="Thông tin khóa học" />
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                    {overviewSections.map((section) => (
                      <article
                        key={section.id}
                        id={section.id}
                        data-testid={`course-section-${section.id}`}
                        className="rounded-card border border-border bg-surface p-6"
                      >
                        <h3 className="mb-3 text-lg font-extrabold tracking-tight text-text">
                          {section.title}
                        </h3>
                        <RichText content={section.content} />
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Curriculum (#lo-trinh) */}
              {course.curriculum !== null ? (
                <article
                  id="lo-trinh"
                  data-testid="course-section-lo-trinh"
                  className="scroll-mt-32 rounded-card border border-border bg-surface p-6 sm:p-7"
                >
                  <h2 className="mb-4 text-xl font-extrabold tracking-tight text-text">
                    Lộ trình & nội dung chương trình
                  </h2>
                  <RichText content={course.curriculum} />
                </article>
              ) : null}

              {/* E4-02, E4-03 & UX-01 #3/#4: Upcoming class schedule + seat progress + waitlist groups */}
              <div id="lich-khai-giang" className="scroll-mt-32 space-y-6">
                {course.hasDisplayedClasses ? (
                  <SectionHeader
                    eyebrow="Lịch khai giảng"
                    title="Các đợt học sắp tới"
                    subtitle="Ngày khai giảng tính theo giờ Việt Nam; trạng thái chỗ ngồi cập nhật trực tiếp từ hệ thống."
                  />
                ) : null}
                <CourseClassList
                  courseId={course.id}
                  courseSlug={course.slug}
                  courseTitle={course.title}
                  acceptsWaitlist={course.acceptsWaitlist}
                  classes={course.classes}
                  pastClasses={course.pastClasses}
                  availableLocations={course.availableLocations}
                  waitlistThreshold={course.waitlistThreshold}
                  consentText={course.consentText}
                  privacyPolicyHref={course.privacyPolicyHref}
                  nowIso={course.nowIso}
                  contact={course.contact}
                />

                {course.acceptsWaitlist && course.waitlistGroups.length > 0 ? (
                  <CourseWaitlistGroups
                    courseId={course.id}
                    courseSlug={course.slug}
                    courseTitle={course.title}
                    groups={course.waitlistGroups}
                    contact={course.contact}
                  />
                ) : null}
              </div>

              {/* Instructors (#giang-vien) */}
              {course.instructors.length > 0 ? (
                <div
                  id="giang-vien"
                  data-testid="course-instructors"
                  className="scroll-mt-32 space-y-6"
                >
                  <SectionHeader eyebrow="Đội ngũ đào tạo" title="Giảng viên trực tiếp hướng dẫn" />
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {course.instructors.map((instructor) => (
                      <article
                        key={instructor.id}
                        data-testid="course-instructor-card"
                        className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5"
                      >
                        <div className="flex items-center gap-3.5">
                          {instructor.avatar ? (
                            <Image
                              src={instructor.avatar.url}
                              alt={instructor.avatar.alt || instructor.name}
                              width={56}
                              height={56}
                              sizes="56px"
                              className="h-14 w-14 shrink-0 rounded-full object-cover"
                            />
                          ) : (
                            <span
                              aria-hidden="true"
                              className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-text text-sm font-extrabold text-bg"
                            >
                              {instructor.initials}
                            </span>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-extrabold text-text">
                              {instructor.name}
                            </h3>
                            {instructor.roleTitle ? (
                              <p className="truncate text-sm text-muted">{instructor.roleTitle}</p>
                            ) : null}
                          </div>
                        </div>
                        {instructor.bioExcerpt ? (
                          <p className="text-sm leading-relaxed text-muted">
                            {instructor.bioExcerpt}
                          </p>
                        ) : null}
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* FAQ Accordion (#cau-hoi-thuong-gap) */}
              {course.faq.length > 0 ? (
                <div id="cau-hoi-thuong-gap" className="scroll-mt-32 space-y-6">
                  <SectionHeader eyebrow="Giải đáp" title="Câu hỏi thường gặp" />
                  <CourseFaqAccordion items={course.faq} />
                </div>
              ) : null}

              {/* E4-05: Slot-backed Student Stories (`course.stories`) */}
              <CourseStoriesSection section={course.stories} />

              {/* Slot-backed Testimonials (`course.testimonials`) */}
              <CourseTestimonialsSection section={course.testimonials} />
            </div>
          </div>
        </Container>
      </section>
    </CourseRegistrationProvider>
  )
}
