'use server'

import config from '@payload-config'
import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { getPayload } from 'payload'

import type { HeroSecondaryCtaMode } from '@/lib/home-props'
import {
  addHomepageSlotItem,
  HomepageEditorError,
  loadHomepageEditorData,
  loadHomepageSelectableDocs,
  removeHomepageSlotItem,
  reorderHomepageBlocks,
  toggleHomepageHeroBackdropMedia,
  toggleHomepageSlotEnabled,
  updateHomepageCampaignConfig,
  updateHomepageExploreItems,
  updateHomepageHeroMedia,
  updateHomepageHeroSecondaryCta,
  updateHomepageProofConfig,
  updateHomepageSlotItem,
  updateHomepageSlotSettings,
  updateHomepageTrustStats,
} from '@/lib/homepage-editor'
import type {
  HomepageEditorViewData,
  HomepageSelectableDocOption,
  HomepageTrustStatItem,
  SlotMode,
} from '@/lib/homepage-editor-shared'

export type HomepageEditorActionResult =
  { ok: true; data: HomepageEditorViewData; message?: string } | { ok: false; error: string }

export type HomepageSelectableDocsActionResult =
  { ok: true; docs: HomepageSelectableDocOption[] } | { ok: false; error: string }

function formatActionError(err: unknown): string {
  if (err instanceof HomepageEditorError) {
    return err.message
  }
  if (err && typeof err === 'object') {
    const payloadErr = err as {
      data?: { errors?: Array<{ message?: unknown }> }
      status?: unknown
      message?: unknown
    }
    const firstFieldMessage = payloadErr.data?.errors?.[0]?.message
    if (typeof firstFieldMessage === 'string' && firstFieldMessage.trim().length > 0) {
      return firstFieldMessage
    }
    if (payloadErr.status === 403) {
      return 'Bạn không có quyền chỉnh sửa Trang chủ.'
    }
    if (typeof payloadErr.message === 'string' && payloadErr.message.trim().length > 0) {
      return payloadErr.message
    }
  }
  return 'Đã xảy ra lỗi khi lưu cấu hình Trang chủ. Vui lòng thử lại.'
}

async function getAuthenticatedContext() {
  const payload = await getPayload({ config })
  const requestHeaders = await headers()
  const { user } = await payload.auth({ headers: requestHeaders })
  return { payload, user }
}

function safeRevalidateAdminHomepage(): void {
  try {
    revalidatePath('/admin/trang-chu')
  } catch {
    // Ignore outside Next.js server request context
  }
}

