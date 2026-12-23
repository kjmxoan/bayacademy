'use client'

import React, { useState } from 'react'

import type {
  HomepageEditorBlockCard,
  HomepageEditorExploreItem,
  HomepageEditorMediaOption,
  HomepageEditorSimpleOption,
} from '@/lib/homepage-editor-shared'

export interface HomeBlockConfigPanelProps {
  block: HomepageEditorBlockCard
  mediaItems: readonly HomepageEditorMediaOption[]
  publishedCourses: readonly HomepageEditorSimpleOption[]
  publishedConsentedStories: readonly HomepageEditorSimpleOption[]
  publishedPeople: readonly HomepageEditorSimpleOption[]
  isPending: boolean
  onSaveCampaign: (input: {
    slotId: number
    title: string
    eyebrow: string
    secondaryCtaLabel: string
    secondaryCtaHref: string
    footnote: string
    courseIds: number[]
  }) => void
  onSaveExplore: (input: {
    slotId: number
    title: string
    subtitle: string
    items: {
      id?: string
      imageId: number | null
      title: string
      description: string
      href: string
    }[]
  }) => void
  onSaveProof: (input: {
    slotId: number
    title: string
    subtitle: string
    storyId: number | null
    personId: number | null
  }) => void
}

function formatMediaLabel(media: HomepageEditorMediaOption): string {
  if (media.alt && media.alt !== media.filename) {
    return `${media.alt} — ${media.filename}`
  }
  return media.filename
}

/**
 * HOME-01: Dedicated configuration editors inside the `/admin/trang-chu` drawer
 * for `home.campaign`, `home.explore`, and `home.proof`.
 */
