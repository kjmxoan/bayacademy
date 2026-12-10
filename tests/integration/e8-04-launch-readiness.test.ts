import type { Payload } from 'payload'
import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createSystemStatusGetHandler } from '@/lib/system-status-handlers'

import { createUser } from '../factories/user.factory'
import { destroyTestPayload, initTestPayload, resetDatabase } from './helpers/payload'

let payload: Payload

async function loginAs(email: string, password: string): Promise<string> {
  const result = await payload.login({
    collection: 'users',
    data: { email, password },
  })
  if (!result.token) {
    throw new Error(`Expected JWT token for ${email}`)
  }
  return `JWT ${result.token}`
}

function makeRichText(text: string) {
  return {
    root: {
      type: 'root',
      children: [
        {
          type: 'paragraph',
          version: 1,
          direction: 'ltr' as const,
          format: '' as const,
          indent: 0,
          children: [
            {
              type: 'text',
              version: 1,
              detail: 0,
              format: 0,
              mode: 'normal',
              style: '',
              text,
            },
          ],
        },
      ],
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      version: 1,
    },
  }
}

describe('E8-04 — Launch Readiness integration (sample detection, admin count, RBAC, zero PII)', () => {
  const password = 'BayAcademy!2026#E804'

  beforeAll(async () => {
    payload = await initTestPayload()
  })

  beforeEach(async () => {
    await resetDatabase(payload)
  })

  afterAll(async () => {
    if (payload) {
      await destroyTestPayload(payload)
    }
  })

  it('detects .test users, seeded courses/instructors, test registrations, single admin, and missing legal/settings while leaking ZERO PII and blocking non-admins', async () => {
    // 1 single active admin with a .test email + 1 editor + 1 consultant
    const admin = await createUser(payload, {
      email: 'only-admin@bayacademy.test',
      password,
      roles: ['admin'],
      name: 'Admin Duy Nhất',
    })
    const editor = await createUser(payload, {
      email: 'editor@bayacademy.com.vn',
      password,
      roles: ['editor'],
      name: 'Biên tập viên',
    })
    const consultant = await createUser(payload, {
      email: 'tuvan@bayacademy.com.vn',
      password,
      roles: ['consultant'],
      name: 'Tư vấn viên',
    })

    // Seed-like instructor, course, and test registration with sensitive customer PII
    await payload.create({
      collection: 'people',
      data: {
        name: '[Mẫu] Giảng viên thử',
        slug: 'gv-mau-e804',
        roleTitle: 'Giảng viên UAV',
        kind: ['instructor'],
        _status: 'published',
      },
      overrideAccess: true,
    })

    const sampleCourse = await payload.create({
      collection: 'courses',
      data: {
        title: '[Mẫu] Khóa học thử E8-04',
        slug: 'mau-khoa-hoc-e804',
        summary: '[Dữ liệu mẫu] Khóa học thử nghiệm.',
        acceptsWaitlist: true,
        _status: 'published',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'registrations',
      context: { allowInitialStatus: true },
      data: {
        type: 'early_bird',
        status: 'NEW',
        fullName: '[Mẫu] Nguyễn Văn Bí Mật',
        phone: '0912345678',
        email: 'khach.bi.mat@example.test',
        course: sampleCourse.id,
        source: 'web',
        note: '[Dữ liệu mẫu] Phiếu kiểm thử.',
        consentConfirmed: true,
      } as never,
      overrideAccess: true,
    })

    // Only privacy policy published (still has [Bản mẫu]), terms page missing
    await payload.create({
      collection: 'pages',
      data: {
        title: 'Chính sách bảo mật',
        slug: 'chinh-sach-bao-mat',
        summary: 'Chính sách bảo mật dữ liệu cá nhân',
        body: makeRichText('[Bản mẫu – cần luật sư rà soát trước khi ra mắt]'),
        _status: 'published',
      },
      overrideAccess: true,
    })

    const handler = createSystemStatusGetHandler({
      getPayloadInstance: async () => payload,
      loadOptions: {
        env: { SITE_ENV: 'staging' },
        hasFavicon: true,
      },
    })

    // Non-admins strictly blocked (403)
    const editorAuth = await loginAs(editor.email, password)
    const consultantAuth = await loginAs(consultant.email, password)
    expect(
      (
        await handler(
          new Request('http://localhost/api/admin/system-status', {
            headers: { Authorization: editorAuth },
          }),
        )
      ).status,
    ).toBe(403)
    expect(
      (
        await handler(
          new Request('http://localhost/api/admin/system-status', {
            headers: { Authorization: consultantAuth },
          }),
        )
      ).status,
    ).toBe(403)

    // Admin gets 200 with exact counts and ZERO customer/user PII
    const adminAuth = await loginAs(admin.email, password)
    const adminRes = await handler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: adminAuth },
      }),
    )
    expect(adminRes.status).toBe(200)

    const rawText = await adminRes.text()
    expect(rawText).not.toContain('only-admin@bayacademy.test')
    expect(rawText).not.toContain('khach.bi.mat@example.test')
    expect(rawText).not.toContain('0912345678')
    expect(rawText).not.toContain('Nguyễn Văn Bí Mật')

    const snapshot = JSON.parse(rawText) as {
      launchReadiness: {
        isReady: boolean
        passedCount: number
        totalCount: number
        items: Array<{ id: string; status: string; summary: string }>
      }
    }

    expect(snapshot.launchReadiness.isReady).toBe(false)
    expect(snapshot.launchReadiness.totalCount).toBe(6)
    const byId = new Map(snapshot.launchReadiness.items.map((item) => [item.id, item]))

    expect(byId.get('site_env')?.status).toBe('warn')
    expect(byId.get('sample_data')?.status).toBe('warn')
    expect(byId.get('sample_data')?.summary).toContain('1 tài khoản .test')
    expect(byId.get('sample_data')?.summary).toContain('1 khóa học mẫu')
    expect(byId.get('sample_data')?.summary).toContain('1 giảng viên mẫu')
    expect(byId.get('sample_data')?.summary).toContain('1 phiếu đăng ký thử')
    expect(byId.get('admin_accounts')?.status).toBe('warn')
    expect(byId.get('admin_accounts')?.summary).toContain('1 tài khoản')
    expect(byId.get('site_settings_ready')?.status).toBe('warn')
    expect(byId.get('legal_pages')?.status).toBe('warn')
    expect(byId.get('og_and_favicon')?.status).toBe('warn')
  })

  it('reports 6/6 Launch Readiness passed when production config, >=2 real admins, real content, settings, reviewed legal pages, and OG+favicon are present', async () => {
    const admin1 = await createUser(payload, {
      email: 'owner@bayacademy.com.vn',
      password,
      roles: ['admin'],
      name: 'Chủ dự án',
    })
    await createUser(payload, {
      email: 'ops@bayacademy.com.vn',
      password,
      roles: ['admin'],
      name: 'Quản trị vận hành',
    })

    // Upload real OG image media
    const pngBuf = await sharp({
      create: { width: 120, height: 63, channels: 3, background: { r: 20, g: 30, b: 50 } },
    })
      .png()
      .toBuffer()
    const ogMedia = await payload.create({
      collection: 'media',
      data: { alt: 'Ảnh chia sẻ chính thức BAY Academy' },
      file: {
        name: 'og-official-e804.png',
        data: pngBuf,
        mimetype: 'image/png',
        size: pngBuf.byteLength,
      },
      overrideAccess: true,
    })

    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: 'BAY Academy',
        seo: { defaultOgImage: ogMedia.id },
        contact: {
          hotline: '0909 111 222',
          email: 'lienhe@bayacademy.com.vn',
          zaloUrl: 'https://zalo.me/bayacademy',
        },
        bank: {
          bankBin: '970436',
          accountNumber: '112233445566',
          accountName: 'CONG TY BAY ACADEMY',
        },
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'pages',
      data: {
        title: 'Chính sách bảo mật',
        slug: 'chinh-sach-bao-mat',
        summary: 'Chính sách bảo mật đã duyệt pháp lý',
        body: makeRichText('Chính sách bảo mật chính thức của BAY Academy theo Nghị định 13/2023.'),
        _status: 'published',
      },
      overrideAccess: true,
    })

    await payload.create({
      collection: 'pages',
      data: {
        title: 'Điều khoản sử dụng',
        slug: 'dieu-khoan',
        summary: 'Điều khoản sử dụng website',
        body: makeRichText('Điều khoản sử dụng dịch vụ đào tạo chính thức của BAY Academy.'),
        _status: 'published',
      },
      overrideAccess: true,
    })

    const handler = createSystemStatusGetHandler({
      getPayloadInstance: async () => payload,
      loadOptions: {
        env: { SITE_ENV: 'production' },
        hasFavicon: true,
      },
    })

    const adminAuth = await loginAs(admin1.email, password)
    const res = await handler(
      new Request('http://localhost/api/admin/system-status', {
        headers: { Authorization: adminAuth },
      }),
    )
    expect(res.status).toBe(200)

    const rawText = await res.text()
    expect(rawText).not.toContain('112233445566')

    const snapshot = JSON.parse(rawText) as {
      launchReadiness: {
        isReady: boolean
        passedCount: number
        totalCount: number
        items: Array<{ id: string; status: string }>
      }
    }
    expect(snapshot.launchReadiness.isReady).toBe(true)
    expect(snapshot.launchReadiness.passedCount).toBe(6)
    expect(snapshot.launchReadiness.totalCount).toBe(6)
    for (const item of snapshot.launchReadiness.items) {
      expect(item.status).toBe('ok')
    }
  })
})
