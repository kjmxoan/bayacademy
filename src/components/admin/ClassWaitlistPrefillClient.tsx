'use client'

import { useDocumentInfo, useForm } from '@payloadcms/ui'
import { useSearchParams } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'

import type { VerifiedClassWaitlistPrefill } from '@/lib/waitlist-class'

import { resolveClassWaitlistPrefillAction } from './class-waitlist/actions'

export function ClassWaitlistPrefillClient() {
  const { id } = useDocumentInfo()
  const { dispatchFields, setModified } = useForm()
  const searchParams = useSearchParams()
  const appliedRef = useRef(false)
  const [prefill, setPrefill] = useState<VerifiedClassWaitlistPrefill | null>(null)

  const fromWaitlist = searchParams.get('fromWaitlist') ?? ''
  const courseParam = searchParams.get('course') ?? ''
  const locationParam = searchParams.get('location') ?? ''
  const monthParam = searchParams.get('month') ?? ''

  useEffect(() => {
    if (id !== undefined && id !== null && id !== '') {
      return
    }
    if (appliedRef.current) {
      return
    }
    if (fromWaitlist !== '1' && fromWaitlist !== 'true') {
      return
    }

    let cancelled = false
    appliedRef.current = true

    void resolveClassWaitlistPrefillAction({
      fromWaitlist,
      course: courseParam || undefined,
      location: locationParam || undefined,
      month: monthParam || undefined,
    }).then((res) => {
      if (cancelled || !res.ok) {
        return
      }
      const verified = res.prefill
      setPrefill(verified)

      dispatchFields({ type: 'UPDATE', path: 'course', value: verified.courseId })
      if (verified.locationId !== null) {
        dispatchFields({ type: 'UPDATE', path: 'location', value: verified.locationId })
      }
      if (verified.suggestedStartDateIso !== null) {
        dispatchFields({
          type: 'UPDATE',
          path: 'startDate',
          value: verified.suggestedStartDateIso,
        })
      }
      dispatchFields({
        type: 'UPDATE',
        path: 'waitlistOriginToken',
        value: verified.originToken,
      })
      setModified(true)
    })

    return () => {
      cancelled = true
    }
  }, [id, fromWaitlist, courseParam, locationParam, monthParam, dispatchFields, setModified])

  if (!prefill) {
    return null
  }

  return (
    <div
      className="bay-wl-prefill-banner"
      data-testid="class-waitlist-prefill-banner"
      role="status"
    >
      <div className="bay-wl-prefill-title">
        Đang tạo lớp từ nhóm chờ đủ ngưỡng (mặc định lưu Bản nháp)
      </div>
      <div className="bay-wl-prefill-meta">
        <span>
          <strong>Khóa học:</strong> {prefill.courseTitle}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong>Địa điểm:</strong> {prefill.locationName}
        </span>
        <span aria-hidden="true">·</span>
        <span>
          <strong>Tháng nhóm chờ:</strong> {prefill.originMonthLabel}
        </span>
      </div>
      <p className="bay-wl-prefill-note">
        Vui lòng kiểm tra và điền sức chứa, học phí, lịch học chi tiết rồi bấm{' '}
        <strong>Lưu bản nháp</strong> (sau khi lưu sẽ hiện ngay danh sách học viên chờ cần gọi). Hệ
        thống tuyệt đối không tự động giữ chỗ cho học viên nào.
      </p>
    </div>
  )
}
