import { describe, expect, it, vi } from 'vitest'

import {
  buildRegistrationAdminUrl,
  escapeTelegramHtml,
  escapeTelegramHtmlAttr,
  formatRegistrationTelegramMessage,
  notifyRegistrationViaTelegram,
  type RegistrationTelegramEvent,
  sendTelegramMessage,
  TELEGRAM_MAX_RETRIES,
  TELEGRAM_TIMEOUT_MS,
} from '@/lib/notify/telegram'

describe('E5-11 — Telegram notification formatting, HTML escaping, PII guard & retry/timeout', () => {
  it('escapes HTML special characters safely for Telegram HTML parse_mode', () => {
    expect(escapeTelegramHtml('Flycam <Pro> & "FPV" > 100%')).toBe(
      'Flycam &lt;Pro&gt; &amp; "FPV" &gt; 100%',
    )
    expect(escapeTelegramHtmlAttr('https://bay.vn/?a=1&b="2"<3>')).toBe(
      'https://bay.vn/?a=1&amp;b=&quot;2&quot;&lt;3&gt;',
    )
  })

  it('builds admin registration link from public site URL', () => {
    expect(buildRegistrationAdminUrl(42, 'https://bayacademy.com.vn/')).toBe(
      'https://bayacademy.com.vn/admin/collections/registrations/42',
    )
    expect(buildRegistrationAdminUrl(7, 'http://localhost:3000')).toBe(
      'http://localhost:3000/admin/collections/registrations/7',
    )
  })

  it('formats Vietnamese messages for public_new, public_resubmit, and manual_created with zero customer PII', () => {
    // Pass extra customer PII fields via cast to verify strict allow-list exclusion
    const dirtyPublicEvent = {
      event: 'public_new',
      registrationId: 101,
      code: 'BAY-2612-ABCD',
      type: 'class',
      courseTitle: 'Khóa Flycam <Pro> & FPV',
      className: 'Flycam <Pro> · K01',
      source: 'web',
      fullName: 'Nguyễn Văn Bảo Mật',
      phone: '0912345678',
      email: 'secret@example.com',
      zalo: 'zalo_secret_99',
      note: 'Ghi chú riêng tư của khách không được gửi lên Telegram',
    } as unknown as RegistrationTelegramEvent

    const publicMsg = formatRegistrationTelegramMessage(
      dirtyPublicEvent,
      'https://bayacademy.com.vn',
    )

    expect(publicMsg).toContain('Phiếu đăng ký mới')
    expect(publicMsg).toContain('<code>BAY-2612-ABCD</code>')
    expect(publicMsg).toContain('Đăng ký lớp')
    expect(publicMsg).toContain('Khóa Flycam &lt;Pro&gt; &amp; FPV')
    expect(publicMsg).toContain('Flycam &lt;Pro&gt; · K01')
    expect(publicMsg).toContain('Website')
    expect(publicMsg).toContain(
      'href="https://bayacademy.com.vn/admin/collections/registrations/101"',
    )

    // Strict PII check: NONE of customer name, phone, email, zalo, or note may appear
    expect(publicMsg).not.toContain('Nguyễn Văn Bảo Mật')
    expect(publicMsg).not.toContain('0912345678')
    expect(publicMsg).not.toContain('secret@example.com')
    expect(publicMsg).not.toContain('zalo_secret_99')
    expect(publicMsg).not.toContain('Ghi chú riêng tư')

    const resubmitMsg = formatRegistrationTelegramMessage(
      {
        event: 'public_resubmit',
        registrationId: 102,
        code: 'BAY-2612-WXYZ',
        type: 'waitlist',
        courseTitle: 'Khóa Dù Lượn',
        preferredLocationName: 'Cơ sở Đà Nẵng',
        preferredMonth: '2027-03',
        source: 'web',
      },
      'https://bayacademy.com.vn',
    )
    expect(resubmitMsg).toContain('Khách gửi lại')
    expect(resubmitMsg).toContain('<code>BAY-2612-WXYZ</code>')
    expect(resubmitMsg).toContain('Chờ đợt sau')
    expect(resubmitMsg).toContain('Cơ sở Đà Nẵng')
    expect(resubmitMsg).toContain('Tháng 03/2027')

    const manualMsg = formatRegistrationTelegramMessage(
      {
        event: 'manual_created',
        registrationId: 103,
        code: 'BAY-2612-MNOP',
        type: 'early_bird',
        courseTitle: 'Khóa Chứng Chỉ UAV',
        preferredLocationName: 'Cơ sở Hà Nội',
        source: 'zalo',
        createdByStaffName: 'Nguyễn <Lan>',
      },
      'https://bayacademy.com.vn',
    )
    expect(manualMsg).toContain('Nhân viên Nguyễn &lt;Lan&gt; tạo')
    expect(manualMsg).toContain('<code>BAY-2612-MNOP</code>')
    expect(manualMsg).toContain('Đăng ký sớm')
    expect(manualMsg).toContain('Zalo')
    expect(manualMsg).toContain('Cơ sở Hà Nội')
  })

  it('skips silently without calling fetch when bot token or chat ID is missing', async () => {
    const fetchMock = vi.fn()
    const res = await sendTelegramMessage({
      text: 'Test',
      token: '',
      chatId: '-100123',
      fetchImpl: fetchMock as unknown as typeof fetch,
    })

    expect(res).toEqual({ ok: true, skipped: true, attempts: 0 })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('retries up to 2 times on network errors (3 total attempts) and uses 5s timeout default', async () => {
    expect(TELEGRAM_TIMEOUT_MS).toBe(5_000)
    expect(TELEGRAM_MAX_RETRIES).toBe(2)

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network down 1'))
      .mockRejectedValueOnce(new TypeError('network down 2'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )

    const res = await sendTelegramMessage({
      text: '<b>Hello</b>',
      token: '123:secret-token',
      chatId: '-100999',
      retryDelayMs: 0,
      fetchImpl: fetchMock as unknown as typeof fetch,
    })

    expect(res).toEqual({ ok: true, skipped: false, attempts: 3, status: 200 })
    expect(fetchMock).toHaveBeenCalledTimes(3)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.telegram.org/bot123:secret-token/sendMessage')
    expect(init.method).toBe('POST')
    expect(init.signal).toBeDefined()
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    expect(body.chat_id).toBe('-100999')
    expect(body.parse_mode).toBe('HTML')
    expect(body.text).toBe('<b>Hello</b>')
  })

  it('aborts hung requests after timeout, never throws, and never logs bot token or PII', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })
    })

    try {
      const res = await notifyRegistrationViaTelegram(
        {
          event: 'public_new',
          registrationId: 55,
          code: 'BAY-2612-TIME',
          type: 'class',
          courseTitle: 'Khóa Flycam',
          className: 'Flycam · K01',
          source: 'web',
        },
        {
          token: '999:SUPER_SECRET_TOKEN',
          chatId: '-100888',
          siteUrl: 'https://bayacademy.com.vn',
          timeoutMs: 25,
          retryDelayMs: 0,
          maxRetries: 1,
          fetchImpl: fetchMock as unknown as typeof fetch,
        },
      )

      expect(res.ok).toBe(false)
      expect(res.attempts).toBe(2)
      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(warnSpy).toHaveBeenCalledTimes(1)
      const logged = String(warnSpy.mock.calls[0]?.[0] ?? '')
      expect(logged).toContain('BAY-2612-TIME')
      expect(logged).not.toContain('SUPER_SECRET_TOKEN')
    } finally {
      warnSpy.mockRestore()
    }
  })
})
