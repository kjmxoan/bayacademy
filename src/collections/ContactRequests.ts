import { type CollectionConfig, type FieldAccess, ValidationError } from 'payload'

import { contactRequestAccess, isAdminUser } from '@/access'
import { ADMIN_GROUPS, hideUnlessConsultantOrAdmin } from '@/collections/admin-groups'
import {
  CONTACT_FULL_NAME_MAX_LENGTH,
  CONTACT_FULL_NAME_MIN_LENGTH,
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_RELATED_CODE_MAX_LENGTH,
  CONTACT_REQUEST_SOURCE_OPTIONS,
  CONTACT_REQUEST_STATUS_LABELS,
  CONTACT_REQUEST_STATUS_OPTIONS,
  CONTACT_REQUEST_TYPE_OPTIONS,
  type ContactRequestStatus,
  CONTACT_SUBJECT_MAX_LENGTH,
  CONTACT_SUBJECT_MIN_LENGTH,
  generateContactRequestCode,
  isValidContactRequestCode,
} from '@/domain/contact'
import { isAnonymizedPhoneHash } from '@/domain/privacy'
import { tryNormalizePhone } from '@/lib/phone'
import { toUtcIso } from '@/lib/time'

const MAX_CODE_GENERATION_ATTEMPTS = 5

const nobodyField: FieldAccess = () => false
const adminOnlyField: FieldAccess = ({ req }) => isAdminUser(req.user)

function resolveActorDisplayName(user: unknown): string {
  if (!user || typeof user !== 'object') {
    return 'Khách gửi từ website'
  }
  const u = user as { id?: number | string; name?: unknown; email?: unknown }
  const name = typeof u.name === 'string' ? u.name.trim() : ''
  const email = typeof u.email === 'string' ? u.email.trim() : ''
  if (name && email) {
    return `${name} (${email})`
  }
  return name || email || `Nhân viên #${String(u.id ?? '')}`
}

function resolveActorId(user: unknown): number | null {
  if (!user || typeof user !== 'object' || !('id' in user)) {
    return null
  }
  const raw = (user as { id?: unknown }).id
  if (typeof raw === 'number' && Number.isInteger(raw) && raw > 0) {
    return raw
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw)) {
    return Number(raw)
  }
  return null
}

function makeFieldValidationError(field: string, message: string): ValidationError {
  return new ValidationError({
    collection: 'contact-requests',
    errors: [{ path: field, message }],
  })
}

