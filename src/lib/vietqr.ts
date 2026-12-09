import QRCode from 'qrcode'

import { formatVnd } from '@/lib/money'

const NAPAS_GUID = 'A000000727'
const NAPAS_SERVICE_ACCOUNT = 'QRIBFTTA'
const ISO_4217_VND = '704'
const ISO_3166_VN = 'VN'

const BANK_BIN_PATTERN = /^\d{6}$/
const ACCOUNT_NUMBER_PATTERN = /^[A-Za-z0-9]{4,25}$/
const CRC_HEX_PATTERN = /^[0-9A-F]{4}$/

/**
 * Common Vietnamese NAPAS bank BINs for human-readable display next to VietQR.
 * Source: NAPAS BIN directory (6-digit codes).
 */
export const NAPAS_BANK_NAMES: Readonly<Record<string, string>> = {
  '970400': 'Saigonbank',
  '970403': 'Sacombank',
  '970405': 'Agribank',
  '970406': 'DongA Bank',
  '970407': 'Techcombank',
  '970408': 'GPBank',
  '970409': 'Bac A Bank',
  '970412': 'PVcomBank',
  '970414': 'OceanBank',
  '970415': 'VietinBank',
  '970416': 'ACB',
  '970418': 'BIDV',
  '970419': 'NCB',
  '970422': 'MB Bank',
  '970423': 'TPBank',
  '970424': 'Shinhan Bank',
  '970425': 'ABBank',
  '970426': 'MSB',
  '970427': 'VietABank',
  '970428': 'Nam A Bank',
  '970429': 'SCB',
  '970430': 'PGBank',
  '970431': 'Eximbank',
  '970432': 'VPBank',
  '970433': 'VietBank',
  '970436': 'Vietcombank',
  '970437': 'HDBank',
  '970438': 'BaoViet Bank',
  '970439': 'Public Bank',
  '970440': 'SeABank',
  '970441': 'VIB',
  '970443': 'SHB',
  '970448': 'OCB',
  '970449': 'LPBank',
  '970452': 'KienlongBank',
  '970454': 'BVBank (Viet Capital)',
  '970458': 'UOB Vietnam',
  '970462': 'Kookmin Bank',
}

export interface VietQrInput {
  bankBin: string
  accountNumber: string
  amountVnd: number
  purpose: string
}

export interface VietQrDisplayData {
  bankBin: string
  bankName: string
  accountNumber: string
  accountName: string
  amountVnd: number
  amountLabel: string
  transferContent: string
  payload: string
  dataUrl: string
  zaloMessage: string
}

export interface BankTransferConfig {
  bankBin: string
  accountNumber: string
  accountName: string
}

/**
 * Standard EMVCo / ISO/IEC 13239 CRC-16/CCITT-FALSE:
 * Polynomial = 0x1021, Init = 0xFFFF, RefIn = false, RefOut = false, XorOut = 0x0000.
 * Check value: computeCrc16CcittFalse("123456789") === "29B1".
 */
export function computeCrc16CcittFalse(input: string): string {
  const bytes = Buffer.from(input, 'utf8')
  let crc = 0xffff

  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff
      } else {
        crc = (crc << 1) & 0xffff
      }
    }
  }

  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function verifyVietQrCrc(payload: string): boolean {
  if (typeof payload !== 'string' || payload.length < 12) {
    return false
  }
  const crcPrefix = payload.slice(-8, -4)
  if (crcPrefix !== '6304') {
    return false
  }
  const actualCrc = payload.slice(-4)
  if (!CRC_HEX_PATTERN.test(actualCrc)) {
    return false
  }
  const expectedCrc = computeCrc16CcittFalse(payload.slice(0, -4))
  return actualCrc === expectedCrc
}

function encodeTlv(tag: string, value: string): string {
  if (!/^\d{2}$/.test(tag)) {
    throw new Error(`Invalid EMVCo tag: ${tag}`)
  }
  const byteLength = Buffer.byteLength(value, 'utf8')
  if (byteLength > 99) {
    throw new Error(`EMVCo TLV value for tag ${tag} exceeds 99 bytes`)
  }
  return `${tag}${String(byteLength).padStart(2, '0')}${value}`
}

/**
 * Sanitizes transfer content to printable ASCII suitable for EMVCo Tag 62.08
 * while preserving alphanumeric characters, spaces, hyphens, and underscores.
 */
export function sanitizeVietQrPurpose(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 _-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50)
}

/**
 * Generates an EMVCo / NAPAS VietQR IBFT 2.0 transfer payload string locally,
 * including the trailing Tag 63 CRC-16/CCITT-FALSE checksum.
 * Never calls external services.
 */
