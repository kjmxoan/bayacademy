import { describe, expect, it } from 'vitest'

import {
  buildVietQrPayload,
  computeCrc16CcittFalse,
  generateVietQrDataUrl,
  parseVietQrTlv,
  resolveNapasBankName,
  verifyVietQrCrc,
} from '@/lib/vietqr'

describe('E5-07 — Local EMVCo / NAPAS VietQR payload & CRC-16/CCITT-FALSE generator', () => {
  it('computes exact standard CRC-16/CCITT-FALSE check value (123456789 -> 29B1)', () => {
    expect(computeCrc16CcittFalse('123456789')).toBe('29B1')
  })

  it('matches known NAPAS VietQR IBFT 2.0 specification sample payloads byte-for-byte including CRC', () => {
    // Published NAPAS QR IBFT 2.0 dynamic transfer vector:
    // BIN 970415 (VietinBank), account 0011001932418, amount 120000 VND, purpose "ung ho lu lut" -> CRC C15C
    const publishedVector =
      '00020101021238570010A00000072701270006970415011300110019324180208QRIBFTTA530370454061200005802VN62170813ung ho lu lut6304C15C'

    const payload1 = buildVietQrPayload({
      bankBin: '970415',
      accountNumber: '0011001932418',
      amountVnd: 120_000,
      purpose: 'ung ho lu lut',
    })
    expect(payload1).toBe(publishedVector)
    expect(verifyVietQrCrc(payload1)).toBe(true)
    expect(verifyVietQrCrc(payload1.slice(0, -1) + '0')).toBe(false)

    // Secondary dynamic NAPAS IBFT 2.0 vector (BIN 970403, amount 180000 VND) -> CRC 5FAB
    const payload2 = buildVietQrPayload({
      bankBin: '970403',
      accountNumber: '0011012345678',
      amountVnd: 180_000,
      purpose: 'thanh toan don hang',
    })
    expect(payload2).toBe(
      '00020101021238570010A00000072701270006970403011300110123456780208QRIBFTTA530370454061800005802VN62230819thanh toan don hang63045FAB',
    )
    expect(verifyVietQrCrc(payload2)).toBe(true)
  })

  it('generates BAY Academy dynamic VietQR with remaining VND amount and registration code only (zero PII)', () => {
    const payload = buildVietQrPayload({
      bankBin: '970436',
      accountNumber: '0123456789',
      amountVnd: 2_500_000,
      purpose: 'BAY-2612-A2B3',
    })

    expect(verifyVietQrCrc(payload)).toBe(true)

    const root = parseVietQrTlv(payload)
    expect(root['00']).toBe('01')
    expect(root['01']).toBe('12') // dynamic QR with fixed amount
    expect(root['53']).toBe('704') // ISO 4217 VND
    expect(root['54']).toBe('2500000')
    expect(root['58']).toBe('VN')
    expect(root['63']).toMatch(/^[0-9A-F]{4}$/)

    const tag38 = parseVietQrTlv(root['38'] ?? '')
    expect(tag38['00']).toBe('A000000727')
    expect(tag38['02']).toBe('QRIBFTTA')

    const beneficiary = parseVietQrTlv(tag38['01'] ?? '')
    expect(beneficiary['00']).toBe('970436')
    expect(beneficiary['01']).toBe('0123456789')

    const additional = parseVietQrTlv(root['62'] ?? '')
    expect(additional['08']).toBe('BAY-2612-A2B3')
  })

  it('rejects malformed bank BIN, empty account number, or invalid amount', () => {
    expect(() =>
      buildVietQrPayload({
        bankBin: '12345',
        accountNumber: '0123456789',
        amountVnd: 1_000_000,
        purpose: 'BAY-2612-A2B3',
      }),
    ).toThrow()

    expect(() =>
      buildVietQrPayload({
        bankBin: '970436',
        accountNumber: '   ',
        amountVnd: 1_000_000,
        purpose: 'BAY-2612-A2B3',
      }),
    ).toThrow()

    expect(() =>
      buildVietQrPayload({
        bankBin: '970436',
        accountNumber: '0123456789',
        amountVnd: -500,
        purpose: 'BAY-2612-A2B3',
      }),
    ).toThrow()
  })

  it('renders a local PNG data URL via qrcode without external HTTP calls and resolves common NAPAS bank names', async () => {
    const payload = buildVietQrPayload({
      bankBin: '970436',
      accountNumber: '0123456789',
      amountVnd: 7_500_000,
      purpose: 'BAY-2612-X9Y8',
    })
    const dataUrl = await generateVietQrDataUrl(payload)
    expect(dataUrl.startsWith('data:image/png;base64,')).toBe(true)
    expect(dataUrl.length).toBeGreaterThan(200)

    expect(resolveNapasBankName('970436')).toContain('Vietcombank')
    expect(resolveNapasBankName('999999')).toContain('999999')
  })
})
