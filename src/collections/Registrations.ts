import { type CollectionConfig, Forbidden, ValidationError } from 'payload'

import {
  hasAnyRole,
  isAdminField,
  isAdminOrConsultantField,
  isAdminUser,
  isConsultantUser,
  nobodyField,
  registrationAccess,
} from '@/access'
import { ADMIN_GROUPS, hideUnlessConsultantOrAdmin } from '@/collections/admin-groups'
import { isAnonymizedPhoneHash } from '@/domain/privacy/types'
import {
  generateRegistrationCode,
  isValidPreferredMonth,
  isValidRegistrationCode,
  REGISTRATION_CODE_MAX_RETRIES,
  validateRegistrationFullName,
  validateRegistrationNote,
} from '@/domain/registration'
import { isValidVnd } from '@/lib/money'
import { tryNormalizePhone } from '@/lib/phone'
import { extractRelationId } from '@/lib/seo'
import { type DateInput, toUtcIso } from '@/lib/time'

export const REGISTRATION_TYPE_OPTIONS = [
  { label: 'Đăng ký lớp cụ thể', value: 'class' },
  { label: 'Chờ đợt sau', value: 'waitlist' },
  { label: 'Đăng ký sớm', value: 'early_bird' },
]

export const REGISTRATION_STATUS_OPTIONS = [
  { label: 'Mới tiếp nhận', value: 'NEW' },
  { label: 'Đã liên hệ', value: 'CONTACTED' },
  { label: 'Đang chờ lớp', value: 'WAITING' },
  { label: 'Đã giữ chỗ', value: 'HELD' },
  { label: 'Đã thanh toán', value: 'PAID' },
  { label: 'Hoàn thành khóa học', value: 'COMPLETED' },
  { label: 'Đã hủy', value: 'CANCELLED' },
]

export const REGISTRATION_SOURCE_OPTIONS = [
  { label: 'Website (Biểu mẫu trực tuyến)', value: 'web' },
  { label: 'Gọi điện thoại', value: 'phone' },
  { label: 'Nhắn tin Zalo', value: 'zalo' },
  { label: 'Facebook (Tin nhắn / Bình luận)', value: 'facebook' },
  { label: 'Nhập tay từ quản trị', value: 'manual' },
  { label: 'Đến trực tiếp', value: 'walk_in' },
  { label: 'Nguồn khác', value: 'other' },
]

export const PREFERRED_SLOT_OPTIONS = [
  { label: 'Cuối tuần (Thứ 7 – Chủ Nhật)', value: 'weekend' },
  { label: 'Ngày thường (Thứ 2 – Thứ 6)', value: 'weekday' },
  { label: 'Linh hoạt theo lịch lớp', value: 'flexible' },
]

export const REGISTRATION_CANCEL_REASON_OPTIONS = [
  { label: 'Tin rác / Sai số điện thoại', value: 'spam' },
  { label: 'Khách không còn nhu cầu học', value: 'no_longer_interested' },
  { label: 'Không phù hợp lịch khai giảng', value: 'schedule_conflict' },
  { label: 'Đã xử lý hoàn học phí', value: 'refunded' },
  { label: 'Lý do khác', value: 'other' },
]

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

function validateOptionalVnd(value: number | null | undefined): true | string {
  if (value === null || value === undefined) {
    return true
  }
  if (!isValidVnd(value)) {
    return 'Học phí phải thu phải là số nguyên VNĐ không âm.'
  }
  return true
}

