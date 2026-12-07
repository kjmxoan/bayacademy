import type { GlobalConfig } from 'payload'

import { isAdminField, siteSettingsAccess } from '@/access'

function validatePositiveInteger(value: number | null | undefined): true | string {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    return 'Giá trị phải là số nguyên dương lớn hơn hoặc bằng 1.'
  }
  return true
}

function validateBankBin(value: string | null | undefined): true | string {
  if (!value || value.trim() === '') {
    return true
  }
  if (!/^\d{6}$/.test(value.trim())) {
    return 'Mã BIN ngân hàng phải gồm đúng 6 chữ số theo chuẩn NAPAS.'
  }
  return true
}

export const SiteSettings: GlobalConfig = {
  slug: 'site-settings',
  label: 'Cài đặt hệ thống',
  admin: {
    group: 'Hệ thống',
  },
  access: siteSettingsAccess,
  fields: [
    {
      name: 'siteName',
      type: 'text',
      label: 'Tên website',
      required: true,
      defaultValue: 'BAY Academy',
    },
    {
      name: 'contact',
      type: 'group',
      label: 'Thông tin liên hệ & Mạng xã hội',
      fields: [
        {
          name: 'hotline',
          type: 'text',
          label: 'Hotline',
        },
        {
          name: 'email',
          type: 'email',
          label: 'Email liên hệ',
        },
        {
          name: 'address',
          type: 'textarea',
          label: 'Địa chỉ',
        },
        {
          name: 'zaloUrl',
          type: 'text',
          label: 'Liên kết Zalo',
        },
        {
          name: 'fanpageUrl',
          type: 'text',
          label: 'Liên kết Fanpage Facebook',
        },
        {
          name: 'youtubeUrl',
          type: 'text',
          label: 'Liên kết YouTube',
        },
        {
          name: 'tiktokUrl',
          type: 'text',
          label: 'Liên kết TikTok',
        },
      ],
    },
    {
      name: 'bank',
      type: 'group',
      label: 'Thông tin chuyển khoản VietQR',
      fields: [
        {
          name: 'bankBin',
          type: 'text',
          label: 'Mã ngân hàng (BIN NAPAS)',
          validate: validateBankBin,
          admin: {
            description: 'Mã BIN 6 chữ số theo chuẩn NAPAS, ví dụ 970436 (Vietcombank).',
          },
        },
        {
          name: 'accountNumber',
          type: 'text',
          label: 'Số tài khoản',
        },
        {
          name: 'accountName',
          type: 'text',
          label: 'Tên chủ tài khoản',
          admin: {
            description: 'Viết in hoa không dấu như hiển thị trên tài khoản ngân hàng.',
          },
        },
      ],
    },
    {
      name: 'thresholds',
      type: 'group',
      label: 'Ngưỡng vận hành',
      fields: [
        {
          name: 'waitlistThresholdDefault',
          type: 'number',
          label: 'Ngưỡng gom lớp chờ mặc định',
          required: true,
          defaultValue: 5,
          min: 1,
          validate: validatePositiveInteger,
        },
        {
          name: 'almostFullSeats',
          type: 'number',
          label: 'Ngưỡng báo sắp đủ chỗ',
          required: true,
          defaultValue: 2,
          min: 1,
          validate: validatePositiveInteger,
        },
        {
          name: 'alertNewHours',
          type: 'number',
          label: 'Cảnh báo phiếu mới chưa gọi (giờ)',
          required: true,
          defaultValue: 24,
          min: 1,
          validate: validatePositiveInteger,
        },
        {
          name: 'alertHeldDays',
          type: 'number',
          label: 'Cảnh báo phiếu giữ chỗ chưa thanh toán (ngày)',
          required: true,
          defaultValue: 3,
          min: 1,
          validate: validatePositiveInteger,
        },
      ],
    },
    {
      name: 'features',
      type: 'group',
      label: 'Cờ tính năng (Feature Flags)',
      access: {
        read: isAdminField,
      },
      fields: [
        {
          name: 'store',
          type: 'checkbox',
          label: 'Bật BAY Store',
          required: true,
          defaultValue: false,
          admin: {
            description: 'Mặc định tắt ở giai đoạn 1 (Học viện).',
          },
        },
        {
          name: 'accounts',
          type: 'checkbox',
          label: 'Bật tài khoản học viên',
          required: true,
          defaultValue: false,
        },
        {
          name: 'onlinePayment',
          type: 'checkbox',
          label: 'Bật thanh toán trực tuyến',
          required: true,
          defaultValue: false,
        },
      ],
    },
    {
      name: 'legal',
      type: 'group',
      label: 'Pháp lý & Dữ liệu cá nhân',
      access: {
        read: isAdminField,
      },
      fields: [
        {
          name: 'consentText',
          type: 'textarea',
          label: 'Nội dung đồng ý xử lý dữ liệu cá nhân',
          defaultValue:
            'Tôi đồng ý cho BAY Academy thu thập và xử lý thông tin cá nhân để tư vấn khóa học theo Chính sách bảo mật.',
        },
      ],
    },
  ],
}
