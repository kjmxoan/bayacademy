'use client'

import Link from 'next/link'
import React, { useState, useTransition } from 'react'

import type { ClassWaitlistCallListData } from '@/lib/waitlist-class'

import { refreshClassWaitlistCallListAction } from './class-waitlist/actions'

export interface ClassWaitlistCallListClientProps {
  initialData: ClassWaitlistCallListData
}

export function ClassWaitlistCallListClient({ initialData }: ClassWaitlistCallListClientProps) {
  const [data, setData] = useState<ClassWaitlistCallListData>(initialData)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleRefresh() {
    setErrorMessage(null)
    startTransition(async () => {
      const res = await refreshClassWaitlistCallListAction({ classId: data.classId })
      if (!res.ok) {
        setErrorMessage(res.error)
        return
      }
      setData(res.data)
    })
  }

  return (
    <section
      className="bay-wl-call-panel"
      data-testid="class-waitlist-call-list"
      aria-label="Danh sách gọi học viên chờ lớp"
    >
      <div className="bay-wl-call-header">
        <div className="bay-dash-header-left">
          <h3 className="bay-wl-call-title">Danh sách gọi học viên từ nhóm chờ</h3>
          <span
            className={`bay-dash-total-badge${data.totalCount > 0 ? ' bay-wl-badge--ready' : ''}`}
            data-testid="class-waitlist-call-count"
          >
            {data.totalCount} phiếu đang chờ
          </span>
        </div>

        <button
          type="button"
          className="bay-reg-btn bay-reg-btn--sm"
          onClick={handleRefresh}
          disabled={isPending}
          data-testid="class-waitlist-refresh-btn"
        >
          {isPending ? 'Đang cập nhật…' : 'Làm mới danh sách'}
        </button>
      </div>

      <p className="bay-wl-call-desc">
        Nguồn: <strong>{data.courseTitle}</strong> · {data.locationName} · {data.originMonthLabel}{' '}
        (tạo lúc {data.createdFromGroupAtLabel} giờ VN). Sắp xếp phiếu cũ nhất trước — bấm{' '}
        <strong>Mở phiếu</strong> (tư vấn viên cần <strong>Nhận phiếu</strong> trước khi gọi và
        chuyển trạng thái). Phiếu đã chuyển khỏi trạng thái Đang chờ lớp sẽ tự động ẩn khỏi danh
        sách này.
      </p>

      {errorMessage ? (
        <div role="alert" className="bay-reg-alert" style={{ marginBottom: '10px' }}>
          {errorMessage}
        </div>
      ) : null}

      {data.items.length === 0 ? (
        <div className="bay-dash-empty" data-testid="class-waitlist-call-empty">
          Không còn phiếu Đang chờ lớp nào cần gọi trong nhóm này.
        </div>
      ) : (
        <div className="bay-reg-table-wrap">
          <table className="bay-reg-table" data-testid="class-waitlist-call-table">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Họ tên</th>
                <th>Số điện thoại</th>
                <th>Người phụ trách</th>
                <th>Ngày tạo phiếu</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id} data-testid={`class-waitlist-call-row-${item.code}`}>
                  <td data-label="Mã phiếu">
                    <Link href={item.href} className="bay-reg-code-link">
                      {item.code}
                    </Link>
                    <div className="bay-reg-muted">{item.preferredMonthLabel}</div>
                  </td>
                  <td data-label="Họ tên">
                    <strong>{item.fullName}</strong>
                  </td>
                  <td data-label="Số điện thoại" style={{ whiteSpace: 'nowrap' }}>
                    <a href={item.telHref} className="bay-reg-code-link">
                      {item.phone}
                    </a>
                  </td>
                  <td data-label="Người phụ trách">{item.assigneeName ?? 'Chưa phân công'}</td>
                  <td data-label="Ngày tạo phiếu" style={{ whiteSpace: 'nowrap' }}>
                    {item.createdAtLabel}
                  </td>
                  <td data-label="Thao tác" style={{ whiteSpace: 'nowrap' }}>
                    <Link
                      href={item.href}
                      className="bay-reg-btn bay-reg-btn--sm"
                      data-testid={`class-waitlist-open-reg-${item.code}`}
                    >
                      Mở phiếu →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
