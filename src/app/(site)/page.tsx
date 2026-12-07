import React from 'react'

import { TrustStrip } from '@/components/layout'
import { Button, Container, SectionHeader } from '@/components/ui'
import { loadSiteLayoutProps } from '@/lib/site-layout'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  const layoutProps = await loadSiteLayoutProps()

  return (
    <>
      <section className="py-12 sm:py-16">
        <Container>
          <div className="rounded-card border border-border bg-surface p-6 sm:p-10">
            <SectionHeader
              headingAs="h1"
              eyebrow={layoutProps.header.siteName}
              title="Học viện đào tạo bay thực chiến"
              subtitle="Khung giao diện công khai sáng – tối kết hợp đã sẵn sàng cho các khối nội dung trang chủ tiếp theo."
            />

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button variant="primary" size="md" href="/admin">
                Mở trang quản trị
              </Button>
            </div>
          </div>
        </Container>
      </section>

      <TrustStrip {...layoutProps.trustStrip} />
    </>
  )
}
