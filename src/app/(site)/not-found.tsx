import type { Metadata } from 'next'
import React from 'react'

import { Button, Container } from '@/components/ui'

export const metadata: Metadata = {
  title: 'Không tìm thấy trang',
  robots: {
    index: false,
    follow: false,
  },
}

export default function SiteNotFoundPage() {
  return (
    <section className="bg-bg py-20 text-text sm:py-28">
      <Container className="max-w-2xl text-center">
        <p className="text-xs font-extrabold uppercase tracking-widest text-accent-text">Lỗi 404</p>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-text sm:text-4xl">
          Không tìm thấy trang bạn yêu cầu
        </h1>
        <p className="mt-4 text-base text-muted">
          Đường dẫn có thể đã thay đổi hoặc nội dung hiện không còn khả dụng. Bạn có thể quay về
          trang chủ hoặc xem danh sách chương trình đào tạo.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Button variant="primary" size="md" href="/">
            Về trang chủ
          </Button>
          <Button variant="secondary" size="md" href="/courses/">
            Xem khóa học
          </Button>
        </div>
      </Container>
    </section>
  )
}
