'use client'

import { useFormFields } from '@payloadcms/ui'
import React from 'react'

import { BANK_VIETQR_WARNING_MESSAGE, isBankVietQrIncomplete } from '@/lib/footer-business'

/**
 * UX-12: Non-blocking amber warning displayed in the "Thanh toán" tab of SiteSettings
 * whenever bankBin, accountNumber, or accountName is empty.
 */
export function SiteSettingsBankWarningField() {
  const bank = useFormFields(([fields]) => ({
    bankBin: typeof fields['bank.bankBin']?.value === 'string' ? fields['bank.bankBin'].value : '',
    accountNumber:
      typeof fields['bank.accountNumber']?.value === 'string'
        ? fields['bank.accountNumber'].value
        : '',
    accountName:
      typeof fields['bank.accountName']?.value === 'string' ? fields['bank.accountName'].value : '',
  }))

  if (!isBankVietQrIncomplete(bank)) {
    return null
  }

  return (
    <div role="status" className="bay-bank-warning-box" data-testid="site-settings-bank-warning">
      <span className="bay-bank-warning-icon" aria-hidden="true">
        !
      </span>
      <span className="bay-bank-warning-text">{BANK_VIETQR_WARNING_MESSAGE}</span>
    </div>
  )
}
