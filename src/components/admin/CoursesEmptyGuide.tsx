'use client'

import { useAuth, useListQuery } from '@payloadcms/ui'
import Link from 'next/link'
import React from 'react'

import { hasAnyRole, isAdminUser } from '@/access'

/**
 * UX-06: Friendly guided empty state for the Courses collection list when 0 courses exist.
 */
export function CoursesEmptyGuide() {
  const { data } = useListQuery()
  const { user } = useAuth()

  if (!data || data.totalDocs > 0) {
    return null
  }

  const canCreate = hasAnyRole(user, ['admin', 'editor'])
  const isAdmin = isAdminUser(user)

  return (
    <div className="bay-empty-state" data-testid="courses-empty-guide">
      <div className="bay-empty-state__icon" aria-hidden="true">
        ✈
      </div>
      <h2 className="bay-empty-state__title">Chưa có khóa học nào</h2>
      <p className="bay-empty-state__desc">
        {canCreate
          ? 'Tạo khóa học đầu tiên để giới thiệu chương trình đào tạo trên website, mở đợt khai giảng trong mục Lớp học và bắt đầu nhận phiếu đăng ký từ học viên.'
          : 'Hiện chưa có khóa học nào trong hệ thống. Quản trị viên hoặc Biên tập viên sẽ cập nhật khóa học sớm.'}
      </p>
      {canCreate ? (
        <div className="bay-empty-state__actions">
          <Link
            href="/admin/collections/courses/create"
            className="bay-reg-btn bay-reg-btn--primary"
          >
            + Tạo khóa học đầu tiên
          </Link>
          {isAdmin ? (
            <Link href="/admin/noi-dung-khoi-tao" className="bay-reg-btn">
              Hoặc nạp nội dung khởi tạo mẫu
            </Link>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