export function buildVietQrPayload(input: VietQrInput): string {
  const bankBin = input.bankBin.trim()
  if (!BANK_BIN_PATTERN.test(bankBin)) {
    throw new Error('Mã BIN ngân hàng NAPAS phải gồm đúng 6 chữ số.')
  }

  const accountNumber = input.accountNumber.trim()
  if (!ACCOUNT_NUMBER_PATTERN.test(accountNumber)) {
    throw new Error('Số tài khoản ngân hàng không hợp lệ (4–25 ký tự chữ/số, không khoảng trắng).')
  }

  if (
    typeof input.amountVnd !== 'number' ||
    !Number.isSafeInteger(input.amountVnd) ||
    input.amountVnd < 0
  ) {
    throw new Error('Số tiền VietQR phải là số nguyên VNĐ không âm.')
  }

  const purpose = sanitizeVietQrPurpose(input.purpose)

  const beneficiaryInfo = encodeTlv('00', bankBin) + encodeTlv('01', accountNumber)
  const merchantAccountInfo =
    encodeTlv('00', NAPAS_GUID) +
    encodeTlv('01', beneficiaryInfo) +
    encodeTlv('02', NAPAS_SERVICE_ACCOUNT)

  const segments: string[] = [
    encodeTlv('00', '01'), // Payload Format Indicator
    encodeTlv('01', input.amountVnd > 0 ? '12' : '11'), // 12 = dynamic (fixed amount), 11 = static
    encodeTlv('38', merchantAccountInfo), // Consumer Presented / NAPAS IBFT 2.0
    encodeTlv('53', ISO_4217_VND), // Transaction Currency: VND (704)
  ]

  if (input.amountVnd > 0) {
    segments.push(encodeTlv('54', String(input.amountVnd)))
  }

  segments.push(encodeTlv('58', ISO_3166_VN)) // Country Code: VN

  if (purpose.length > 0) {
    const additionalData = encodeTlv('08', purpose)
    segments.push(encodeTlv('62', additionalData))
  }

  const bodyWithoutCrc = `${segments.join('')}6304`
  const crc = computeCrc16CcittFalse(bodyWithoutCrc)
  return `${bodyWithoutCrc}${crc}`
}

/**
 * Parses a flat EMVCo TLV string into a tag -> value map (for verification & testing).
 */
export function parseVietQrTlv(payload: string): Record<string, string> {
  const result: Record<string, string> = {}
  let index = 0

  while (index + 4 <= payload.length) {
    const tag = payload.slice(index, index + 2)
    const lengthText = payload.slice(index + 2, index + 4)
    const length = Number.parseInt(lengthText, 10)
    if (!Number.isInteger(length) || length < 0 || index + 4 + length > payload.length) {
      break
    }
    const value = payload.slice(index + 4, index + 4 + length)
    result[tag] = value
    index += 4 + length
  }

  return result
}

/**
 * Generates a PNG data URL locally on the server using the `qrcode` library.
 * Makes zero network calls.
 */
export async function generateVietQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 280,
    type: 'image/png',
  })
}

export function resolveNapasBankName(bankBin: string): string {
  const normalized = bankBin.trim()
  return NAPAS_BANK_NAMES[normalized] ?? `Ngân hàng (BIN ${normalized})`
}

export function parseBankTransferConfig(
  raw:
    | {
        bankBin?: string | null
        accountNumber?: string | null
        accountName?: string | null
      }
    | null
    | undefined,
): BankTransferConfig | null {
  if (!raw) {
    return null
  }
  const bankBin = typeof raw.bankBin === 'string' ? raw.bankBin.trim() : ''
  const accountNumber = typeof raw.accountNumber === 'string' ? raw.accountNumber.trim() : ''
  const accountName = typeof raw.accountName === 'string' ? raw.accountName.trim() : ''

  if (
    !BANK_BIN_PATTERN.test(bankBin) ||
    !ACCOUNT_NUMBER_PATTERN.test(accountNumber) ||
    accountName.length === 0
  ) {
    return null
  }

  return { bankBin, accountNumber, accountName }
}

/**
 * Builds a copy-ready transfer instruction for Zalo/SMS containing ONLY bank details,
 * remaining VND amount, and registration code (never customer name or phone number).
 */
export function buildTransferCopyMessage(params: {
  bankName: string
  bankBin: string
  accountNumber: string
  accountName: string
  amountVnd: number
  registrationCode: string
}): string {
  const amountLabel = formatVnd(params.amountVnd)
  return [
    'Thông tin chuyển khoản học phí BAY Academy:',
    `- Ngân hàng: ${params.bankName} (BIN ${params.bankBin})`,
    `- Số tài khoản: ${params.accountNumber}`,
    `- Chủ tài khoản: ${params.accountName}`,
    `- Số tiền: ${amountLabel}`,
    `- Nội dung chuyển khoản: ${params.registrationCode}`,
  ].join('\n')
}

export async function createRegistrationVietQr(params: {
  bank: BankTransferConfig
  amountVnd: number
  registrationCode: string
}): Promise<VietQrDisplayData> {
  const transferContent = sanitizeVietQrPurpose(params.registrationCode)
  const payload = buildVietQrPayload({
    bankBin: params.bank.bankBin,
    accountNumber: params.bank.accountNumber,
    amountVnd: params.amountVnd,
    purpose: transferContent,
  })
  const dataUrl = await generateVietQrDataUrl(payload)
  const bankName = resolveNapasBankName(params.bank.bankBin)
  const amountLabel = formatVnd(params.amountVnd)

  return {
    bankBin: params.bank.bankBin,
    bankName,
    accountNumber: params.bank.accountNumber,
    accountName: params.bank.accountName,
    amountVnd: params.amountVnd,
    amountLabel,
    transferContent,
    payload,
    dataUrl,
    zaloMessage: buildTransferCopyMessage({
      bankName,
      bankBin: params.bank.bankBin,
      accountNumber: params.bank.accountNumber,
      accountName: params.bank.accountName,
      amountVnd: params.amountVnd,
      registrationCode: transferContent,
    }),
  }
}