export async function refreshHomepageEditorAction(): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function toggleHomepageSlotAction(input: {
  slotId: number | string
  enabled: boolean
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await toggleHomepageSlotEnabled(payload, {
      user,
      slotId: input.slotId,
      enabled: input.enabled,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return {
      ok: true,
      data,
      message: input.enabled
        ? 'Đã bật hiển thị khối trên trang chủ.'
        : 'Đã tạm ẩn khối trên trang chủ.',
    }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function toggleHeroBackdropMediaAction(input: {
  slotId: number | string
  showBackdropMedia: boolean
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await toggleHomepageHeroBackdropMedia(payload, {
      user,
      slotId: input.slotId,
      showBackdropMedia: input.showBackdropMedia,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return {
      ok: true,
      data,
      message: input.showBackdropMedia
        ? 'Đã bật hiển thị ảnh/video nền ở Hero.'
        : 'Đã ẩn ảnh/video nền — Hero chỉ hiển thị nền FPV Horizon đầy đủ độ sáng.',
    }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHeroSecondaryCtaAction(input: {
  slotId: number | string
  heroSecondaryCta: HeroSecondaryCtaMode
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageHeroSecondaryCta(payload, {
      user,
      slotId: input.slotId,
      heroSecondaryCta: input.heroSecondaryCta,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return {
      ok: true,
      data,
      message: 'Đã lưu nút phụ của hero và cập nhật trang chủ.',
    }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageSlotSettingsAction(input: {
  slotId: number | string
  title?: string | null
  subtitle?: string | null
  mode: SlotMode
  limit: number | string
  enabled: boolean
  showBackdropMedia?: boolean
  heroSecondaryCta?: HeroSecondaryCtaMode
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageSlotSettings(payload, {
      user,
      slotId: input.slotId,
      title: input.title,
      subtitle: input.subtitle,
      mode: input.mode,
      limit: input.limit,
      enabled: input.enabled,
      showBackdropMedia: input.showBackdropMedia,
      heroSecondaryCta: input.heroSecondaryCta,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu cài đặt khối.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageHeroMediaAction(input: {
  slotKey: 'home.hero' | 'home.showreel'
  backgroundImageId?: number | string | null
  desktopVideoId: number | string | null
  mobileVideoId: number | string | null
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageHeroMedia(payload, {
      user,
      slotKey: input.slotKey,
      backgroundImageId: input.backgroundImageId,
      desktopVideoId: input.desktopVideoId,
      mobileVideoId: input.mobileVideoId,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu ảnh nền và video nền cho đầu trang.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function loadHomepageSelectableDocsAction(input: {
  collectionSlug: string
}): Promise<HomepageSelectableDocsActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    const docs = await loadHomepageSelectableDocs(payload, {
      user,
      collectionSlug: input.collectionSlug,
    })
    return { ok: true, docs }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function addHomepageSlotItemAction(input: {
  slotId: number | string
  collectionSlug: string
  docId: number | string
  order?: number | string
  enabled?: boolean
  note?: string | null
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await addHomepageSlotItem(payload, {
      user,
      slotId: input.slotId,
      collectionSlug: input.collectionSlug,
      docId: input.docId,
      order: input.order,
      enabled: input.enabled,
      note: input.note,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã thêm nội dung vào khối.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageSlotItemAction(input: {
  placementItemId: number | string
  order?: number | string
  enabled?: boolean
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageSlotItem(payload, {
      user,
      placementItemId: input.placementItemId,
      order: input.order,
      enabled: input.enabled,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã cập nhật mục hiển thị.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function removeHomepageSlotItemAction(input: {
  placementItemId: number | string
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await removeHomepageSlotItem(payload, {
      user,
      placementItemId: input.placementItemId,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã gỡ nội dung khỏi khối.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageTrustStatsAction(input: {
  items: HomepageTrustStatItem[]
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageTrustStats(payload, {
      user,
      items: input.items,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu dải số liệu uy tín và cập nhật trang chủ.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function reorderHomepageBlocksAction(input: {
  orderedSlotKeys: string[]
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await reorderHomepageBlocks(payload, {
      user,
      orderedSlotKeys: input.orderedSlotKeys,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã cập nhật thứ tự các khối trên trang chủ.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageCampaignAction(input: {
  slotId: number | string
  title?: string | null
  eyebrow?: string | null
  secondaryCtaLabel?: string | null
  secondaryCtaHref?: string | null
  footnote?: string | null
  courseIds: (number | string)[]
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageCampaignConfig(payload, {
      user,
      slotId: input.slotId,
      title: input.title,
      eyebrow: input.eyebrow,
      secondaryCtaLabel: input.secondaryCtaLabel,
      secondaryCtaHref: input.secondaryCtaHref,
      footnote: input.footnote,
      courseIds: input.courseIds,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu cấu hình khối Tuyển sinh chứng chỉ.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageExploreAction(input: {
  slotId: number | string
  title?: string | null
  subtitle?: string | null
  items: {
    id?: string
    imageId: number | string | null
    title: string
    description: string
    href: string
  }[]
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageExploreItems(payload, {
      user,
      slotId: input.slotId,
      title: input.title,
      subtitle: input.subtitle,
      items: input.items,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu cấu hình khối Khám phá.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}

export async function updateHomepageProofAction(input: {
  slotId: number | string
  title?: string | null
  subtitle?: string | null
  storyId: number | string | null
  personId: number | string | null
}): Promise<HomepageEditorActionResult> {
  try {
    const { payload, user } = await getAuthenticatedContext()
    await updateHomepageProofConfig(payload, {
      user,
      slotId: input.slotId,
      title: input.title,
      subtitle: input.subtitle,
      storyId: input.storyId,
      personId: input.personId,
    })
    safeRevalidateAdminHomepage()
    const data = await loadHomepageEditorData(payload, user)
    return { ok: true, data, message: 'Đã lưu cấu hình khối Bay thật. Người thật.' }
  } catch (err) {
    return { ok: false, error: formatActionError(err) }
  }
}