export const ContactRequests: CollectionConfig = {
  slug: 'contact-requests',
  labels: {
    singular: 'Yêu cầu liên hệ',
    plural: 'Yêu cầu liên hệ',
  },
  admin: {
    useAsTitle: 'code',
    defaultColumns: [
      'code',
      'type',
      'status',
      'fullName',
      'phone',
      'subject',
      'assignedTo',
      'createdAt',
    ],
    group: ADMIN_GROUPS.ENROLLMENT,
    hideAPIURL: true,
    hidden: hideUnlessConsultantOrAdmin,
    description:
      'Tiếp nhận yêu cầu liên hệ và khiếu nại gửi từ website, phân công tư vấn viên và ghi nhật ký xử lý.',
  },
  access: contactRequestAccess,
  hooks: {
    beforeValidate: [
      async ({ data, operation, originalDoc, req, context }) => {
        if (!data) {
          return data
        }

        const nowIso = toUtcIso(new Date())

        // 1. Auto-generate immutable LH-YYMM-XXXX code on create; preserve on update
        if (operation === 'create') {
          let generatedCode: string | null = null
          const requestedCode =
            typeof data.code === 'string' && isValidContactRequestCode(data.code)
              ? data.code.trim()
              : null

          if (requestedCode && context?.allowExplicitCode === true) {
            generatedCode = requestedCode
          } else {
            for (let attempt = 0; attempt < MAX_CODE_GENERATION_ATTEMPTS; attempt += 1) {
              const candidate = generateContactRequestCode()
              const existing = await req.payload.find({
                collection: 'contact-requests',
                where: { code: { equals: candidate } },
                limit: 1,
                depth: 0,
                overrideAccess: true,
                req,
              })
              if (existing.totalDocs === 0) {
                generatedCode = candidate
                break
              }
            }
          }

          if (!generatedCode) {
            throw makeFieldValidationError(
              'code',
              'Không thể tạo mã yêu cầu liên hệ duy nhất. Vui lòng thử lại.',
            )
          }
          data.code = generatedCode
          if (!data.status) {
            data.status = 'new'
          }
          if (!data.source) {
            data.source = 'web'
          }
          if (!data.type) {
            data.type = 'contact'
          }

          // Require personal data consent on create
          if (data.consentConfirmed !== true) {
            throw makeFieldValidationError(
              'consentConfirmed',
              'Vui lòng xác nhận đồng ý xử lý dữ liệu cá nhân.',
            )
          }
          if (!data.consentAt) {
            data.consentAt = nowIso
          }
        } else if (originalDoc?.code) {
          data.code = originalDoc.code
        }

        // 2. Validate fullName
        const effectiveFullName =
          data.fullName !== undefined ? data.fullName : originalDoc?.fullName
        if (typeof effectiveFullName === 'string') {
          const trimmedName = effectiveFullName.trim()
          if (trimmedName.length < CONTACT_FULL_NAME_MIN_LENGTH) {
            throw makeFieldValidationError(
              'fullName',
              `Họ và tên phải có ít nhất ${CONTACT_FULL_NAME_MIN_LENGTH} ký tự.`,
            )
          }
          if (trimmedName.length > CONTACT_FULL_NAME_MAX_LENGTH) {
            throw makeFieldValidationError(
              'fullName',
              `Họ và tên không được vượt quá ${CONTACT_FULL_NAME_MAX_LENGTH} ký tự.`,
            )
          }
          if (data.fullName !== undefined) {
            data.fullName = trimmedName
          }
        }

        // 3. Normalize VN mobile phone (allow anonymized hash during privacy anonymization)
        const allowAnonymized = context?.allowPrivacyAnonymize === true
        if (data.phone !== undefined) {
          const rawPhone = typeof data.phone === 'string' ? data.phone.trim() : ''
          if (allowAnonymized && isAnonymizedPhoneHash(rawPhone)) {
            data.phone = rawPhone
          } else {
            const normalized = tryNormalizePhone(rawPhone)
            if (!normalized) {
              throw makeFieldValidationError(
                'phone',
                'Số điện thoại di động Việt Nam không hợp lệ (ví dụ: 0919 789 683).',
              )
            }
            data.phone = normalized
          }
        }

        // 4. Validate subject & message length (<= 2000 chars)
        if (data.subject !== undefined && typeof data.subject === 'string') {
          const trimmedSubject = data.subject.trim()
          if (trimmedSubject.length < CONTACT_SUBJECT_MIN_LENGTH) {
            throw makeFieldValidationError(
              'subject',
              `Tiêu đề phải có ít nhất ${CONTACT_SUBJECT_MIN_LENGTH} ký tự.`,
            )
          }
          if (trimmedSubject.length > CONTACT_SUBJECT_MAX_LENGTH) {
            throw makeFieldValidationError(
              'subject',
              `Tiêu đề không được vượt quá ${CONTACT_SUBJECT_MAX_LENGTH} ký tự.`,
            )
          }
          data.subject = trimmedSubject
        }

        if (data.message !== undefined && typeof data.message === 'string') {
          const trimmedMessage = data.message.trim()
          if (trimmedMessage.length === 0) {
            throw makeFieldValidationError('message', 'Vui lòng nhập nội dung yêu cầu.')
          }
          if (trimmedMessage.length > CONTACT_MESSAGE_MAX_LENGTH) {
            throw makeFieldValidationError(
              'message',
              `Nội dung không được vượt quá ${CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('vi-VN')} ký tự.`,
            )
          }
          data.message = trimmedMessage
        }

        // 5. relatedRegistrationCode is strictly for complaints only
        const effectiveType = (data.type ?? originalDoc?.type ?? 'contact') as string
        if (effectiveType !== 'complaint') {
          data.relatedRegistrationCode = null
        } else if (
          data.relatedRegistrationCode !== undefined &&
          typeof data.relatedRegistrationCode === 'string'
        ) {
          const cleanedCode = data.relatedRegistrationCode.trim().toUpperCase()
          if (cleanedCode.length > CONTACT_RELATED_CODE_MAX_LENGTH) {
            throw makeFieldValidationError(
              'relatedRegistrationCode',
              `Mã phiếu đăng ký không được vượt quá ${CONTACT_RELATED_CODE_MAX_LENGTH} ký tự.`,
            )
          }
          data.relatedRegistrationCode = cleanedCode.length > 0 ? cleanedCode : null
        }

        return data
      },
    ],
    beforeChange: [
      ({ data, operation, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const nowIso = toUtcIso(new Date())
        const actorId = resolveActorId(req.user)
        const actorName = resolveActorDisplayName(req.user)
        const nextStatus = (data.status ?? originalDoc?.status ?? 'new') as ContactRequestStatus

        if (operation === 'create') {
          const initialLabel = CONTACT_REQUEST_STATUS_LABELS[nextStatus] ?? nextStatus
          data.statusHistory = [
            {
              fromStatus: null,
              toStatus: nextStatus,
              ...(actorId !== null ? { actor: actorId } : {}),
              actorName,
              at: nowIso,
              note: `Tạo mới yêu cầu với trạng thái "${initialLabel}".`,
            },
          ]

          if ((nextStatus === 'resolved' || nextStatus === 'closed') && !data.resolvedAt) {
            data.resolvedAt = nowIso
          }
          return data
        }

        // Preserve existing immutable audit history and append entry when status changes
        const prevHistory = Array.isArray(originalDoc?.statusHistory)
          ? originalDoc.statusHistory
          : []
        const prevStatus = (originalDoc?.status ?? 'new') as ContactRequestStatus

        if (data.status && data.status !== prevStatus) {
          const fromLabel = CONTACT_REQUEST_STATUS_LABELS[prevStatus] ?? prevStatus
          const toLabel = CONTACT_REQUEST_STATUS_LABELS[nextStatus] ?? nextStatus
          data.statusHistory = [
            ...prevHistory,
            {
              fromStatus: prevStatus,
              toStatus: nextStatus,
              ...(actorId !== null ? { actor: actorId } : {}),
              actorName,
              at: nowIso,
              note: `Chuyển trạng thái từ "${fromLabel}" sang "${toLabel}".`,
            },
          ]

          if (
            (nextStatus === 'resolved' || nextStatus === 'closed') &&
            !data.resolvedAt &&
            !originalDoc?.resolvedAt
          ) {
            data.resolvedAt = nowIso
          }
        } else {
          data.statusHistory = prevHistory
        }

        return data
      },
    ],
  },
  fields: [
    {
      name: 'code',
      type: 'text',
      label: 'Mã yêu cầu',
      required: true,
      unique: true,
      index: true,
      access: {
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Mã yêu cầu tự động sinh theo định dạng LH-YYMM-XXXX.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          label: 'Loại yêu cầu',
          required: true,
          defaultValue: 'contact',
          index: true,
          options: [...CONTACT_REQUEST_TYPE_OPTIONS],
          admin: {
            width: '50%',
            description: 'Phân loại yêu cầu liên hệ chung hoặc khiếu nại dịch vụ.',
          },
        },
        {
          name: 'status',
          type: 'select',
          label: 'Trạng thái xử lý',
          required: true,
          defaultValue: 'new',
          index: true,
          options: [...CONTACT_REQUEST_STATUS_OPTIONS],
          admin: {
            width: '50%',
            description: 'Mọi lần đổi trạng thái đều được tự động ghi vào nhật ký bên dưới.',
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'fullName',
          type: 'text',
          label: 'Họ và tên',
          required: true,
          admin: {
            width: '50%',
            description: 'Họ và tên đầy đủ của khách hàng gửi yêu cầu.',
          },
        },
        {
          name: 'phone',
          type: 'text',
          label: 'Số điện thoại',
          required: true,
          index: true,
          admin: {
            width: '50%',
            description: 'Số điện thoại di động Việt Nam đã chuẩn hóa.',
          },
        },
      ],
    },
    {
      name: 'email',
      type: 'email',
      label: 'Email',
      admin: {
        description: 'Địa chỉ email liên hệ (nếu khách hàng cung cấp).',
      },
    },
    {
      name: 'relatedRegistrationCode',
      type: 'text',
      label: 'Mã phiếu đăng ký liên quan',
      admin: {
        condition: (data) => data?.type === 'complaint',
        description: 'Chỉ áp dụng cho yêu cầu khiếu nại (ví dụ: BAY-2612-ABCD).',
      },
    },
    {
      name: 'subject',
      type: 'text',
      label: 'Tiêu đề',
      required: true,
      admin: {
        description: 'Tóm tắt ngắn gọn nội dung liên hệ hoặc khiếu nại.',
      },
    },
    {
      name: 'message',
      type: 'textarea',
      label: 'Nội dung yêu cầu',
      required: true,
      maxLength: CONTACT_MESSAGE_MAX_LENGTH,
      admin: {
        description: 'Nội dung chi tiết khách hàng gửi (tối đa 2.000 ký tự).',
      },
    },
    {
      name: 'internalNote',
      type: 'textarea',
      label: 'Ghi chú nội bộ',
      admin: {
        description: 'Ghi chú xử lý dành riêng cho tư vấn viên và quản trị viên.',
      },
    },
    {
      name: 'assignedTo',
      type: 'relationship',
      relationTo: 'users',
      label: 'Người phụ trách',
      index: true,
      access: {
        update: adminOnlyField,
      },
      filterOptions: {
        and: [{ active: { equals: true } }, { roles: { in: ['admin', 'consultant'] } }],
      },
      admin: {
        position: 'sidebar',
        description: 'Quản trị viên có thể phân công nhân viên phụ trách xử lý yêu cầu này.',
      },
    },
    {
      name: 'resolvedAt',
      type: 'date',
      label: 'Thời điểm giải quyết',
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Tự động ghi nhận khi chuyển sang trạng thái Đã giải quyết hoặc Đã đóng.',
      },
    },
    {
      name: 'anonymizedAt',
      type: 'date',
      label: 'Thời điểm ẩn danh',
      access: {
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        position: 'sidebar',
        readOnly: true,
        description: 'Tự động ghi nhận khi dữ liệu cá nhân được ẩn danh theo yêu cầu chủ thể.',
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'consentConfirmed',
          type: 'checkbox',
          label: 'Đã đồng ý xử lý dữ liệu cá nhân',
          required: true,
          defaultValue: false,
          access: {
            update: nobodyField,
          },
          admin: {
            width: '50%',
            description: 'Xác nhận khách hàng đã đồng ý chính sách xử lý dữ liệu cá nhân.',
          },
        },
        {
          name: 'consentAt',
          type: 'date',
          label: 'Thời điểm đồng ý',
          access: {
            update: nobodyField,
          },
          admin: {
            width: '50%',
            readOnly: true,
            description: 'Thời điểm hệ thống ghi nhận sự đồng ý của khách hàng.',
          },
        },
      ],
    },
    {
      name: 'source',
      type: 'select',
      label: 'Nguồn tiếp nhận',
      required: true,
      defaultValue: 'web',
      options: [...CONTACT_REQUEST_SOURCE_OPTIONS],
      admin: {
        position: 'sidebar',
        description: 'Kênh tiếp nhận yêu cầu từ khách hàng.',
      },
    },
    {
      name: 'utm',
      type: 'group',
      label: 'Thông tin chiến dịch (UTM)',
      admin: {
        description: 'Thông số đo lường nguồn truy cập kèm theo đường dẫn nếu có.',
      },
      fields: [
        {
          name: 'source',
          type: 'text',
          label: 'Nguồn chiến dịch',
          admin: {
            description: 'Giá trị nguồn truy cập (ví dụ: facebook, google).',
          },
        },
        {
          name: 'medium',
          type: 'text',
          label: 'Kênh chiến dịch',
          admin: {
            description: 'Giá trị kênh tiếp thị (ví dụ: cpc, organic).',
          },
        },
        {
          name: 'campaign',
          type: 'text',
          label: 'Tên chiến dịch',
          admin: {
            description: 'Tên chiến dịch quảng bá đang theo dõi.',
          },
        },
      ],
    },
    {
      name: 'statusHistory',
      type: 'array',
      label: 'Nhật ký thay đổi trạng thái',
      access: {
        create: nobodyField,
        update: nobodyField,
      },
      admin: {
        readOnly: true,
        description: 'Tự động ghi lại mỗi khi yêu cầu được tạo hoặc thay đổi trạng thái xử lý.',
      },
      fields: [
        {
          name: 'fromStatus',
          type: 'select',
          label: 'Từ trạng thái',
          options: [...CONTACT_REQUEST_STATUS_OPTIONS],
          admin: {
            description: 'Trạng thái trước khi cập nhật.',
          },
        },
        {
          name: 'toStatus',
          type: 'select',
          label: 'Sang trạng thái',
          required: true,
          options: [...CONTACT_REQUEST_STATUS_OPTIONS],
          admin: {
            description: 'Trạng thái mới sau khi cập nhật.',
          },
        },
        {
          name: 'actor',
          type: 'relationship',
          relationTo: 'users',
          label: 'Người thực hiện',
          admin: {
            description: 'Tài khoản quản trị hoặc tư vấn viên thực hiện thao tác.',
          },
        },
        {
          name: 'actorName',
          type: 'text',
          label: 'Tên người thực hiện',
          admin: {
            description: 'Tên hiển thị của người tạo hoặc người cập nhật trạng thái.',
          },
        },
        {
          name: 'at',
          type: 'date',
          label: 'Thời điểm',
          required: true,
          admin: {
            description: 'Thời điểm ghi nhận thay đổi trạng thái.',
          },
        },
        {
          name: 'note',
          type: 'text',
          label: 'Nội dung thay đổi',
          admin: {
            description: 'Tóm tắt tự động về bước chuyển trạng thái.',
          },
        },
      ],
    },
  ],
}
