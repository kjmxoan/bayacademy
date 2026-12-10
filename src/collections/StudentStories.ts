import { type CollectionConfig, ValidationError } from 'payload'

import { contentAccess, isEditorOrAdminField, isStaffField } from '@/access'
import { ADMIN_GROUPS } from '@/collections/admin-groups'
import { validateStudentStoryPublishConsent } from '@/domain/story/consent'
import { createVideosField } from '@/fields/videos'
import { createSlugRedirectAfterChangeHook } from '@/hooks/redirects'
import {
  createRevalidateAfterChangeHook,
  createRevalidateAfterDeleteHook,
} from '@/hooks/revalidate'
import { createSeoFallbackBeforeValidateHook } from '@/hooks/seo'
import {
  createAllowSlugChangeField,
  createSlugBeforeValidateHook,
  createSlugLockedField,
} from '@/hooks/slug'
import { tryNormalizePhone } from '@/lib/phone'
import { type DateInput, toUtcIso } from '@/lib/time'

function isDateInput(value: unknown): value is DateInput {
  return value instanceof Date || typeof value === 'string' || typeof value === 'number'
}

export const StudentStories: CollectionConfig = {
  slug: 'student-stories',
  labels: {
    singular: 'Câu chuyện học viên',
    plural: 'Câu chuyện học viên',
  },
  admin: {
    useAsTitle: 'title',
    defaultColumns: ['title', 'studentName', 'course', 'consentConfirmed', '_status'],
    group: ADMIN_GROUPS.CONTENT,
    description:
      'Hành trình học viên đi làm job thực tế sau khóa học. Chỉ xuất bản được khi đã có xác nhận đồng ý của học viên (BR-STY-01).',
  },
  versions: {
    drafts: true,
  },
  access: contentAccess,
  hooks: {
    beforeValidate: [
      createSlugBeforeValidateHook({
        sourceField: 'title',
        shouldLockSlug: (data) => data._status === 'published',
        urlCollection: 'student-stories',
      }),
      createSeoFallbackBeforeValidateHook({
        titleField: 'title',
        descriptionField: 'summary',
        imageField: 'avatar',
      }),
      ({ collection, data, originalDoc, req }) => {
        if (!data) {
          return data
        }

        const originalRecord =
          originalDoc && typeof originalDoc === 'object'
            ? (originalDoc as Record<string, unknown>)
            : undefined

        const effectiveStatus =
          typeof data._status === 'string'
            ? data._status
            : typeof originalRecord?._status === 'string'
              ? originalRecord._status
              : 'draft'
        const effectiveConsentConfirmed =
          data.consentConfirmed !== undefined
            ? data.consentConfirmed
            : originalRecord?.consentConfirmed
        const effectiveConsentNote =
          data.consentNote !== undefined ? data.consentNote : originalRecord?.consentNote

        const consentCheck = validateStudentStoryPublishConsent({
          status: effectiveStatus,
          consentConfirmed: effectiveConsentConfirmed,
          consentNote: effectiveConsentNote,
        })
        if (!consentCheck.valid) {
          throw new ValidationError({
            collection: collection.slug,
            errors: [{ message: consentCheck.message, path: consentCheck.field }],
            req,
          })
        }

        if (
          data.studentPhone !== undefined &&
          data.studentPhone !== null &&
          data.studentPhone !== ''
        ) {
          const normalizedPhone = tryNormalizePhone(String(data.studentPhone))
          if (!normalizedPhone) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [
                {
                  message: 'Số điện thoại học viên không hợp lệ (ví dụ: 0912345678).',
                  path: 'studentPhone',
                },
              ],
              req,
            })
          }
          data.studentPhone = normalizedPhone
        }

        if (
          data.publishedAt !== undefined &&
          data.publishedAt !== null &&
          data.publishedAt !== ''
        ) {
          if (!isDateInput(data.publishedAt)) {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Thời điểm xuất bản không hợp lệ.', path: 'publishedAt' }],
              req,
            })
          }
          try {
            data.publishedAt = toUtcIso(data.publishedAt)
          } catch {
            throw new ValidationError({
              collection: collection.slug,
              errors: [{ message: 'Thời điểm xuất bản không hợp lệ.', path: 'publishedAt' }],
              req,
            })
          }
        } else if (
          effectiveStatus === 'published' &&
          !originalRecord?.publishedAt &&
          (data.publishedAt === undefined || data.publishedAt === null || data.publishedAt === '')
        ) {
          data.publishedAt = toUtcIso(new Date())
        }

        return data
      },
    ],
    afterChange: [
      createSlugRedirectAfterChangeHook('student-stories'),
      createRevalidateAfterChangeHook('student-stories'),
    ],
    afterDelete: [createRevalidateAfterDeleteHook('student-stories')],
  },
  fields: [
    {
      name: 'title',
      type: 'text',
      label: 'Tiêu đề câu chuyện',
      required: true,
      admin: {
        description: 'Tiêu đề nổi bật (ví dụ: "Anh Minh — từ người mới đến phi công FPV sự kiện").',
      },
    },
    {
      name: 'slug',
      type: 'text',
      label: 'Đường dẫn (Slug)',
      required: true,
      unique: true,
      index: true,
      admin: {
        description:
          'Đường dẫn định danh duy nhất. Tự sinh từ tiêu đề; khóa vĩnh viễn sau lần đầu xuất bản.',
      },
    },
    createSlugLockedField(),
    createAllowSlugChangeField(),
    {
      name: 'studentName',
      type: 'text',
      label: 'Tên học viên',
      required: true,
      admin: {
        description:
          'Tên học viên hiển thị công khai trên câu chuyện (theo đúng phạm vi đã đồng ý).',
      },
    },
    {
      name: 'studentPhone',
      type: 'text',
      label: 'Số điện thoại học viên (nội bộ)',
      index: true,
      access: {
        read: isStaffField,
        create: isEditorOrAdminField,
        update: isEditorOrAdminField,
      },
      admin: {
        description:
          'Tùy chọn lưu SĐT nội bộ để liên kết xử lý yêu cầu gỡ/xóa dữ liệu theo BR-STY-01 và BR-PRV-02. Tuyệt đối không hiển thị công khai.',
      },
    },
    {
      name: 'student',
      type: 'relationship',
      relationTo: 'people',
      label: 'Hồ sơ cựu học viên',
      admin: {
        description: 'Tùy chọn liên kết tới hồ sơ chi tiết trong Đội ngũ & Nhân sự.',
      },
    },
    {
      name: 'avatar',
      type: 'upload',
      relationTo: 'media',
      label: 'Ảnh đại diện học viên',
      admin: {
        description:
          'Chọn từ Thư viện media (bắt buộc có alt tiếng Việt; dùng làm ảnh OG mặc định).',
      },
    },
    {
      name: 'course',
      type: 'relationship',
      relationTo: 'courses',
      label: 'Khóa học đã học',
      required: true,
      index: true,
      admin: {
        description:
          'Khóa học gốc để tự động hiển thị câu chuyện này trên trang khóa học (course.stories).',
      },
    },
    {
      name: 'class',
      type: 'relationship',
      relationTo: 'classes',
      label: 'Lớp / Đợt học',
      admin: {
        description: 'Tùy chọn gắn với đợt khai giảng cụ thể mà học viên đã tham gia.',
      },
    },
    {
      name: 'outcomeHeadline',
      type: 'text',
      label: 'Kết quả nổi bật sau khóa học',
      required: true,
      admin: {
        description: 'Tóm tắt 1 dòng kết quả hoặc job thực tế học viên làm được sau tốt nghiệp.',
      },
    },
    {
      name: 'summary',
      type: 'textarea',
      label: 'Tóm tắt ngắn',
      admin: {
        description: 'Đoạn giới thiệu 1–2 câu cho thẻ câu chuyện và làm mô tả SEO mặc định.',
      },
    },
    {
      name: 'body',
      type: 'richText',
      label: 'Nội dung câu chuyện',
      admin: {
        description: 'Hành trình học tập, quá trình thực hành và dự án thực tế học viên đã làm.',
      },
    },
    createVideosField(),
    {
      name: 'gallery',
      type: 'array',
      label: 'Bộ ảnh sản phẩm / hậu trường',
      admin: {
        description: 'Hình ảnh thực tế do học viên quay chụp hoặc ảnh hậu trường làm job.',
      },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: 'media',
          label: 'Hình ảnh',
          required: true,
          admin: {
            description: 'Chọn từ Thư viện media (bắt buộc có mô tả alt tiếng Việt).',
          },
        },
        {
          name: 'caption',
          type: 'text',
          label: 'Chú thích ảnh',
          admin: {
            description: 'Mô tả ngắn cho bức ảnh (tùy chọn).',
          },
        },
      ],
    },
    {
      name: 'consentConfirmed',
      type: 'checkbox',
      label: 'Đã xác nhận có sự đồng ý của học viên',
      defaultValue: false,
      admin: {
        description:
          'Bắt buộc bật trước khi xuất bản (BR-STY-01). Nếu chưa có xác nhận chỉ được lưu bản nháp.',
      },
    },
    {
      name: 'consentNote',
      type: 'text',
      label: 'Ghi chú nguồn xác nhận đồng ý',
      admin: {
        description:
          'Ghi rõ kênh và ngày học viên đồng ý (ví dụ: "Tin nhắn Zalo ngày 07/12/2026"). Bắt buộc khi xuất bản.',
      },
    },
    {
      name: 'publishedAt',
      type: 'date',
      label: 'Thời điểm xuất bản',
      index: true,
      admin: {
        date: {
          pickerAppearance: 'dayAndTime',
          displayFormat: 'HH:mm dd/MM/yyyy',
        },
        description: 'Lưu UTC. Tự điền thời điểm xuất bản lần đầu nếu để trống.',
      },
    },
  ],
}
