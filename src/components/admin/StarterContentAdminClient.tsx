'use client'

import Link from 'next/link'
import React, { useState } from 'react'

import {
  STARTER_CONTENT_COUNT_DESCRIPTORS,
  STARTER_CONTENT_EXCLUDED_ITEMS,
  type StarterContentCounts,
  type StarterContentDryRunResponse,
  type StarterContentExecuteResponse,
  type StarterContentExistingCounts,
  type StarterContentPageState,
} from '@/lib/starter-content-types'

interface Props {
  initialState: StarterContentPageState
}

interface ErrorResponsePayload {
  ok?: false
  code?: string
  error?: string
  existingCounts?: StarterContentExistingCounts
}

function CountsTable({
  counts,
  total,
  caption,
  testId,
}: {
  counts: StarterContentCounts
  total: number
  caption: string
  testId: string
}) {
  return (
    <div className="bay-starter-table-wrap" data-testid={testId}>
      <table className="bay-starter-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Loại nội dung</th>
            <th scope="col">Số lượng</th>
            <th scope="col">Ghi chú</th>
          </tr>
        </thead>
        <tbody>
          {STARTER_CONTENT_COUNT_DESCRIPTORS.map((desc) => (
            <tr key={desc.key}>
              <td>
                <strong>{desc.label}</strong>
              </td>
              <td className="bay-starter-num">{counts[desc.key]}</td>
              <td>{desc.note}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td>
              <strong>Tổng cộng</strong>
            </td>
            <td className="bay-starter-num">
              <strong>{total}</strong>
            </td>
            <td>Toàn bộ dữ liệu mẫu đều gắn nhãn [Mẫu] / [Dữ liệu mẫu]</td>
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

export function StarterContentAdminClient({ initialState }: Props) {
  const [isEmpty, setIsEmpty] = useState(initialState.isEmpty)
  const [existingCounts, setExistingCounts] = useState(initialState.existingCounts)
  const [previewResult, setPreviewResult] = useState<StarterContentDryRunResponse | null>(null)
  const [executeResult, setExecuteResult] = useState<StarterContentExecuteResponse | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [loadingMode, setLoadingMode] = useState<'preview' | 'execute' | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handlePreview() {
    setLoadingMode('preview')
    setErrorMessage(null)
    try {
      const response = await fetch('/api/admin/starter-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ dryRun: true }),
      })
      const data = (await response.json()) as StarterContentDryRunResponse | ErrorResponsePayload
      if (!response.ok || data.ok !== true) {
        const errData = data as ErrorResponsePayload
        if (response.status === 409) {
          setIsEmpty(false)
          if (errData.existingCounts) {
            setExistingCounts(errData.existingCounts)
          }
          setConfirmOpen(false)
        }
        setErrorMessage(errData.error ?? 'Không thể xem trước nội dung khởi tạo.')
        return
      }
      setPreviewResult(data)
    } catch {
      setErrorMessage('Không thể kết nối tới máy chủ để xem trước. Vui lòng thử lại.')
    } finally {
      setLoadingMode(null)
    }
  }

  async function handleConfirmSeed() {
    setLoadingMode('execute')
    setErrorMessage(null)
    try {
      const response = await fetch('/api/admin/starter-content', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'same-origin',
        body: JSON.stringify({ dryRun: false }),
      })
      const data = (await response.json()) as StarterContentExecuteResponse | ErrorResponsePayload
      if (!response.ok || data.ok !== true) {
        const errData = data as ErrorResponsePayload
        if (response.status === 409) {
          setIsEmpty(false)
          if (errData.existingCounts) {
            setExistingCounts(errData.existingCounts)
          }
          setConfirmOpen(false)
        }
        setErrorMessage(errData.error ?? 'Không thể nạp nội dung khởi tạo. Vui lòng thử lại.')
        return
      }
      setExecuteResult(data)
      setIsEmpty(false)
      setExistingCounts({
        courses: data.createdCounts.courses,
        classes: data.createdCounts.classes,
        people: data.createdCounts.people,
      })
      setConfirmOpen(false)
    } catch {
      setErrorMessage('Mất kết nối trong khi nạp nội dung khởi tạo. Vui lòng kiểm tra lại.')
    } finally {
      setLoadingMode(null)
    }
  }

  return (
    <div className="bay-sys-page" data-testid="starter-content-page">
      <header className="bay-sys-header">
        <div className="bay-sys-header-text">
          <h1>Nạp nội dung khởi tạo</h1>
          <p className="bay-sys-subtitle">
            Khởi tạo nhanh bộ khung nội dung học viện trên máy chủ mới (khóa học, lớp khai giảng
            tương lai, trang chủ, menu và cài đặt chung) để biên tập viên chỉnh sửa thay thế trước
            ngày ra mắt.
          </p>
        </div>
        <div className="bay-sys-header-actions">
          <span
            className={`bay-sys-chip ${isEmpty ? 'bay-sys-chip--warn' : 'bay-sys-chip--ok'}`}
            data-testid="starter-content-db-status"
          >
            <span className="bay-sys-chip-dot" aria-hidden="true" />
            {isEmpty ? 'Cơ sở dữ liệu chưa có nội dung' : 'Đã có nội dung'}
          </span>
        </div>
      </header>

      <section className="bay-starter-scope-grid" aria-label="Phạm vi nạp nội dung khởi tạo">
        <article className="bay-sys-launch-card">
          <div className="bay-sys-card-top">
            <h2 className="bay-sys-integration-title">Sẽ tạo những gì</h2>
            <span className="bay-sys-chip bay-sys-chip--ok">
              <span className="bay-sys-chip-dot" aria-hidden="true" />
              {initialState.totalPreviewCount} mục khởi tạo
            </span>
          </div>
          <p className="bay-sys-integration-desc">
            Tạo đầy đủ bộ dữ liệu khung giúp website hiển thị hoàn chỉnh ngay lập tức (mọi nội dung
            mẫu đều gắn nhãn <strong>[Mẫu]</strong> / <strong>[Dữ liệu mẫu]</strong> để khối{' '}
            <em>Sẵn sàng ra mắt</em> dễ dàng phát hiện và nhắc thay thế):
          </p>
          <ul className="bay-starter-bullet-list">
            <li>Ảnh mẫu PNG lưu trong thư viện media (7 ảnh) và 3 địa điểm thực hành.</li>
            <li>
              4 giảng viên, 2 bộ danh mục (16 nhóm phân loại), 8 khóa học và 5 lớp khai giảng trong
              tương lai.
            </li>
            <li>
              3 dự án thực tế, 2 câu chuyện học viên, 3 bài viết và 5 trang tĩnh (gồm Chính sách bảo
              mật).
            </li>
            <li>
              12 vị trí hiển thị, 9 mục trang chủ (Hero, Showreel, Hot Trend, Vì sao chọn BAY), Cài
              đặt chung và Menu.
            </li>
          </ul>
        </article>

        <article className="bay-sys-launch-card">
          <div className="bay-sys-card-top">
            <h2 className="bay-sys-integration-title">Tuyệt đối không tạo</h2>
            <span className="bay-sys-chip bay-sys-chip--unconfigured">
              <span className="bay-sys-chip-dot" aria-hidden="true" />
              An toàn production
            </span>
          </div>
          <p className="bay-sys-integration-desc">
            Thao tác này chỉ chạy một lần duy nhất trên cơ sở dữ liệu trống nội dung (0 khóa học, 0
            lớp học, 0 giảng viên) trong 1 giao dịch an toàn và không bao giờ đụng tới dữ liệu người
            dùng hay CRM:
          </p>
          <ul className="bay-starter-bullet-list">
            {STARTER_CONTENT_EXCLUDED_ITEMS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </article>
      </section>

      {errorMessage ? (
        <div
          className="bay-sys-banner bay-sys-banner--error"
          role="alert"
          data-testid="starter-content-error"
        >
          <div className="bay-sys-banner-title">Không thể thực hiện</div>
          <div>{errorMessage}</div>
        </div>
      ) : null}

      {executeResult ? (
        <section
          className="bay-starter-result-card"
          data-testid="starter-content-success"
          aria-live="polite"
        >
          <div className="bay-sys-card-top">
            <div>
              <h2 className="bay-sys-integration-title">Đã nạp nội dung khởi tạo thành công</h2>
              <p className="bay-sys-subtitle">
                Người thực hiện: <strong>{executeResult.actorName}</strong> · Lúc{' '}
                <strong>{executeResult.executedAtVn}</strong> (giờ VN)
                {executeResult.auditLogId !== null
                  ? ` · Mã nhật ký #${executeResult.auditLogId}`
                  : ''}
              </p>
            </div>
            <span className="bay-sys-chip bay-sys-chip--ok">
              <span className="bay-sys-chip-dot" aria-hidden="true" />+{executeResult.totalCreated}{' '}
              mục
            </span>
          </div>

          <div className="bay-sys-banner bay-sys-banner--warn">
            <div className="bay-sys-banner-title">Lưu ý trước ngày ra mắt</div>
            <div>
              Toàn bộ mục mẫu đều gắn nhãn <strong>[Mẫu]</strong> / <strong>[Dữ liệu mẫu]</strong>.
              Hãy thay thế bằng nội dung thật và kiểm tra mục <strong>Sẵn sàng ra mắt</strong> tại{' '}
              <Link href="/admin/tinh-trang-he-thong">Tích hợp &amp; Tình trạng hệ thống</Link>{' '}
              trước khi mở công khai website.
            </div>
          </div>

          <div className="bay-starter-links" data-testid="starter-content-next-links">
            <Link
              href="/admin/collections/courses"
              className="bay-sys-btn bay-sys-btn--primary"
              data-testid="starter-link-courses"
            >
              Mở danh sách Khóa học
            </Link>
            <a
              href="/"
              target="_blank"
              rel="noreferrer"
              className="bay-sys-btn bay-sys-btn--secondary"
              data-testid="starter-link-home"
            >
              Xem Trang chủ công khai
            </a>
            <Link
              href="/admin/globals/site-settings"
              className="bay-sys-btn bay-sys-btn--secondary"
              data-testid="starter-link-settings"
            >
              Mở Cài đặt chung
            </Link>
          </div>

          <CountsTable
            counts={executeResult.createdCounts}
            total={executeResult.totalCreated}
            caption="Chi tiết số bản ghi vừa tạo"
            testId="starter-content-created-table"
          />
        </section>
      ) : !isEmpty ? (
        <section
          className="bay-sys-banner bay-sys-banner--warn"
          data-testid="starter-content-already-populated"
        >
          <div className="bay-sys-banner-title">Đã có nội dung, không thể nạp lại</div>
          <div>
            Cơ sở dữ liệu hiện đã có <strong>{existingCounts.courses} khóa học</strong>,{' '}
            <strong>{existingCounts.classes} lớp học</strong> và{' '}
            <strong>{existingCounts.people} giảng viên</strong>. Để tránh ghi đè dữ liệu đang vận
            hành, chức năng nạp nội dung khởi tạo đã được khóa.
          </div>
          <div className="bay-starter-links">
            <Link href="/admin/collections/courses" className="bay-sys-btn bay-sys-btn--secondary">
              Mở Khóa học
            </Link>
            <a href="/" target="_blank" rel="noreferrer" className="bay-sys-btn bay-sys-btn--ghost">
              Xem Trang chủ
            </a>
            <Link href="/admin/globals/site-settings" className="bay-sys-btn bay-sys-btn--ghost">
              Mở Cài đặt chung
            </Link>
          </div>
        </section>
      ) : (
        <section className="bay-starter-action-card" data-testid="starter-content-actions">
          <div className="bay-starter-action-row">
            <button
              type="button"
              className="bay-sys-btn bay-sys-btn--secondary"
              onClick={handlePreview}
              disabled={loadingMode !== null}
              data-testid="starter-content-preview-btn"
            >
              {loadingMode === 'preview' ? 'Đang tải xem trước…' : 'Xem trước'}
            </button>
            <button
              type="button"
              className="bay-sys-btn bay-sys-btn--primary"
              onClick={() => {
                setErrorMessage(null)
                setConfirmOpen(true)
              }}
              disabled={loadingMode !== null}
              data-testid="starter-content-open-confirm-btn"
            >
              Nạp nội dung khởi tạo
            </button>
          </div>

          {confirmOpen ? (
            <div
              className="bay-starter-confirm-box"
              role="dialog"
              aria-labelledby="starter-confirm-title"
              data-testid="starter-content-confirm-box"
            >
              <h3 id="starter-confirm-title" className="bay-starter-confirm-title">
                Xác nhận nạp nội dung khởi tạo vào cơ sở dữ liệu
              </h3>
              <p className="bay-sys-integration-desc">
                Hệ thống sẽ tạo <strong>{initialState.totalPreviewCount} mục nội dung mẫu</strong>{' '}
                (ảnh mẫu, khóa học, lớp học tương lai, trang chủ, cài đặt chung và menu) trong một
                giao dịch duy nhất, không tạo tài khoản người dùng hay phiếu đăng ký. Thao tác sẽ
                được ghi vào <strong>Nhật ký hệ thống</strong> và không thể chạy lại sau khi hoàn
                tất.
              </p>
              <div className="bay-starter-confirm-actions">
                <button
                  type="button"
                  className="bay-sys-btn bay-sys-btn--ghost"
                  onClick={() => setConfirmOpen(false)}
                  disabled={loadingMode === 'execute'}
                  data-testid="starter-content-cancel-btn"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  className="bay-sys-btn bay-sys-btn--primary"
                  onClick={handleConfirmSeed}
                  disabled={loadingMode === 'execute'}
                  data-testid="starter-content-confirm-btn"
                >
                  {loadingMode === 'execute' ? 'Đang nạp nội dung…' : 'Xác nhận nạp nội dung'}
                </button>
              </div>
            </div>
          ) : null}

          {previewResult ? (
            <div className="bay-starter-preview-panel" data-testid="starter-content-preview-panel">
              <p className="bay-sys-integration-desc">{previewResult.message}</p>
              <CountsTable
                counts={previewResult.plannedCounts}
                total={previewResult.totalPlanned}
                caption="Danh sách số bản ghi dự kiến tạo (Chế độ xem trước — chưa ghi dữ liệu)"
                testId="starter-content-preview-table"
              />
            </div>
          ) : null}
        </section>
      )}

      {initialState.lastRun && !executeResult ? (
        <section className="bay-sys-launch-card" data-testid="starter-content-last-run">
          <div className="bay-sys-card-top">
            <h2 className="bay-sys-integration-title">Lần nạp nội dung gần nhất</h2>
            <Link
              href="/admin/collections/system-audit-logs"
              className="bay-sys-btn bay-sys-btn--ghost"
            >
              Xem Nhật ký hệ thống
            </Link>
          </div>
          <p className="bay-sys-launch-summary">{initialState.lastRun.summary}</p>
          <p className="bay-sys-launch-guidance">
            Người thực hiện: <strong>{initialState.lastRun.actorName}</strong> · Thời điểm (VN):{' '}
            <strong>{initialState.lastRun.atVn}</strong>
          </p>
        </section>
      ) : null}
    </div>
  )
}