export const Registrations: CollectionConfig = {
  slug: 'registrations',
  labels: {
    singular: 'Phiếu đăng ký',
    plural: 'Phiếu đăng ký',
  },
  admin: {
    useAsTitle: 'code',
    defaultColumns: [
      'code',
      'fullName',
      'phone',
      'course',
      'type',
      'status',
      'assignedTo',
      'lastActivityAt',
    ],
    group: ADMIN_GROUPS.ENROLLMENT,
    hidden: hideUnlessConsultantOrAdmin,
    description:
      'Quản lý phiếu đăng ký học và danh sách chờ. Chỉ Quản trị viên và Tư vấn viên được phép truy cập.',
    components: {
      views: {
        list: {
          Component: './components/admin/RegistrationListView#RegistrationListView',
        },
        edit: {
          default: {
            Component: './components/admin/RegistrationDetailView#RegistrationDetailView',
            tab: {
              label: 'Tổng quan phiếu',
            },
          },
          form: {
            Component: './components/admin/RegistrationFullFormView#RegistrationFullFormView',
            path: '/form',
            tab: {
              label: 'Chỉnh sửa đầy đủ',
              href: '/form',
              order: 100,
            },
          },
        },
      },
    },
  },
  defaultSort: '-lastActivityAt',
  access: registrationAccess,
  hooks: {
    beforeOperation: [
      async ({ args, operation, req }) => {
        if (operation !== 'create' && operation !== 'update') {
          return args
        }
        if (
          args.overrideAccess ||
          !req.user ||
          isAdminUser(req.user) ||
          req.context?.allowAssignmentChange === true
        ) {
          return args
        }

        const rawData =
          args.data && typeof args.data === 'object' ? (args.data as Record<string, unknown>) : null
        if (!rawData || !('assignedTo' in rawData) || rawData.assignedTo === undefined) {
          return args
        }

        // E5-06 #2: Block consultants from assigning to others or mutating assignedTo directly via API
        // BEFORE field-level access silently strips the field, ensuring a strict HTTP 403 Forbidden.
        if (operation === 'create') {
          const targetAssigneeId = extractRelationId(rawData.assignedTo)
          if (targetAssigneeId !== undefined && String(targetAssigneeId) !== String(req.user.id)) {
            throw new Forbidden(req.t)
          }
          return args
        }

        const targetDocId = 'id' in args ? args.id : undefined
        if (typeof targetDocId !== 'string' && typeof targetDocId !== 'number') {
          throw new Forbidden(req.t)
        }

        const existingDoc = await req.payload
          .findByID({
            collection: 'registrations',
            id: targetDocId,
            depth: 0,
            overrideAccess: true,
            req,
          })
          .catch(() => null)

        const existingAssigneeId = extractRelationId(existingDoc?.assignedTo)
        const nextAssigneeId = extractRelationId(rawData.assignedTo)
        if (String(existingAssigneeId ?? '') !== String(nextAssigneeId ?? '')) {
          throw new Forbidden(req.t)
        }

        return args
      },
    ],
    beforeValidate: [
      async ({ collection, data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const errors: Array<{ message: string; path: string }> = []

        if (operation === 'update' && req.context?.allowStatusTransition !== true) {
          const originalRecord =
            originalDoc && typeof originalDoc === 'object'
              ? (originalDoc as Record<string, unknown>)
              : null
          const originalStatus = originalRecord?.status
          if (originalStatus !== undefined && data.status !== originalStatus) {
            data.status = originalStatus
          }
          // BR-REG-05 / BR-REG-06: Prevent bypassing transactional seat release/switch by mutating class on HELD/PAID tickets
          if (
            (originalStatus === 'HELD' || originalStatus === 'PAID') &&
            data.class !== undefined
          ) {
            const originalClassId = extractRelationId(originalRecord?.class)
            const nextClassId = extractRelationId(data.class)
            if (String(originalClassId ?? '') !== String(nextClassId ?? '')) {
              data.class = originalRecord?.class ?? null
            }
          }
        }

        if (operation === 'create') {
          const allowInitialStatus = req.context?.allowInitialStatus === true
          if (!allowInitialStatus) {
            data.status = 'NEW'
          }

          const allowCustomCode = req.context?.allowCustomCode === true
          if (allowCustomCode && typeof data.code === 'string' && data.code.trim().length > 0) {
            const trimmedCode = data.code.trim().toUpperCase()
            if (!isValidRegistrationCode(trimmedCode)) {
              errors.push({
                message: 'Mã phiếu phải theo định dạng BAY-YYMM-XXXX (không dùng O, 0, I, 1).',
                path: 'code',
              })
            } else {
              data.code = trimmedCode
            }
          } else {
            const codeGenerator =
              typeof req.context?.registrationCodeGenerator === 'function'
                ? (req.context.registrationCodeGenerator as () => string)
                : () => generateRegistrationCode()

            let generated = ''
            for (let attempt = 0; attempt < REGISTRATION_CODE_MAX_RETRIES; attempt += 1) {
              const candidate = codeGenerator()
              const existing = await req.payload.find({
                collection: 'registrations',
                where: { code: { equals: candidate } },
                limit: 1,
                depth: 0,
                overrideAccess: true,
                req,
              })
              if (existing.docs.length === 0) {
                generated = candidate
                break
              }
            }
            if (!generated) {
              errors.push({
                message: 'Không thể tạo mã phiếu duy nhất. Vui lòng thử lại.',
                path: 'code',
              })
            } else {
              data.code = generated
            }
          }

          const hasConsentAt =
            data.consentAt !== undefined && data.consentAt !== null && data.consentAt !== ''
          if (data.consentConfirmed !== true && !hasConsentAt) {
            errors.push({
              message: 'Khách hàng bắt buộc xác nhận đồng ý xử lý dữ liệu cá nhân.',
              path: 'consentConfirmed',
            })
          } else {
            data.consentConfirmed = true
            if (!hasConsentAt) {
              data.consentAt = toUtcIso(new Date())
            }
          }

          const hasLastActivityAt =
            data.lastActivityAt !== undefined &&
            data.lastActivityAt !== null &&
            data.lastActivityAt !== ''
          if (!hasLastActivityAt) {
            data.lastActivityAt = hasConsentAt ? data.consentAt : toUtcIso(new Date())
          }
        }

        if (data.phone !== undefined && data.phone !== null && data.phone !== '') {
          const rawPhone = String(data.phone).trim()
          const originalPhone =
            originalDoc && typeof originalDoc === 'object'
              ? (originalDoc as Record<string, unknown>).phone
              : undefined
          const allowHash =
            req.context?.allowPrivacyAnonymize === true ||
            (operation === 'update' &&
              typeof originalPhone === 'string' &&
              isAnonymizedPhoneHash(originalPhone) &&
              rawPhone === originalPhone)

          if (allowHash && isAnonymizedPhoneHash(rawPhone)) {
            data.phone = rawPhone
          } else {
            const normalized = tryNormalizePhone(rawPhone)
            if (!normalized) {
              errors.push({
                message: 'Số điện thoại di động Việt Nam không hợp lệ (ví dụ: 0912345678).',
                path: 'phone',
              })
            } else {
              data.phone = normalized
            }
          }
        }

        if (
          data.preferredMonth !== undefined &&
          data.preferredMonth !== null &&
          data.preferredMonth !== ''
        ) {
          if (
            typeof data.preferredMonth !== 'string' ||
            !isValidPreferredMonth(data.preferredMonth)
          ) {
            errors.push({
              message: 'Tháng mong muốn phải theo định dạng YYYY-MM (ví dụ: 2027-01).',
              path: 'preferredMonth',
            })
          } else {
            data.preferredMonth = data.preferredMonth.trim()
          }
        }

        if (data.certificateNumber !== undefined) {
          if (data.certificateNumber === null) {
            data.certificateNumber = null
          } else if (typeof data.certificateNumber === 'string') {
            const trimmedCert = data.certificateNumber.trim()
            if (trimmedCert.length === 0) {
              data.certificateNumber = null
            } else if (trimmedCert.length > 64) {
              errors.push({
                message: 'Số chứng chỉ tối đa 64 ký tự.',
                path: 'certificateNumber',
              })
            } else {
              data.certificateNumber = trimmedCert
            }
          } else {
            errors.push({
              message: 'Số chứng chỉ không hợp lệ.',
              path: 'certificateNumber',
            })
          }
        }

        const dateFields = [
          'consentAt',
          'lastActivityAt',
          'nextFollowUpAt',
          'heldAt',
          'paidAt',
          'cancelledAt',
          'anonymizedAt',
        ] as const
        for (const fieldName of dateFields) {
          const rawVal = data[fieldName]
          if (rawVal === undefined || rawVal === null || rawVal === '') {
            continue
          }
          if (!isDateInput(rawVal)) {
            errors.push({
              message: 'Thời điểm ngày giờ không hợp lệ.',
              path: fieldName,
            })
            continue
          }
          try {
            data[fieldName] = toUtcIso(rawVal)
          } catch {
            errors.push({
              message: 'Thời điểm ngày giờ không hợp lệ.',
              path: fieldName,
            })
          }
        }

        // BR-REG-07 / E5-06: Consultants may never mutate assignedTo directly (even if overrideAccess is passed with req.user)
        if (req.user && !isAdminUser(req.user) && req.context?.allowAssignmentChange !== true) {
          if (operation === 'create') {
            const targetAssigneeId = extractRelationId(data.assignedTo)
            if (
              targetAssigneeId !== undefined &&
              String(targetAssigneeId) !== String(req.user.id)
            ) {
              throw new Forbidden(req.t)
            }
          } else if (operation === 'update' && data.assignedTo !== undefined) {
            const originalAssigneeId = extractRelationId(
              originalDoc && typeof originalDoc === 'object'
                ? (originalDoc as Record<string, unknown>).assignedTo
                : undefined,
            )
            const nextAssigneeId = extractRelationId(data.assignedTo)
            if (String(originalAssigneeId ?? '') !== String(nextAssigneeId ?? '')) {
              throw new Forbidden(req.t)
            }
          }
        }

        // E5-06 #3 & #5: Ensure any newly assigned user is active and has admin/consultant role
        if (data.assignedTo !== undefined && data.assignedTo !== null) {
          const originalAssigneeId = extractRelationId(
            originalDoc && typeof originalDoc === 'object'
              ? (originalDoc as Record<string, unknown>).assignedTo
              : undefined,
          )
          const targetAssigneeId = extractRelationId(data.assignedTo)
          const isChangingAssignee =
            operation === 'create' ||
            String(originalAssigneeId ?? '') !== String(targetAssigneeId ?? '')

          if (isChangingAssignee && targetAssigneeId !== undefined) {
            const assigneeUser = await req.payload
              .findByID({
                collection: 'users',
                id: targetAssigneeId,
                depth: 0,
                overrideAccess: true,
                req,
              })
              .catch(() => null)

            if (!assigneeUser) {
              errors.push({
                message: 'Người phụ trách được chọn không tồn tại.',
                path: 'assignedTo',
              })
            } else if (assigneeUser.active === false) {
              errors.push({
                message: 'Không thể phân công phiếu cho tài khoản đã bị vô hiệu hóa.',
                path: 'assignedTo',
              })
            } else if (!hasAnyRole(assigneeUser, ['admin', 'consultant'])) {
              errors.push({
                message: 'Người phụ trách phải có vai trò Quản trị viên hoặc Tư vấn viên.',
                path: 'assignedTo',
              })
            }
          }
        }

        if (errors.length > 0) {
          throw new ValidationError({
            collection: collection.slug,
            errors,
            req,
          })
        }

        return data
      },
    ],
  },
  fields: [
    {
      name: 'assignmentPanel',
      type: 'ui',
      label: 'Phân công phụ trách',
      admin: {
        position: 'sidebar',
        components: {
          Field: './components/admin/RegistrationAssignmentField#RegistrationAssignmentField',
        },
      },
    },
    {
      name: 'statusTransitionPanel',
      type: 'ui',
      label: 'Chuyển trạng thái phiếu',
      admin: {
        position: 'sidebar',
        components: {
          Field: './components/admin/RegistrationTransitionField#RegistrationTransitionField',
        },
      },
    },
    {
      name: 'certificateNumber',
      type: 'text',
      label: 'Số chứng chỉ',
      unique: true,
      index: true,
      access: {
        create: isAdminField,
        update: isAdminField,
      },
      admin: {
        position: 'sidebar',
        description:
          'Số chứng chỉ cấp sau khi hoàn thành khóa học (duy nhất khi có giá trị, chỉ Quản trị viên sửa).',
      },
    },
    {
      name: 'paymentPanel',
      type: 'ui',
      label: 'Thanh toán & VietQR',
      admin: {
        components: {
          Field: './components/admin/RegistrationPaymentField#RegistrationPaymentField',
        },
      },
    },
    {
      name: 'code',
      type: 'text',
      label: 'Mã phiếu đăng ký',
      required: true,
      unique: true,
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Mã phiếu duy nhất dạng BAY-YYMM-XXXX (tự tạo khi lưu phiếu, dùng làm nội dung chuyển khoản học phí).',
      },
    },
    {
      name: 'type',
      type: 'select',
      label: 'Loại phiếu',
      required: true,
      defaultValue: 'class',
      options: REGISTRATION_TYPE_OPTIONS,
      admin: {
        description: 'Phân loại khách chọn lớp cụ thể, đăng ký chờ đợt sau hoặc đăng ký sớm.',
      },
    },
    {
      name: 'status',
      type: 'select',
      label: 'Trạng thái phiếu',
      required: true,
      defaultValue: 'NEW',
      index: true,
      options: REGISTRATION_STATUS_OPTIONS,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description:
          'Trạng thái xử lý hiện tại của phiếu. Chỉ thay đổi qua các nút chuyển trạng thái hợp lệ ở màn hình chi tiết.',
      },
    },
    {
      name: 'fullName',
      type: 'text',
      label: 'Họ và tên khách hàng',
      required: true,
      validate: validateRegistrationFullName,
      admin: {
        description: 'Họ tên học viên hoặc người đăng ký (từ 2 đến 80 ký tự).',
      },
    },
    {
      name: 'phone',
      type: 'text',
      label: 'Số điện thoại',
      required: true,
      index: true,
      admin: {
        description: 'Số điện thoại di động Việt Nam, tự chuẩn hóa về dạng 0xxxxxxxxx.',
      },
    },
    {
      name: 'email',
      type: 'email',
      label: 'Email liên hệ',
      admin: {
        description: 'Địa chỉ email của khách hàng (tùy chọn).',
      },
    },
    {
      name: 'zalo',
      type: 'text',
      label: 'Tài khoản / SĐT Zalo',
      admin: {
        description: 'Số hoặc tên tài khoản Zalo dùng để tư vấn viên liên hệ (nếu khác SĐT chính).',
      },
    },
    {
      name: 'student',
      type: 'relationship',
      relationTo: 'students',
      label: 'Tài khoản học viên',
      index: true,
      access: {
        create: isAdminOrConsultantField,
        update: isAdminOrConsultantField,
      },
      admin: {
        description:
          'Tài khoản học viên gắn với phiếu này (tự gắn khi học viên đăng nhập gửi form, hoặc nhân sự gắn thủ công).',
      },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      label: 'Khóa học quan tâm',
      required: true,
      index: true,
      admin: {
        description: 'Khóa học mà khách hàng đăng ký hoặc chờ mở lớp.',
      },
    },
    {
      name: 'class',
      type: 'relationship',
      relationTo: 'classes',
      label: 'Lớp học / Đợt khai giảng',
      index: true,
      admin: {
        description: 'Đợt lớp khách chọn hoặc đang giữ chỗ (có thể để trống với phiếu chờ).',
      },
    },
    {
      name: 'preferredLocation',
      type: 'relationship',
      relationTo: 'locations',
      label: 'Địa điểm học mong muốn',
      admin: {
        description: 'Khu vực/sân bay khách mong muốn học (dùng để gom nhóm lớp chờ).',
      },
    },
    {
      name: 'preferredMonth',
      type: 'text',
      label: 'Tháng dự kiến học (YYYY-MM)',
      index: true,
      admin: {
        description: 'Tháng khách mong muốn tham gia, định dạng YYYY-MM (để trống nếu linh hoạt).',
      },
    },
    {
      name: 'preferredSlot',
      type: 'select',
      label: 'Khung thời gian mong muốn',
      options: PREFERRED_SLOT_OPTIONS,
      admin: {
        description:
          'Khung thời gian học thuận tiện của khách hàng (cuối tuần, ngày thường, linh hoạt).',
      },
    },
    {
      name: 'assignedTo',
      type: 'relationship',
      relationTo: 'users',
      label: 'Tư vấn viên phụ trách',
      index: true,
      access: {
        read: isAdminOrConsultantField,
        create: ({ req, data }) => {
          if (isAdminUser(req.user)) {
            return true
          }
          if (!isConsultantUser(req.user)) {
            return false
          }
          const targetAssigneeId = extractRelationId(data?.assignedTo)
          return targetAssigneeId === undefined || String(targetAssigneeId) === String(req.user?.id)
        },
        update: isAdminField,
      },
      filterOptions: {
        and: [
          {
            active: {
              equals: true,
            },
          },
          {
            roles: {
              in: ['admin', 'consultant'],
            },
          },
        ],
      },
      admin: {
        description:
          'Nhân sự phụ trách chăm sóc phiếu. Dùng khu "Phân công phụ trách" để Nhận phiếu, Trả phiếu hoặc Chuyển phiếu kèm lịch sử.',
      },
    },
    {
      name: 'source',
      type: 'select',
      label: 'Nguồn tiếp nhận',
      required: true,
      defaultValue: 'web',
      index: true,
      options: REGISTRATION_SOURCE_OPTIONS,
      admin: {
        description:
          'Kênh khách hàng để lại thông tin đăng ký (website, gọi điện, Zalo, nhập tay).',
      },
    },
    {
      name: 'utm',
      type: 'group',
      label: 'Thông số chiến dịch (UTM)',
      access: {
        read: isAdminOrConsultantField,
      },
      admin: {
        description: 'Thông tin nguồn chiến dịch tiếp thị khi khách gửi form từ website.',
      },
      fields: [
        {
          name: 'source',
          type: 'text',
          label: 'Nguồn chiến dịch (UTM Source)',
          admin: {
            description: 'Ví dụ: facebook, google, youtube.',
          },
        },
        {
          name: 'medium',
          type: 'text',
          label: 'Kênh tiếp thị (UTM Medium)',
          admin: {
            description: 'Ví dụ: cpc, social, referral.',
          },
        },
        {
          name: 'campaign',
          type: 'text',
          label: 'Tên chiến dịch (UTM Campaign)',
          admin: {
            description: 'Tên chiến dịch quảng cáo hoặc chương trình tuyển sinh.',
          },
        },
      ],
    },
    {
      name: 'consentConfirmed',
      type: 'checkbox',
      label: 'Khách đã đồng ý xử lý dữ liệu cá nhân',
      required: true,
      defaultValue: false,
      admin: {
        description: 'Bắt buộc xác nhận trước khi tiếp nhận thông tin cá nhân của khách hàng.',
      },
    },
    {
      name: 'consentAt',
      type: 'date',
      label: 'Thời điểm xác nhận đồng ý',
      required: true,
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description:
          'Thời điểm khách đồng ý (theo giờ Việt Nam). Tự ghi nhận thời điểm hiện tại nếu để trống khi tạo phiếu.',
      },
    },
    {
      name: 'note',
      type: 'textarea',
      label: 'Ghi chú của khách hàng',
      validate: validateRegistrationNote,
      admin: {
        description: 'Yêu cầu hoặc câu hỏi do khách hàng cung cấp (tối đa 1.000 ký tự).',
      },
    },
    {
      name: 'internalNote',
      type: 'textarea',
      label: 'Ghi chú nội bộ',
      access: {
        read: isAdminOrConsultantField,
      },
      admin: {
        description:
          'Ghi chú riêng của tư vấn viên và quản trị viên trong quá trình chăm sóc khách.',
      },
    },
    {
      name: 'lastActivityAt',
      type: 'date',
      label: 'Hoạt động gần nhất',
      required: true,
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description:
          'Thời điểm tương tác mới nhất (gửi biểu mẫu, gọi tư vấn, đổi trạng thái). Danh sách phiếu mặc định sắp xếp mới nhất trước.',
      },
    },
    {
      name: 'nextFollowUpAt',
      type: 'date',
      label: 'Lịch hẹn gọi lại',
      index: true,
      access: {
        read: isAdminOrConsultantField,
      },
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description:
          'Thời điểm cần gọi lại tư vấn khách hàng (dùng cho nhắc việc trên Bảng điều khiển).',
      },
    },
    {
      name: 'amountDueVnd',
      type: 'number',
      label: 'Học phí phải thu (VNĐ)',
      min: 0,
      validate: validateOptionalVnd,
      access: {
        update: isAdminField,
      },
      admin: {
        description:
          'Số tiền học phí nguyên VNĐ (tự lấy theo lớp lúc giữ chỗ; chỉ Quản trị viên được điều chỉnh).',
      },
    },
    {
      name: 'heldAt',
      type: 'date',
      label: 'Thời điểm giữ chỗ',
      index: true,
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Tự động ghi nhận khi phiếu chuyển sang trạng thái Đã giữ chỗ.',
      },
    },
    {
      name: 'paidAt',
      type: 'date',
      label: 'Thời điểm hoàn tất thanh toán',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Tự động ghi nhận khi phiếu chuyển sang trạng thái Đã thanh toán.',
      },
    },
    {
      name: 'needsRefundOrTransfer',
      type: 'checkbox',
      label: 'Cần xử lý hoàn tiền / chuyển lớp',
      defaultValue: false,
      index: true,
      access: {
        update: isAdminField,
      },
      admin: {
        description:
          'Tự động đánh dấu khi lớp của phiếu Đã thanh toán bị hủy. Dùng để hiển thị trong danh sách cảnh báo "Cần xử lý hoàn tiền/chuyển lớp"; chỉ Quản trị viên được bỏ đánh dấu sau khi đã xử lý.',
      },
    },
    {
      name: 'cancelledAt',
      type: 'date',
      label: 'Thời điểm hủy phiếu',
      access: {
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Tự động ghi nhận khi phiếu chuyển sang trạng thái Đã hủy.',
      },
    },
    {
      name: 'cancelReasonType',
      type: 'select',
      label: 'Nhóm lý do hủy phiếu',
      options: REGISTRATION_CANCEL_REASON_OPTIONS,
      access: {
        read: isAdminOrConsultantField,
      },
      admin: {
        description: 'Phân loại nguyên nhân hủy phiếu phục vụ thống kê tuyển sinh.',
      },
    },
    {
      name: 'cancelReason',
      type: 'textarea',
      label: 'Chi tiết lý do hủy phiếu',
      access: {
        read: isAdminOrConsultantField,
      },
      admin: {
        description: 'Mô tả cụ thể lý do hủy phiếu hoặc ghi chú xử lý hoàn tiền.',
      },
    },
    {
      name: 'anonymizedAt',
      type: 'date',
      label: 'Thời điểm ẩn danh dữ liệu',
      index: true,
      access: {
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'dd/MM/yyyy HH:mm',
        },
        description: 'Tự động ghi nhận khi Quản trị viên ẩn danh thông tin cá nhân của phiếu.',
      },
    },
  ],
}
