import Link from 'next/link'
import React from 'react'

import { Container } from './Container'

export interface DraftPreviewBannerProps {
  exitRedirectPath: string
  testId?: string
}

export function DraftPreviewBanner({
  exitRedirectPath,
  testId = 'draft-preview-banner',
}: DraftPreviewBannerProps) {
  return (
    <div data-testid={testId} className="border-b border-border bg-warning-bg text-warning">
      <Container className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm font-semibold">
        <span>
          Chế độ xem trước bản nháp — trang này chưa xuất bản công khai và chỉ hiển thị với tài
          khoản quản trị.
        </span>
        <Link
          href={`/api/preview/exit?redirect=${encodeURIComponent(exitRedirectPath)}`}
          className="underline hover:opacity-85"
        >
          Thoát xem trước
        </Link>
      </Container>
    </div>
  )
}
