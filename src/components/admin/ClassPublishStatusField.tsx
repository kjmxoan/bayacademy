'use client'

import { SelectInput, useDocumentInfo, useField, useFormFields } from '@payloadcms/ui'
import type { OptionObject, SelectFieldClientProps } from 'payload'
import React, { useCallback, useMemo } from 'react'

import { resolveDisplayedClassPublishStatus } from '@/lib/admin-ui-helpers'

/**
 * UX-10: Custom select field wrapper for `Classes.publishStatus`.
 * When DB stores `NULL` (legacy / default published records), displays the resolved status from
 * `resolvePublishStatus()` ("Đang xuất bản" for published classes, "Bản nháp" for drafts)
 * instead of blank / "Chọn một giá trị", without altering DB schema or prematurely dirtying the form.
 */
export function ClassPublishStatusField(props: SelectFieldClientProps) {
  const { field, path: pathFromProps, readOnly, validate } = props
  const { initialData } = useDocumentInfo()
  const liveDocStatus = useFormFields(([fields]) => fields?._status?.value)

  const options = useMemo<OptionObject[]>(() => {
    return (field.options ?? []).map((opt) =>
      typeof opt === 'string' ? { label: opt, value: opt } : opt,
    )
  }, [field.options])

  const memoizedValidate = useCallback(
    (value: unknown, validationOptions: Record<string, unknown>) => {
      if (typeof validate === 'function') {
        return validate(
          value as never,
          {
            ...validationOptions,
            options,
            required: field.required,
          } as never,
        )
      }
      return true
    },
    [validate, options, field.required],
  )

  const { disabled, path, setValue, showError, value } = useField<string | null | undefined>({
    potentiallyStalePath: pathFromProps,
    validate: memoizedValidate as never,
  })

  const initialRecord =
    initialData && typeof initialData === 'object'
      ? (initialData as Record<string, unknown>)
      : undefined
  const effectiveDocStatus =
    typeof liveDocStatus === 'string' ? liveDocStatus : initialRecord?._status

  const displayedValue = resolveDisplayedClassPublishStatus({
    publishStatus: value,
    _status: effectiveDocStatus,
  })

  const handleChange = useCallback(
    (selected: OptionObject | OptionObject[] | null) => {
      if (readOnly || disabled) {
        return
      }
      if (!selected) {
        return
      }
      const nextValue = Array.isArray(selected) ? selected[0]?.value : selected.value
      if (typeof nextValue === 'string' && nextValue.length > 0) {
        setValue(nextValue)
      }
    },
    [disabled, readOnly, setValue],
  )

  return (
    <div className="bay-class-publish-status-wrap" data-testid="class-publish-status-field">
      <SelectInput
        className={field.admin?.className}
        description={field.admin?.description}
        hasMany={false}
        isClearable={false}
        isSortable={false}
        label={field.label}
        localized={field.localized}
        name={field.name}
        onChange={handleChange as never}
        options={options}
        path={path}
        readOnly={Boolean(readOnly || disabled)}
        required={field.required}
        showError={showError}
        value={displayedValue}
      />
    </div>
  )
}

export default ClassPublishStatusField
