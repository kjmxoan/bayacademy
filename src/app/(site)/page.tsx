import Link from 'next/link'
import React from 'react'

export default function HomePage() {
  return (
    <section className="shell">
      <div className="card">
        <p className="eyebrow">BAY Academy 2.0</p>
        <h1>Hệ thống đang được khởi tạo</h1>
        <p className="subtitle">
          Nền tảng Next.js, Payload CMS 3 và PostgreSQL đã sẵn sàng cho các bước cấu hình tiếp
          theo.
        </p>
        <div className="actions">
          <Link className="button-primary" href="/admin">
            Mở trang quản trị
          </Link>
        </div>
      </div>
    </section>
  )
}