export function HomeBlockConfigPanel({
  block,
  mediaItems,
  publishedCourses,
  publishedConsentedStories,
  publishedPeople,
  isPending,
  onSaveCampaign,
  onSaveExplore,
  onSaveProof,
}: HomeBlockConfigPanelProps) {
  // Campaign draft
  const [campTitle, setCampTitle] = useState(block.slotTitle ?? '')
  const [campEyebrow, setCampEyebrow] = useState(block.campaignConfig?.eyebrow ?? 'Đang tuyển sinh')
  const [campSecondaryLabel, setCampSecondaryLabel] = useState(
    block.campaignConfig?.secondaryCtaLabel ?? 'So sánh các hạng',
  )
  const [campSecondaryHref, setCampSecondaryHref] = useState(
    block.campaignConfig?.secondaryCtaHref ?? '/courses/?linh-vuc=chung-chi-uav',
  )
  const [campFootnote, setCampFootnote] = useState(
    block.campaignConfig?.footnote ??
      'Sát hạch theo quy định hiện hành, chứng chỉ do đơn vị có thẩm quyền cấp.',
  )
  const [campCourse1, setCampCourse1] = useState(
    block.campaignConfig?.courseIds[0] ? String(block.campaignConfig.courseIds[0]) : '',
  )
  const [campCourse2, setCampCourse2] = useState(
    block.campaignConfig?.courseIds[1] ? String(block.campaignConfig.courseIds[1]) : '',
  )

  // Explore draft
  const [expTitle, setExpTitle] = useState(block.slotTitle ?? '')
  const [expSubtitle, setExpSubtitle] = useState(block.slotSubtitle ?? '')
  const [expItems, setExpItems] = useState<HomepageEditorExploreItem[]>(() =>
    block.exploreItems.map((item) => ({ ...item })),
  )

  // Proof draft
  const [proofTitle, setProofTitle] = useState(block.slotTitle ?? '')
  const [proofSubtitle, setProofSubtitle] = useState(block.slotSubtitle ?? '')
  const [proofStoryId, setProofStoryId] = useState(
    block.proofConfig?.storyId ? String(block.proofConfig.storyId) : '',
  )
  const [proofPersonId, setProofPersonId] = useState(
    block.proofConfig?.personId ? String(block.proofConfig.personId) : '',
  )

  if (block.slotKey === 'home.campaign') {
    const handleSubmitCampaign = (event: React.FormEvent) => {
      event.preventDefault()
      const ids: number[] = []
      if (campCourse1) ids.push(Number(campCourse1))
      if (campCourse2 && Number(campCourse2) !== ids[0]) ids.push(Number(campCourse2))
      onSaveCampaign({
        slotId: block.slotId,
        title: campTitle,
        eyebrow: campEyebrow,
        secondaryCtaLabel: campSecondaryLabel,
        secondaryCtaHref: campSecondaryHref,
        footnote: campFootnote,
        courseIds: ids,
      })
    }

    return (
      <form
        onSubmit={handleSubmitCampaign}
        className="bay-home-drawer-stack"
        data-testid="drawer-campaign-form"
      >
        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">Tiêu đề & nút phụ</h3>
          <div className="bay-home-drawer-stack">
            <div className="bay-home-field">
              <label htmlFor="camp-eyebrow" className="bay-home-field-label">
                Nhãn nhỏ phía trên (Eyebrow)
              </label>
              <input
                id="camp-eyebrow"
                type="text"
                className="bay-home-input"
                value={campEyebrow}
                disabled={isPending}
                onChange={(e) => setCampEyebrow(e.target.value)}
              />
            </div>

            <div className="bay-home-field">
              <label htmlFor="camp-title" className="bay-home-field-label">
                Tiêu đề khối
              </label>
              <input
                id="camp-title"
                type="text"
                className="bay-home-input"
                data-testid="drawer-campaign-title-input"
                value={campTitle}
                disabled={isPending}
                onChange={(e) => setCampTitle(e.target.value)}
              />
            </div>

            <div className="bay-home-add-row">
              <div className="bay-home-field">
                <label htmlFor="camp-cta-label" className="bay-home-field-label">
                  Nhãn nút phụ nền đen
                </label>
                <input
                  id="camp-cta-label"
                  type="text"
                  className="bay-home-input"
                  value={campSecondaryLabel}
                  disabled={isPending}
                  onChange={(e) => setCampSecondaryLabel(e.target.value)}
                />
              </div>

              <div className="bay-home-field">
                <label htmlFor="camp-cta-href" className="bay-home-field-label">
                  Đường dẫn nút phụ
                </label>
                <input
                  id="camp-cta-href"
                  type="text"
                  className="bay-home-input"
                  value={campSecondaryHref}
                  disabled={isPending}
                  onChange={(e) => setCampSecondaryHref(e.target.value)}
                  placeholder="/courses/?linh-vuc=chung-chi-uav"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">Chọn 1–2 khóa học tuyển sinh</h3>
          <p className="bay-home-empty-hint">
            Khi khối này đang bật, khối Lịch khai giảng sẽ tự ẩn các lớp của những khóa đã chọn bên
            dưới để tránh hiển thị lặp.
          </p>
          <div className="bay-home-drawer-stack">
            <div className="bay-home-field">
              <label htmlFor="camp-course-1" className="bay-home-field-label">
                Khóa học #1
              </label>
              <select
                id="camp-course-1"
                className="bay-home-select"
                data-testid="drawer-campaign-course-1"
                value={campCourse1}
                disabled={isPending}
                onChange={(e) => setCampCourse1(e.target.value)}
              >
                <option value="">-- Chưa chọn khóa --</option>
                {publishedCourses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="bay-home-field">
              <label htmlFor="camp-course-2" className="bay-home-field-label">
                Khóa học #2 (tùy chọn)
              </label>
              <select
                id="camp-course-2"
                className="bay-home-select"
                data-testid="drawer-campaign-course-2"
                value={campCourse2}
                disabled={isPending}
                onChange={(e) => setCampCourse2(e.target.value)}
              >
                <option value="">-- Không chọn thêm --</option>
                {publishedCourses.map((c) => (
                  <option key={c.id} value={String(c.id)}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="bay-home-field">
              <label htmlFor="camp-footnote" className="bay-home-field-label">
                Dòng chú thích cuối khối
              </label>
              <input
                id="camp-footnote"
                type="text"
                className="bay-home-input"
                value={campFootnote}
                disabled={isPending}
                onChange={(e) => setCampFootnote(e.target.value)}
              />
            </div>
          </div>
        </section>

        <div className="bay-home-form-actions">
          <button
            type="submit"
            className="bay-home-btn-orange"
            disabled={isPending}
            data-testid="drawer-campaign-save-btn"
          >
            {isPending ? 'Đang lưu...' : 'Lưu khối Tuyển sinh'}
          </button>
        </div>
      </form>
    )
  }

  if (block.slotKey === 'home.explore') {
    const handleSubmitExplore = (event: React.FormEvent) => {
      event.preventDefault()
      onSaveExplore({
        slotId: block.slotId,
        title: expTitle,
        subtitle: expSubtitle,
        items: expItems.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          imageId: item.imageId,
          title: item.title,
          description: item.description,
          href: item.href,
        })),
      })
    }

    return (
      <form
        onSubmit={handleSubmitExplore}
        className="bay-home-drawer-stack"
        data-testid="drawer-explore-form"
      >
        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">Tiêu đề khối Khám phá</h3>
          <div className="bay-home-drawer-stack">
            <div className="bay-home-field">
              <label htmlFor="exp-title" className="bay-home-field-label">
                Tiêu đề hiển thị trên web
              </label>
              <input
                id="exp-title"
                type="text"
                className="bay-home-input"
                data-testid="drawer-explore-title-input"
                value={expTitle}
                disabled={isPending}
                onChange={(e) => setExpTitle(e.target.value)}
              />
            </div>

            <div className="bay-home-field">
              <label htmlFor="exp-subtitle" className="bay-home-field-label">
                Mô tả ngắn (tùy chọn)
              </label>
              <input
                id="exp-subtitle"
                type="text"
                className="bay-home-input"
                value={expSubtitle}
                disabled={isPending}
                onChange={(e) => setExpSubtitle(e.target.value)}
              />
            </div>
          </div>
        </section>

        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">
            Các ô khám phá ({expItems.length} / 4 — cần tối thiểu 3 ô để hiển thị)
          </h3>

          {expItems.length === 0 ? (
            <p className="bay-home-empty-hint">
              Chưa có ô nào. Thêm từ 3 đến 4 ô ảnh dọc để khối tự động hiển thị trên trang chủ.
            </p>
          ) : (
            <div className="bay-home-drawer-items">
              {expItems.map((item, idx) => {
                const selectedMedia = item.imageId
                  ? mediaItems.find((m) => m.id === item.imageId)
                  : null
                const thumbUrl = selectedMedia?.url ?? item.imageUrl ?? null

                return (
                  <div
                    key={item.id ?? `explore-row-${idx}`}
                    className="bay-home-drawer-item"
                    data-testid={`drawer-explore-row-${idx}`}
                  >
                    <div className="bay-home-drawer-item-top">
                      <span className="bay-home-thumb-box">
                        {thumbUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={thumbUrl}
                            alt={item.title || `Ô #${idx + 1}`}
                            className="bay-home-thumb-img"
                          />
                        ) : (
                          <span className="bay-home-thumb-fallback" aria-hidden="true">
                            0{idx + 1}
                          </span>
                        )}
                      </span>
                      <div className="bay-home-drawer-item-info">
                        <div className="bay-home-drawer-item-title">
                          Ô #{idx + 1}: {item.title || 'Chưa đặt tiêu đề'}
                        </div>
                        <div className="bay-home-drawer-item-sub">{item.href || '/'}</div>
                      </div>
                      <button
                        type="button"
                        className="bay-home-btn-danger bay-btn-sm"
                        disabled={isPending}
                        onClick={() => setExpItems((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        Xóa
                      </button>
                    </div>

                    <div className="bay-home-drawer-stack">
                      <div className="bay-home-field">
                        <label htmlFor={`exp-img-${idx}`} className="bay-home-field-label">
                          Ảnh nền
                        </label>
                        <select
                          id={`exp-img-${idx}`}
                          className="bay-home-select"
                          value={item.imageId ? String(item.imageId) : ''}
                          disabled={isPending}
                          onChange={(e) => {
                            const nextId = e.target.value ? Number(e.target.value) : null
                            const found = mediaItems.find((m) => m.id === nextId)
                            setExpItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, imageId: nextId, imageUrl: found?.url ?? null }
                                  : row,
                              ),
                            )
                          }}
                        >
                          <option value="">-- Chọn ảnh từ thư viện --</option>
                          {mediaItems.map((m) => (
                            <option key={m.id} value={String(m.id)}>
                              {formatMediaLabel(m)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="bay-home-add-row">
                        <div className="bay-home-field">
                          <label htmlFor={`exp-title-${idx}`} className="bay-home-field-label">
                            Tiêu đề
                          </label>
                          <input
                            id={`exp-title-${idx}`}
                            type="text"
                            className="bay-home-input"
                            value={item.title}
                            disabled={isPending}
                            onChange={(e) => {
                              const val = e.target.value
                              setExpItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, title: val } : row)),
                              )
                            }}
                          />
                        </div>

                        <div className="bay-home-field">
                          <label htmlFor={`exp-href-${idx}`} className="bay-home-field-label">
                            Đường dẫn nội bộ
                          </label>
                          <input
                            id={`exp-href-${idx}`}
                            type="text"
                            className="bay-home-input"
                            value={item.href}
                            disabled={isPending}
                            placeholder="/courses/"
                            onChange={(e) => {
                              const val = e.target.value
                              setExpItems((prev) =>
                                prev.map((row, i) => (i === idx ? { ...row, href: val } : row)),
                              )
                            }}
                          />
                        </div>
                      </div>

                      <div className="bay-home-field">
                        <label htmlFor={`exp-desc-${idx}`} className="bay-home-field-label">
                          Mô tả ngắn (1 câu)
                        </label>
                        <input
                          id={`exp-desc-${idx}`}
                          type="text"
                          className="bay-home-input"
                          value={item.description}
                          disabled={isPending}
                          onChange={(e) => {
                            const val = e.target.value
                            setExpItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, description: val } : row,
                              ),
                            )
                          }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="bay-home-form-actions bay-home-form-actions--between">
            <button
              type="button"
              className="bay-btn-secondary bay-btn-sm"
              disabled={isPending || expItems.length >= 4}
              data-testid="drawer-explore-add-btn"
              onClick={() =>
                setExpItems((prev) => [
                  ...prev,
                  {
                    imageId: mediaItems[0]?.id ?? null,
                    imageUrl: mediaItems[0]?.url ?? null,
                    title: '',
                    description: '',
                    href: '/courses/',
                  },
                ])
              }
            >
              ＋ Thêm ô khám phá
            </button>

            <button
              type="submit"
              className="bay-home-btn-orange"
              disabled={isPending}
              data-testid="drawer-explore-save-btn"
            >
              {isPending ? 'Đang lưu...' : 'Lưu khối Khám phá'}
            </button>
          </div>
        </section>
      </form>
    )
  }

  if (block.slotKey === 'home.proof') {
    const handleSubmitProof = (event: React.FormEvent) => {
      event.preventDefault()
      onSaveProof({
        slotId: block.slotId,
        title: proofTitle,
        subtitle: proofSubtitle,
        storyId: proofStoryId ? Number(proofStoryId) : null,
        personId: proofPersonId ? Number(proofPersonId) : null,
      })
    }

    return (
      <form
        onSubmit={handleSubmitProof}
        className="bay-home-drawer-stack"
        data-testid="drawer-proof-form"
      >
        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">Tiêu đề khối</h3>
          <div className="bay-home-drawer-stack">
            <div className="bay-home-field">
              <label htmlFor="proof-title" className="bay-home-field-label">
                Tiêu đề hiển thị trên web
              </label>
              <input
                id="proof-title"
                type="text"
                className="bay-home-input"
                data-testid="drawer-proof-title-input"
                value={proofTitle}
                disabled={isPending}
                onChange={(e) => setProofTitle(e.target.value)}
              />
            </div>

            <div className="bay-home-field">
              <label htmlFor="proof-subtitle" className="bay-home-field-label">
                Mô tả ngắn (tùy chọn)
              </label>
              <input
                id="proof-subtitle"
                type="text"
                className="bay-home-input"
                value={proofSubtitle}
                disabled={isPending}
                onChange={(e) => setProofSubtitle(e.target.value)}
              />
            </div>
          </div>
        </section>

        <section className="bay-home-drawer-section">
          <h3 className="bay-home-drawer-section-title">Chọn câu chuyện học viên & giảng viên</h3>
          <p className="bay-home-empty-hint">
            Danh sách câu chuyện chỉ gồm bài đã xuất bản và đã có xác nhận đồng ý hiển thị của học
            viên. Cần chọn đủ cả 2 mục để khối hiển thị trên trang chủ.
          </p>
          <div className="bay-home-drawer-stack">
            <div className="bay-home-field">
              <label htmlFor="proof-story" className="bay-home-field-label">
                Câu chuyện học viên
              </label>
              <select
                id="proof-story"
                className="bay-home-select"
                data-testid="drawer-proof-story-select"
                value={proofStoryId}
                disabled={isPending}
                onChange={(e) => setProofStoryId(e.target.value)}
              >
                <option value="">-- Chọn câu chuyện học viên --</option>
                {publishedConsentedStories.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.label}
                    {s.meta ? ` (${s.meta})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="bay-home-field">
              <label htmlFor="proof-person" className="bay-home-field-label">
                Giảng viên / Thành viên đội ngũ
              </label>
              <select
                id="proof-person"
                className="bay-home-select"
                data-testid="drawer-proof-person-select"
                value={proofPersonId}
                disabled={isPending}
                onChange={(e) => setProofPersonId(e.target.value)}
              >
                <option value="">-- Chọn giảng viên --</option>
                {publishedPeople.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.label}
                    {p.meta ? ` — ${p.meta}` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        <div className="bay-home-form-actions">
          <button
            type="submit"
            className="bay-home-btn-orange"
            disabled={isPending}
            data-testid="drawer-proof-save-btn"
          >
            {isPending ? 'Đang lưu...' : 'Lưu khối Bay thật. Người thật.'}
          </button>
        </div>
      </form>
    )
  }

  return null
}
