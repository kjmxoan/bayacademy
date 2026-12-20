import type { Metadata } from 'next'
import Image from 'next/image'
import { notFound } from 'next/navigation'
import React from 'react'

import { CourseClassList } from '@/components/course/CourseClassList'
import { CourseCurriculumAccordion } from '@/components/course/CourseCurriculumAccordion'
import { CourseFaqAccordion } from '@/components/course/CourseFaqAccordion'
import { CourseRegistrationProvider } from '@/components/course/CourseRegistrationContext'
import { type CourseSectionTabItem, CourseSectionTabs } from '@/components/course/CourseSectionTabs'
import { CourseStoriesSection } from '@/components/course/CourseStoriesSection'
import { CourseTestimonialsSection } from '@/components/course/CourseTestimonialsSection'
import { CourseTuitionCard } from '@/components/course/CourseTuitionCard'
import { CourseWaitlistGroups } from '@/components/course/CourseWaitlistGroups'
import { EarlySignupLazyForm } from '@/components/course/EarlySignupLazyForm'
import { RegistrationCta } from '@/components/course/RegistrationCta'
import { DetailHero, type DetailHeroTagItem } from '@/components/detail'
import { ListingCard } from '@/components/listing'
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
    { id: 'dau-ra', title: 'Bạn sẽ học', content: course.outcomes },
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

  const heroTags: DetailHeroTagItem[] = [
    ...course.terms.map((term) => ({ id: term.id, label: term.name, href: term.href })),
    ...(course.learningModeLabel ? [{ id: 'learning-mode', label: course.learningModeLabel }] : []),
  ]

  const showInlineConsultationForm =
    course.hasDisplayedClasses && (course.hasAcceptingClasses || course.acceptsWaitlist)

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

      {/* UI-04 Dark Course Hero (`data-theme="dark"` enables transparent 64px navbar) */}
      <DetailHero
        backHref="/courses/"
        backLabel="← Khám phá BAY"
        eyebrow="BAY ACADEMY / KHÓA HỌC"
        title={course.title}
        summary={course.summary}
        tags={heroTags}
        mediaLayout="split"
        media={
          course.heroImage ? (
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
          )
        }
      >
        <div
          data-testid="course-hero-pricing"
          className="flex flex-col gap-1.5 border-y border-border py-4"
        >
          <span className="font-mono text-xs font-medium uppercase tracking-wider text-muted">
            Học phí
          </span>
          <Price
            value={course.priceLabel}
            dataTestId="course-display-price"
            className="font-mono text-2xl font-bold leading-tight text-text sm:text-3xl"
          />
          {course.hasDisplayedClasses ? (
            <p className="text-sm text-muted">
              Hiện có <strong className="font-bold text-text">{course.classes.length}</strong> đợt
              khai giảng sắp tới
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
      </DetailHero>

      {/* Sticky section tabs beneath 64px header */}
      <CourseSectionTabs tabs={sectionTabs} />

      {/* Light 2-column desktop body / 1-column mobile with sticky tuition box above curriculum */}
      <section data-surface-tone="light" className="bay-section-light py-10 text-text sm:py-14">
        <Container>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start lg:gap-10">
            {/* Sticky tuition box: ABOVE curriculum on mobile (`order-first`), sticky right column on desktop (`lg:order-last`) */}
            <CourseTuitionCard
              course={course}
              className="order-first lg:sticky lg:top-[128px] lg:order-last lg:col-span-4"
            />

            {/* Left column: Overview, Collapsible Curriculum, Certificate, Schedule, Inline Form, Related blocks */}
            <div className="space-y-12 lg:col-span-8">
              {/* Overview & "Bạn sẽ học" (#tong-quan) */}
              {overviewSections.length > 0 ? (
                <div id="tong-quan" className="scroll-mt-32 space-y-6">
                  <SectionHeader eyebrow="Tổng quan" title="Bạn sẽ học gì?" />
                  <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                    {overviewSections.map((section) => (
                      <article
                        key={section.id}
                        id={section.id}
                        data-testid={`course-section-${section.id}`}
                        className="bay-home-card p-6"
                      >
                        <h3 className="mb-3 font-heading text-lg font-bold tracking-tight text-text">
                          {section.title}
                        </h3>
                        <RichText content={section.content} />
                      </article>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Collapsible Curriculum (#lo-trinh) */}
              {course.curriculum !== null ? (
                <div
                  id="lo-trinh"
                  data-testid="course-section-lo-trinh"
                  className="bay-cv-auto-sm scroll-mt-32 space-y-5"
                >
                  <SectionHeader
                    eyebrow="Nội dung chương trình"
                    title="Lộ trình & nội dung chương trình"
                  />
                  <CourseCurriculumAccordion content={course.curriculum} />
                </div>
              ) : null}

              {/* Conditional Certificate Info ("Về chứng chỉ" — rendered only when CMS data exists) */}
              {course.certificateInfo ? (
                <article
                  id="ve-chung-chi"
                  data-testid="course-section-certificate"
                  className="bay-home-card bay-cv-auto-sm p-6 sm:p-7"
                >
                  <p className="bay-mono-tag uppercase">Về chứng chỉ</p>
                  <h2 className="mt-2 font-heading text-2xl font-bold tracking-tight text-text">
                    {course.certificateInfo.title}
                  </h2>
                  <p className="mt-3 max-w-article text-base leading-relaxed text-muted">
                    {course.certificateInfo.description}
                  </p>
                </article>
              ) : null}

              {/* Upcoming class schedule + seat progress + waitlist groups (#lich-khai-giang) */}
              <div id="lich-khai-giang" className="bay-cv-auto-md scroll-mt-32 space-y-6">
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

              {/* Inline Registration & Consultation Form target for sticky "Tư vấn khóa học" CTA */}
              {showInlineConsultationForm ? (
                <section
                  id="dang-ky-khoa-hoc"
                  data-testid="course-registration-section"
                  tabIndex={-1}
                  className="bay-cv-auto-lg scroll-mt-32 outline-none"
                >
                  <div className="bay-home-card overflow-hidden">
                    <div className="space-y-1.5 border-b border-border bg-bg px-5 py-5 sm:px-6">
                      <p className="bay-mono-tag uppercase">Đăng ký & Tư vấn</p>
                      <h2 className="font-heading text-2xl font-bold tracking-tight text-text">
                        Tư vấn & đăng ký khóa học
                      </h2>
                      <p className="max-w-article text-sm leading-relaxed text-muted">
                        Chọn đợt khai giảng phù hợp hoặc để lại thông tin để tư vấn viên BAY Academy
                        liên hệ xác nhận lịch học và giữ chỗ.
                      </p>
                    </div>
                    <EarlySignupLazyForm
                      mode={course.hasAcceptingClasses ? 'course' : 'waitlist'}
                      layout="inline"
                      courseId={course.id}
                      courseTitle={course.title}
                      classes={course.classes}
                      availableLocations={course.availableLocations}
                      waitlistThreshold={course.waitlistThreshold}
                      consentText={course.consentText}
                      privacyPolicyHref={course.privacyPolicyHref}
                      nowIso={course.nowIso}
                      contact={course.contact}
                    />
                  </div>
                </section>
              ) : null}

              {/* Instructors (#giang-vien) */}
              {course.instructors.length > 0 ? (
                <div
                  id="giang-vien"
                  data-testid="course-instructors"
                  className="bay-cv-auto-sm scroll-mt-32 space-y-6"
                >
                  <SectionHeader eyebrow="Đội ngũ đào tạo" title="Giảng viên trực tiếp hướng dẫn" />
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                    {course.instructors.map((instructor) => (
                      <article
                        key={instructor.id}
                        data-testid="course-instructor-card"
                        className="bay-home-card flex flex-col gap-4 p-5"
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
                              className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-text font-heading text-sm font-bold text-bg"
                            >
                              {instructor.initials}
                            </span>
                          )}
                          <div className="min-w-0">
                            <h3 className="truncate font-heading text-base font-bold text-text">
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
                <div id="cau-hoi-thuong-gap" className="bay-cv-auto-sm scroll-mt-32 space-y-6">
                  <SectionHeader eyebrow="Giải đáp" title="Câu hỏi thường gặp" />
                  <CourseFaqAccordion items={course.faq} />
                </div>
              ) : null}

              {/* E4-05: Slot-backed Student Stories (`course.stories`) */}
              <CourseStoriesSection section={course.stories} />

              {/* Related Projects (reuses ListingCard from src/components/listing) */}
              {course.relatedProjects.length > 0 ? (
                <section data-testid="course-related-projects" className="bay-cv-auto-md space-y-6">
                  <SectionHeader eyebrow="Dự án thực tế" title="Dự án ứng dụng kỹ năng khóa học" />
                  <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                    {course.relatedProjects.map((projectItem) => (
                      <ListingCard key={projectItem.id} item={projectItem} />
                    ))}
                  </div>
                </section>
              ) : null}

              {/* Slot-backed Testimonials (`course.testimonials`) */}
              <CourseTestimonialsSection section={course.testimonials} />
            </div>
          </div>
        </Container>
      </section>
    </CourseRegistrationProvider>
  )
}
