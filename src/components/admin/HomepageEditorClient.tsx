'use client'

import { SetStepNav } from '@payloadcms/ui'
import Link from 'next/link'
import React, { useCallback, useEffect, useMemo, useState, useTransition } from 'react'

import type { PlacementDrawerCollection } from '@/domain/placement'
import type { HeroSecondaryCtaMode } from '@/lib/home-props'
import {
  CONTENT_TYPE_LABELS,
  HERO_SECONDARY_CTA_DESCRIPTION,
  HERO_SECONDARY_CTA_SELECT_OPTIONS,
  type HomepageEditorBlockCard,
  type HomepageEditorMediaOption,
  type HomepageEditorVideoOption,
  type HomepageEditorViewData,
  type HomepageSelectableDocOption,
  type HomepageTrustStatItem,
  isDrawerSupportedCollection,
  SLOT_MODE_LABELS,
  type SlotMode,
} from '@/lib/homepage-editor-shared'

import { AdminIcon } from './AdminNavIcons'
import {
  addHomepageSlotItemAction,
  loadHomepageSelectableDocsAction,
  refreshHomepageEditorAction,
  removeHomepageSlotItemAction,
  reorderHomepageBlocksAction,
  toggleHeroBackdropMediaAction,
  toggleHomepageSlotAction,
  updateHeroSecondaryCtaAction,
  updateHomepageCampaignAction,
  updateHomepageExploreAction,
  updateHomepageHeroMediaAction,
  updateHomepageProofAction,
  updateHomepageSlotItemAction,
  updateHomepageSlotSettingsAction,
  updateHomepageTrustStatsAction,
} from './homepage-editor/actions'
import { HomeBlockConfigPanel } from './homepage-editor/HomeBlockConfigPanel'
import { PlacementDrawerClient } from './PlacementDrawerClient'

export interface HomepageEditorClientProps {
  initialData: HomepageEditorViewData
}

interface HeroMediaDraft {
  backgroundImageId: string
  desktopVideoId: string
  mobileVideoId: string
}

function buildHeroDraftMap(
  blocks: readonly HomepageEditorBlockCard[],
): Record<string, HeroMediaDraft> {
  const map: Record<string, HeroMediaDraft> = {}
  for (const block of blocks) {
    if (block.supportsHeroMedia && block.heroMedia) {
      map[block.slotKey] = {
        backgroundImageId: block.heroMedia.backgroundImageId
          ? String(block.heroMedia.backgroundImageId)
          : '',
        desktopVideoId: block.heroMedia.desktopVideoId
          ? String(block.heroMedia.desktopVideoId)
          : '',
        mobileVideoId: block.heroMedia.mobileVideoId ? String(block.heroMedia.mobileVideoId) : '',
      }
    }
  }
  return map
}

function formatVideoOptionLabel(video: HomepageEditorVideoOption): string {
  const parts: string[] = [video.title]
  const meta: string[] = []
  if (typeof video.durationSeconds === 'number' && video.durationSeconds > 0) {
    meta.push(`${Math.round(video.durationSeconds)}s`)
  }
  if (typeof video.filesize === 'number' && video.filesize > 0) {
    const mb = video.filesize / (1024 * 1024)
    meta.push(mb >= 1 ? `${mb.toFixed(1)} MB` : `${Math.round(video.filesize / 1024)} KB`)
  }
  if (meta.length > 0) {
    parts.push(`(${meta.join(' · ')})`)
  }
  return parts.join(' ')
}

function formatMediaOptionLabel(media: HomepageEditorMediaOption): string {
  if (media.alt && media.alt !== media.filename) {
    return `${media.alt} — ${media.filename}`
  }
  return media.filename
}

function formatOrderBadge(order: number): string {
  return String(order).padStart(2, '0')
}

function getInitials(title: string): string {
  const words = title
    .replace(/^\[Mẫu\]\s*/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return 'B'
  if (words.length === 1) return words[0]!.slice(0, 2).toUpperCase()
  return `${words[0]![0] ?? ''}${words[1]![0] ?? ''}`.toUpperCase()
}

function resolveDefaultInspectTarget(block: HomepageEditorBlockCard): {
  collectionSlug: PlacementDrawerCollection
  docId: number | string
  title: string
} | null {
  for (const item of block.manualItems) {
    if (isDrawerSupportedCollection(item.contentType)) {
      return {
        collectionSlug: item.contentType,
        docId: item.docId,
        title: item.title,
      }
    }
  }
  for (const item of block.activeItems) {
    if (isDrawerSupportedCollection(item.contentType)) {
      return {
        collectionSlug: item.contentType,
        docId: item.docId,
        title: item.title,
      }
    }
  }
  return null
}

function getConcreteAllowedTypes(allowedTypes: readonly string[]): string[] {
  return allowedTypes.filter((t) => t !== 'products')
}

export function HomepageEditorClient({ initialData }: HomepageEditorClientProps) {
  const [data, setData] = useState<HomepageEditorViewData>(initialData)
  const [heroDrafts, setHeroDrafts] = useState<Record<string, HeroMediaDraft>>(() =>
    buildHeroDraftMap(initialData.blocks),
  )
  const [heroFeedback, setHeroFeedback] = useState<
    Record<string, { tone: 'success' | 'error'; text: string }>
  >({})
  const [globalNotice, setGlobalNotice] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [pendingSlotId, setPendingSlotId] = useState<number | null>(null)
  const [pendingBackdropSlotId, setPendingBackdropSlotId] = useState<number | null>(null)
  const [pendingSecondaryCtaSlotId, setPendingSecondaryCtaSlotId] = useState<number | null>(null)
  const [pendingHeroKey, setPendingHeroKey] = useState<string | null>(null)
  const [draggedSlotKey, setDraggedSlotKey] = useState<string | null>(null)
  const [dragOverSlotKey, setDragOverSlotKey] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()

  // Drawer state
  const [activeSlotKey, setActiveSlotKey] = useState<string | null>(null)
  const [drawerTab, setDrawerTab] = useState<'items' | 'settings'>('items')
  const [drawerNotice, setDrawerNotice] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)

  const [trustDraft, setTrustDraft] = useState<HomepageTrustStatItem[]>(() =>
    initialData.trustStats.map((row) => ({ ...row })),
  )
  const [trustFeedback, setTrustFeedback] = useState<{
    tone: 'success' | 'error'
    text: string
  } | null>(null)
  const [isSavingTrust, setIsSavingTrust] = useState(false)

  // Slot settings draft inside drawer
  const [settingsTitle, setSettingsTitle] = useState('')
  const [settingsSubtitle, setSettingsSubtitle] = useState('')
  const [settingsMode, setSettingsMode] = useState<SlotMode>('mixed')
  const [settingsLimit, setSettingsLimit] = useState('6')
  const [settingsEnabled, setSettingsEnabled] = useState(true)
  const [settingsShowBackdropMedia, setSettingsShowBackdropMedia] = useState(true)
  const [settingsHeroSecondaryCta, setSettingsHeroSecondaryCta] =
    useState<HeroSecondaryCtaMode>('auto')

  // Manual item order drafts & PlacementDrawerClient target inside drawer
  const [itemOrderDrafts, setItemOrderDrafts] = useState<Record<number, string>>({})
  const [inspectTarget, setInspectTarget] = useState<{
    collectionSlug: PlacementDrawerCollection
    docId: number | string
    title: string
  } | null>(null)

  // Quick add-item picker inside drawer
  const [addType, setAddType] = useState<string>('')
  const [selectableDocs, setSelectableDocs] = useState<HomepageSelectableDocOption[]>([])
  const [loadingDocs, setLoadingDocs] = useState(false)
  const [addDocId, setAddDocId] = useState<string>('')
  const [addOrder, setAddOrder] = useState<string>('1')

  const activeBlock = useMemo(
    () => (activeSlotKey ? (data.blocks.find((b) => b.slotKey === activeSlotKey) ?? null) : null),
    [activeSlotKey, data.blocks],
  )

  const syncAfterDataUpdate = useCallback(
    (nextData: HomepageEditorViewData) => {
      setData(nextData)
      setHeroDrafts(buildHeroDraftMap(nextData.blocks))
      setTrustDraft(nextData.trustStats.map((row) => ({ ...row })))
      if (activeSlotKey) {
        const refreshedBlock = nextData.blocks.find((b) => b.slotKey === activeSlotKey)
        if (refreshedBlock) {
          const nextOrders: Record<number, string> = {}
          for (const item of refreshedBlock.manualItems) {
            nextOrders[item.id] = String(item.order)
          }
          setItemOrderDrafts(nextOrders)
        }
      }
    },
    [activeSlotKey],
  )

  const refreshEditorFromServer = useCallback(() => {
    startTransition(async () => {
      const result = await refreshHomepageEditorAction()
      if (result.ok) {
        syncAfterDataUpdate(result.data)
      }
    })
  }, [syncAfterDataUpdate])

  const loadSelectableDocsForType = useCallback(async (collectionSlug: string) => {
    if (!collectionSlug) {
      setSelectableDocs([])
      setAddDocId('')
      return
    }
    setLoadingDocs(true)
    const res = await loadHomepageSelectableDocsAction({ collectionSlug })
    setLoadingDocs(false)
    if (res.ok) {
      setSelectableDocs(res.docs)
      setAddDocId(res.docs[0] ? String(res.docs[0].id) : '')
    } else {
      setSelectableDocs([])
      setAddDocId('')
    }
  }, [])

  const openBlockDrawer = useCallback(
    (block: HomepageEditorBlockCard) => {
      setActiveSlotKey(block.slotKey)
      setDrawerTab('items')
      setDrawerNotice(null)
      setSettingsTitle(block.slotTitle ?? '')
      setSettingsSubtitle(block.slotSubtitle ?? '')
      setSettingsMode(block.mode)
      setSettingsLimit(String(block.limit))
      setSettingsEnabled(block.enabled)
      setSettingsShowBackdropMedia(block.showBackdropMedia)
      setSettingsHeroSecondaryCta(block.heroSecondaryCta)

      const orders: Record<number, string> = {}
      for (const item of block.manualItems) {
        orders[item.id] = String(item.order)
      }
      setItemOrderDrafts(orders)
      setInspectTarget(resolveDefaultInspectTarget(block))

      const allowed = getConcreteAllowedTypes(block.allowedTypes)
      const firstType = allowed[0] ?? ''
      setAddType(firstType)
      setAddOrder(String(block.manualItems.length + 1))
      if (firstType) {
        void loadSelectableDocsForType(firstType)
      } else {
        setSelectableDocs([])
        setAddDocId('')
      }
    },
    [loadSelectableDocsForType],
  )

  const closeBlockDrawer = useCallback(() => {
    setActiveSlotKey(null)
    setDrawerNotice(null)
  }, [])

  useEffect(() => {
    if (!activeSlotKey) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeBlockDrawer()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeSlotKey, closeBlockDrawer])

  const handleToggleSlot = (block: HomepageEditorBlockCard) => {
    const nextEnabled = !block.enabled
    setGlobalNotice(null)
    setPendingSlotId(block.slotId)
    startTransition(async () => {
      const result = await toggleHomepageSlotAction({
        slotId: block.slotId,
        enabled: nextEnabled,
      })
      setPendingSlotId(null)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        if (activeSlotKey === block.slotKey) {
          setSettingsEnabled(nextEnabled)
        }
        setGlobalNotice({
          tone: 'success',
          text: `${block.vietnameseName}: ${result.message ?? 'Đã cập nhật trạng thái hiển thị.'}`,
        })
      } else {
        setGlobalNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleSaveHeroMedia = (block: HomepageEditorBlockCard) => {
    if (block.slotKey !== 'home.hero' && block.slotKey !== 'home.showreel') {
      return
    }
    const draft = heroDrafts[block.slotKey]
    if (!draft) return

    setPendingHeroKey(block.slotKey)
    setHeroFeedback((prev) => {
      const next = { ...prev }
      delete next[block.slotKey]
      return next
    })

    const desktopId = draft.desktopVideoId ? Number(draft.desktopVideoId) : null
    const mobileId = desktopId !== null && draft.mobileVideoId ? Number(draft.mobileVideoId) : null
    const imageFieldSupported = Boolean(block.heroMedia?.imageFieldName)
    const backgroundImageId = imageFieldSupported
      ? draft.backgroundImageId
        ? Number(draft.backgroundImageId)
        : null
      : undefined

    const slotKey = block.slotKey

    startTransition(async () => {
      const result = await updateHomepageHeroMediaAction({
        slotKey,
        backgroundImageId,
        desktopVideoId: desktopId,
        mobileVideoId: mobileId,
      })
      setPendingHeroKey(null)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setHeroFeedback((prev) => ({
          ...prev,
          [slotKey]: {
            tone: 'success',
            text: result.message ?? 'Đã lưu ảnh nền và video nền.',
          },
        }))
      } else {
        setHeroFeedback((prev) => ({
          ...prev,
          [slotKey]: { tone: 'error', text: result.error },
        }))
      }
    })
  }

  const handleToggleHeroBackdropMedia = (block: HomepageEditorBlockCard) => {
    if (block.slotKey !== 'home.hero') {
      return
    }
    const nextValue = !block.showBackdropMedia
    setPendingBackdropSlotId(block.slotId)
    setHeroFeedback((prev) => {
      const next = { ...prev }
      delete next[block.slotKey]
      return next
    })
    startTransition(async () => {
      const result = await toggleHeroBackdropMediaAction({
        slotId: block.slotId,
        showBackdropMedia: nextValue,
      })
      setPendingBackdropSlotId(null)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        if (activeSlotKey === block.slotKey) {
          setSettingsShowBackdropMedia(nextValue)
        }
        setHeroFeedback((prev) => ({
          ...prev,
          [block.slotKey]: {
            tone: 'success',
            text:
              result.message ??
              (nextValue ? 'Đã bật hiển thị ảnh/video nền ở Hero.' : 'Đã ẩn ảnh/video nền ở Hero.'),
          },
        }))
      } else {
        setHeroFeedback((prev) => ({
          ...prev,
          [block.slotKey]: { tone: 'error', text: result.error },
        }))
      }
    })
  }

  const handleChangeHeroSecondaryCta = (
    block: HomepageEditorBlockCard,
    nextMode: HeroSecondaryCtaMode,
  ) => {
    if (block.slotKey !== 'home.hero') {
      return
    }
    setPendingSecondaryCtaSlotId(block.slotId)
    setHeroFeedback((prev) => {
      const next = { ...prev }
      delete next[block.slotKey]
      return next
    })
    startTransition(async () => {
      const result = await updateHeroSecondaryCtaAction({
        slotId: block.slotId,
        heroSecondaryCta: nextMode,
      })
      setPendingSecondaryCtaSlotId(null)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        if (activeSlotKey === block.slotKey) {
          setSettingsHeroSecondaryCta(nextMode)
        }
        setHeroFeedback((prev) => ({
          ...prev,
          [block.slotKey]: {
            tone: 'success',
            text: result.message ?? 'Đã lưu nút phụ của hero.',
          },
        }))
      } else {
        setHeroFeedback((prev) => ({
          ...prev,
          [block.slotKey]: { tone: 'error', text: result.error },
        }))
      }
    })
  }

  const handleSaveSlotSettings = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeBlock) return
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageSlotSettingsAction({
        slotId: activeBlock.slotId,
        title: settingsTitle,
        subtitle: settingsSubtitle,
        mode: settingsMode,
        limit: settingsLimit,
        enabled: settingsEnabled,
        ...(activeBlock.slotKey === 'home.hero'
          ? {
              showBackdropMedia: settingsShowBackdropMedia,
              heroSecondaryCta: settingsHeroSecondaryCta,
            }
          : {}),
      })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setDrawerNotice({ tone: 'success', text: result.message ?? 'Đã lưu cài đặt khối.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleAddManualItem = (event: React.FormEvent) => {
    event.preventDefault()
    if (!activeBlock || !addType || !addDocId) {
      setDrawerNotice({ tone: 'error', text: 'Vui lòng chọn nội dung cần ghim vào khối.' })
      return
    }
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await addHomepageSlotItemAction({
        slotId: activeBlock.slotId,
        collectionSlug: addType,
        docId: addDocId,
        order: addOrder,
        enabled: true,
      })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setDrawerNotice({ tone: 'success', text: result.message ?? 'Đã ghim nội dung vào khối.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleSaveItemOrder = (placementItemId: number) => {
    const orderVal = itemOrderDrafts[placementItemId]
    if (orderVal === undefined) return
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageSlotItemAction({
        placementItemId,
        order: orderVal,
      })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setDrawerNotice({ tone: 'success', text: 'Đã cập nhật thứ tự hiển thị.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleToggleItemEnabled = (placementItemId: number, currentEnabled: boolean) => {
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageSlotItemAction({
        placementItemId,
        enabled: !currentEnabled,
      })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setDrawerNotice({
          tone: 'success',
          text: !currentEnabled ? 'Đã bật mục hiển thị.' : 'Đã tạm tắt mục hiển thị.',
        })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleRemoveItem = (placementItemId: number) => {
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await removeHomepageSlotItemAction({ placementItemId })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setDrawerNotice({ tone: 'success', text: 'Đã gỡ nội dung khỏi khối.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleReorderBlocks = (sourceKey: string, targetKey: string) => {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return
    const reorderableBlocks = data.blocks.filter((b) => b.reorderable)
    const keys = reorderableBlocks.map((b) => b.slotKey)
    const fromIdx = keys.indexOf(sourceKey as (typeof keys)[number])
    const toIdx = keys.indexOf(targetKey as (typeof keys)[number])
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return

    const nextKeys = [...keys]
    const [moved] = nextKeys.splice(fromIdx, 1)
    nextKeys.splice(toIdx, 0, moved!)

    setGlobalNotice(null)
    startTransition(async () => {
      const result = await reorderHomepageBlocksAction({ orderedSlotKeys: nextKeys })
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setGlobalNotice({
          tone: 'success',
          text: result.message ?? 'Đã cập nhật thứ tự khối trên trang chủ.',
        })
      } else {
        setGlobalNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleMoveBlockStep = (slotKey: string, delta: -1 | 1) => {
    const reorderableBlocks = data.blocks.filter((b) => b.reorderable)
    const keys = reorderableBlocks.map((b) => b.slotKey)
    const idx = keys.indexOf(slotKey as (typeof keys)[number])
    const targetIdx = idx + delta
    if (idx === -1 || targetIdx < 0 || targetIdx >= keys.length) return
    handleReorderBlocks(slotKey, keys[targetIdx]!)
  }

  const handleSaveCampaign = (input: {
    slotId: number
    title: string
    eyebrow: string
    secondaryCtaLabel: string
    secondaryCtaHref: string
    footnote: string
    courseIds: number[]
  }) => {
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageCampaignAction(input)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setSettingsTitle(input.title)
        setDrawerNotice({ tone: 'success', text: result.message ?? 'Đã lưu khối Tuyển sinh.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleSaveExplore = (input: {
    slotId: number
    title: string
    subtitle: string
    items: {
      id?: string
      imageId: number | null
      title: string
      description: string
      href: string
    }[]
  }) => {
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageExploreAction(input)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setSettingsTitle(input.title)
        setSettingsSubtitle(input.subtitle)
        setDrawerNotice({ tone: 'success', text: result.message ?? 'Đã lưu khối Khám phá.' })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const handleSaveProof = (input: {
    slotId: number
    title: string
    subtitle: string
    storyId: number | null
    personId: number | null
  }) => {
    setDrawerNotice(null)
    startTransition(async () => {
      const result = await updateHomepageProofAction(input)
      if (result.ok) {
        syncAfterDataUpdate(result.data)
        setSettingsTitle(input.title)
        setSettingsSubtitle(input.subtitle)
        setDrawerNotice({
          tone: 'success',
          text: result.message ?? 'Đã lưu khối Bay thật. Người thật.',
        })
      } else {
        setDrawerNotice({ tone: 'error', text: result.error })
      }
    })
  }

  const stepNav = useMemo(() => [{ label: 'Trang chủ' }], [])

  const trustDirty = useMemo(() => {
    if (trustDraft.length !== data.trustStats.length) return true
    return trustDraft.some(
      (row, idx) =>
        row.value !== data.trustStats[idx]?.value || row.label !== data.trustStats[idx]?.label,
    )
  }, [trustDraft, data.trustStats])

  const handleSaveTrustStats = () => {
    setTrustFeedback(null)
    setIsSavingTrust(true)
    startTransition(async () => {
      const res = await updateHomepageTrustStatsAction({ items: trustDraft })
      setIsSavingTrust(false)
      if (!res.ok) {
        setTrustFeedback({ tone: 'error', text: res.error })
        return
      }
      syncAfterDataUpdate(res.data)
      setTrustFeedback({
        tone: 'success',
        text: res.message ?? 'Đã lưu dải số liệu uy tín.',
      })
    })
  }

  return (
    <div className="bay-home-editor" data-testid="homepage-editor">
      <SetStepNav nav={stepNav} />

      <header className="bay-home-editor-header">
        <div className="bay-home-editor-heading">
          <div className="bay-home-editor-title-row">
            <h1 className="bay-home-editor-title">Trang chủ</h1>
            <span className="bay-home-summary-pill" data-testid="homepage-enabled-summary">
              {data.enabledBlockCount}/{data.totalBlockCount} khối đang bật
            </span>
          </div>
          <p className="bay-home-editor-subtitle">
            Quản lý các khối hiển thị trên trang chủ theo đúng thứ tự từ trên xuống dưới. Mọi thay
            đổi được cập nhật ngay ra website sau khi lưu.
          </p>
        </div>

        <div className="bay-home-editor-header-actions">
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="bay-btn-secondary"
            data-testid="homepage-open-site-link"
          >
            <span>Xem trang chủ ↗</span>
          </a>
        </div>
      </header>

      {globalNotice ? (
        <div
          role={globalNotice.tone === 'error' ? 'alert' : 'status'}
          className={`bay-home-alert bay-home-alert--${globalNotice.tone}`}
          data-testid="homepage-editor-notice"
        >
          <span>{globalNotice.text}</span>
          <button
            type="button"
            className="bay-home-alert-close"
            onClick={() => setGlobalNotice(null)}
            aria-label="Đóng thông báo"
          >
            ×
          </button>
        </div>
      ) : null}

      <div className="bay-home-blocks-list" data-testid="homepage-blocks-list">
        {data.blocks.map((block) => {
          const reorderableBlocks = data.blocks.filter((b) => b.reorderable)
          const reorderIdx = block.reorderable
            ? reorderableBlocks.findIndex((b) => b.slotKey === block.slotKey)
            : -1
          const isTogglingThis = isPending && pendingSlotId === block.slotId
          const isTogglingBackdrop = isPending && pendingBackdropSlotId === block.slotId
          const isSavingSecondaryCta = isPending && pendingSecondaryCtaSlotId === block.slotId
          const isSavingHeroThis = isPending && pendingHeroKey === block.slotKey
          const isBackdropHidden = block.slotKey === 'home.hero' && !block.showBackdropMedia
          const heroDraft = heroDrafts[block.slotKey]
          const heroMsg = heroFeedback[block.slotKey]
          const isDraggingThis = draggedSlotKey === block.slotKey
          const isDragTarget = dragOverSlotKey === block.slotKey && draggedSlotKey !== block.slotKey

          const heroDirty =
            block.supportsHeroMedia && block.heroMedia && heroDraft
              ? heroDraft.backgroundImageId !==
                  (block.heroMedia.backgroundImageId
                    ? String(block.heroMedia.backgroundImageId)
                    : '') ||
                heroDraft.desktopVideoId !==
                  (block.heroMedia.desktopVideoId ? String(block.heroMedia.desktopVideoId) : '') ||
                heroDraft.mobileVideoId !==
                  (block.heroMedia.mobileVideoId ? String(block.heroMedia.mobileVideoId) : '')
              : false

          const selectedMediaOption = heroDraft?.backgroundImageId
            ? data.mediaItems.find((m) => String(m.id) === heroDraft.backgroundImageId)
            : null
          const previewImageUrl =
            selectedMediaOption?.url ?? block.heroMedia?.backgroundImageUrl ?? null

          return (
            <React.Fragment key={block.slotKey}>
              <article
                className={`bay-card bay-home-card${block.enabled ? '' : ' bay-home-card--disabled'}${isDraggingThis ? ' bay-home-card--dragging' : ''}${isDragTarget ? ' bay-home-card--drag-over' : ''}`}
                data-home-block-key={block.slotKey}
                data-testid={`home-block-card-${block.slotKey}`}
                draggable={block.reorderable && !isPending}
                onDragStart={(event) => {
                  if (!block.reorderable) return
                  setDraggedSlotKey(block.slotKey)
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', block.slotKey)
                }}
                onDragOver={(event) => {
                  if (!block.reorderable || !draggedSlotKey || draggedSlotKey === block.slotKey) {
                    return
                  }
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  if (dragOverSlotKey !== block.slotKey) {
                    setDragOverSlotKey(block.slotKey)
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSlotKey === block.slotKey) {
                    setDragOverSlotKey(null)
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  const sourceKey = draggedSlotKey || event.dataTransfer.getData('text/plain')
                  setDraggedSlotKey(null)
                  setDragOverSlotKey(null)
                  if (block.reorderable && sourceKey && sourceKey !== block.slotKey) {
                    handleReorderBlocks(sourceKey, block.slotKey)
                  }
                }}
                onDragEnd={() => {
                  setDraggedSlotKey(null)
                  setDragOverSlotKey(null)
                }}
              >
                {/* Card Top Bar */}
                <div className="bay-home-card-top">
                  <div className="bay-home-card-identity">
                    {block.reorderable ? (
                      <span
                        className="bay-home-drag-handle"
                        title="Kéo thả để đổi thứ tự hiển thị"
                        aria-hidden="true"
                      >
                        ⋮⋮
                      </span>
                    ) : null}
                    <span className="bay-home-order-badge" aria-hidden="true">
                      {formatOrderBadge(block.order)}
                    </span>

                    <div className="bay-home-card-title-wrap">
                      <div className="bay-home-card-name-row">
                        <h2 className="bay-home-card-name">{block.vietnameseName}</h2>

                        <span
                          className={`bay-home-mode-pill bay-home-mode-pill--${block.mode}`}
                          data-testid={`home-block-mode-${block.slotKey}`}
                        >
                          {block.modeLabel}
                        </span>

                        <span
                          className={`bay-status-pill ${
                            block.enabled && !block.storeGatedOff
                              ? 'bay-status-pill--success'
                              : 'bay-status-pill--neutral'
                          }`}
                          data-testid={`home-block-count-${block.slotKey}`}
                        >
                          <span className="bay-status-pill-dot" aria-hidden="true" />
                          <span>
                            {block.storeGatedOff
                              ? 'Chờ bật BAY Store'
                              : block.enabled
                                ? `${block.displayedCount} / ${block.limit} mục`
                                : 'Đang tắt'}
                          </span>
                        </span>
                      </div>

                      <p className="bay-home-card-desc">
                        {block.slotTitle && block.slotTitle !== block.vietnameseName
                          ? `Tiêu đề trên web: "${block.slotTitle}"`
                          : block.shortDescription}
                      </p>
                    </div>
                  </div>

                  <div className="bay-home-card-controls">
                    {block.reorderable ? (
                      <div className="bay-home-reorder-btns">
                        <button
                          type="button"
                          className="bay-nav-move-btn"
                          aria-label={`Di chuyển khối ${block.vietnameseName} lên trên`}
                          data-testid={`home-block-move-up-${block.slotKey}`}
                          disabled={isPending || reorderIdx <= 0}
                          onClick={() => handleMoveBlockStep(block.slotKey, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="bay-nav-move-btn"
                          aria-label={`Di chuyển khối ${block.vietnameseName} xuống dưới`}
                          data-testid={`home-block-move-down-${block.slotKey}`}
                          disabled={isPending || reorderIdx >= reorderableBlocks.length - 1}
                          onClick={() => handleMoveBlockStep(block.slotKey, 1)}
                        >
                          ↓
                        </button>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={block.enabled}
                      aria-label={`${block.enabled ? 'Tắt' : 'Bật'} khối ${block.vietnameseName}`}
                      className={`bay-home-switch${block.enabled ? ' bay-home-switch--on' : ''}`}
                      data-testid={`home-block-toggle-${block.slotKey}`}
                      disabled={isTogglingThis}
                      onClick={() => handleToggleSlot(block)}
                    >
                      <span className="bay-home-switch-track" aria-hidden="true">
                        <span className="bay-home-switch-thumb" />
                      </span>
                      <span className="bay-home-switch-label">
                        {isTogglingThis ? 'Đang lưu...' : block.enabled ? 'Bật' : 'Tắt'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Active Content Thumbnails Preview */}
                <div className="bay-home-card-body">
                  {block.storeGatedOff ? (
                    <p className="bay-home-empty-hint">
                      Khối BAY Store đang tạm ẩn theo cờ tính năng hệ thống ở giai đoạn 1.
                    </p>
                  ) : !block.enabled ? (
                    <p className="bay-home-empty-hint">
                      Khối đang tắt — khách truy cập trang chủ hiện không thấy phần này.
                    </p>
                  ) : block.activeItems.length === 0 ? (
                    <p className="bay-home-empty-hint">
                      Chưa có nội dung xuất bản nào hiển thị trong khối này. Bấm &ldquo;Sửa nội
                      dung&rdquo; để ghim mục hiển thị.
                    </p>
                  ) : (
                    <div
                      className="bay-home-thumbs-strip"
                      data-testid={`home-block-thumbs-${block.slotKey}`}
                    >
                      {block.activeItems.slice(0, 6).map((item) => (
                        <div
                          key={`${item.contentType}-${item.docId}`}
                          className="bay-home-thumb-chip"
                          title={`${item.title} (${CONTENT_TYPE_LABELS[item.contentType] ?? item.contentType})`}
                        >
                          <span className="bay-home-thumb-box">
                            {item.thumbnailUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.thumbnailUrl}
                                alt={item.thumbnailAlt || item.title}
                                className="bay-home-thumb-img"
                                loading="lazy"
                              />
                            ) : (
                              <span className="bay-home-thumb-fallback" aria-hidden="true">
                                {getInitials(item.title)}
                              </span>
                            )}
                          </span>
                          <span className="bay-home-thumb-meta">
                            <span className="bay-home-thumb-title">{item.title}</span>
                            <span className="bay-home-thumb-type">
                              {CONTENT_TYPE_LABELS[item.contentType] ?? item.contentType}
                              {item.source === 'auto' ? ' · Tự động' : ''}
                            </span>
                          </span>
                        </div>
                      ))}
                      {block.activeItems.length > 6 ? (
                        <span className="bay-home-thumb-more">
                          +{block.activeItems.length - 6} mục khác
                        </span>
                      ) : null}
                    </div>
                  )}

                  {/* Quick Media & Background Video Panel strictly for Đầu trang & Video giới thiệu */}
                  {block.supportsHeroMedia && block.heroMedia && heroDraft ? (
                    <div
                      className="bay-home-hero-media"
                      data-testid={`hero-media-panel-${block.slotKey}`}
                    >
                      {block.slotKey === 'home.hero' ? (
                        <div
                          className="bay-home-hero-backdrop-row"
                          data-testid="hero-backdrop-media-row"
                        >
                          <div className="bay-home-hero-backdrop-copy">
                            <span className="bay-home-field-label">Hiện ảnh/video nền ở Hero</span>
                            <span className="bay-home-hero-media-note">
                              Bật để hiển thị ảnh bìa hoặc video nền phía sau phần mở đầu trang chủ.
                              Tắt để chỉ dùng nền FPV Horizon đầy đủ độ sáng.
                            </span>
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={block.showBackdropMedia}
                            aria-label="Hiện ảnh/video nền ở Hero"
                            className={`bay-home-switch${block.showBackdropMedia ? ' bay-home-switch--on' : ''}`}
                            data-testid="hero-backdrop-media-toggle"
                            disabled={isTogglingBackdrop}
                            onClick={() => handleToggleHeroBackdropMedia(block)}
                          >
                            <span className="bay-home-switch-track" aria-hidden="true">
                              <span className="bay-home-switch-thumb" />
                            </span>
                            <span className="bay-home-switch-label">
                              {isTogglingBackdrop
                                ? 'Đang lưu...'
                                : block.showBackdropMedia
                                  ? 'Bật'
                                  : 'Tắt'}
                            </span>
                          </button>
                        </div>
                      ) : null}

                      {block.slotKey === 'home.hero' ? (
                        <div
                          className="bay-home-hero-backdrop-row"
                          data-testid="hero-secondary-cta-row"
                        >
                          <div className="bay-home-hero-backdrop-copy">
                            <label
                              htmlFor="hero-secondary-cta-select"
                              className="bay-home-field-label"
                            >
                              Nút phụ của hero
                            </label>
                            <span
                              className="bay-home-hero-media-note"
                              data-testid="hero-secondary-cta-description"
                            >
                              {HERO_SECONDARY_CTA_DESCRIPTION}
                            </span>
                          </div>
                          <select
                            id="hero-secondary-cta-select"
                            className="bay-home-select bay-home-hero-secondary-select"
                            data-testid="hero-secondary-cta-select"
                            disabled={isSavingSecondaryCta}
                            value={block.heroSecondaryCta}
                            onChange={(event) =>
                              handleChangeHeroSecondaryCta(
                                block,
                                event.target.value as HeroSecondaryCtaMode,
                              )
                            }
                          >
                            {HERO_SECONDARY_CTA_SELECT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : null}

                      <div className="bay-home-hero-media-head">
                        <div className="bay-home-hero-media-status-group">
                          <span
                            className={`bay-status-pill ${
                              isBackdropHidden
                                ? 'bay-status-pill--neutral'
                                : block.heroMedia.hasVideo
                                  ? 'bay-status-pill--success'
                                  : 'bay-status-pill--warning'
                            }`}
                            data-testid={`hero-video-status-${block.slotKey}`}
                          >
                            <span className="bay-status-pill-dot" aria-hidden="true" />
                            <span>
                              {isBackdropHidden
                                ? 'Đang ẩn ảnh/video nền · chỉ hiện nền FPV Horizon'
                                : block.heroMedia.videoStatusLabel}
                            </span>
                          </span>
                          <span className="bay-home-hero-media-note">
                            {block.heroMedia.helperNote}
                          </span>
                        </div>

                        <div className="bay-home-hero-media-links">
                          <Link
                            href="/admin/collections/background-videos/create"
                            className="bay-text-link"
                          >
                            + Tải video nền mới
                          </Link>
                          <Link href="/admin/collections/media/create" className="bay-text-link">
                            + Tải ảnh nền
                          </Link>
                        </div>
                      </div>

                      {!block.heroMedia.primaryPlacementItemId ? (
                        <p className="bay-home-empty-hint">
                          Khối chưa có mục nội dung chính. Bấm &ldquo;Sửa nội dung&rdquo; để ghim
                          một Khóa học hoặc Dự án trước khi gắn ảnh và video nền.
                        </p>
                      ) : (
                        <>
                          <div
                            className={`bay-home-hero-media-grid${isBackdropHidden ? ' bay-home-hero-media-grid--muted' : ''}`}
                          >
                            {/* Quick picker 1: Ảnh nền */}
                            <div className="bay-home-field">
                              <label
                                htmlFor={`hero-bg-image-${block.slotKey}`}
                                className="bay-home-field-label"
                              >
                                Ảnh nền
                              </label>
                              <div className="bay-home-image-select-row">
                                <span className="bay-home-mini-preview" aria-hidden="true">
                                  {previewImageUrl ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={previewImageUrl}
                                      alt={block.heroMedia.backgroundImageAlt || 'Ảnh nền'}
                                      className="bay-home-mini-preview-img"
                                    />
                                  ) : (
                                    <AdminIcon name="media" size={16} />
                                  )}
                                </span>
                                <select
                                  id={`hero-bg-image-${block.slotKey}`}
                                  className="bay-home-select"
                                  data-testid={`hero-bg-image-select-${block.slotKey}`}
                                  disabled={!block.heroMedia.imageFieldName || isSavingHeroThis}
                                  value={heroDraft.backgroundImageId}
                                  onChange={(event) => {
                                    const val = event.target.value
                                    setHeroDrafts((prev) => ({
                                      ...prev,
                                      [block.slotKey]: {
                                        ...heroDraft,
                                        backgroundImageId: val,
                                      },
                                    }))
                                  }}
                                >
                                  <option value="">Chưa gắn ảnh nền</option>
                                  {data.mediaItems.map((media) => (
                                    <option key={media.id} value={String(media.id)}>
                                      {formatMediaOptionLabel(media)}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>

                            {/* Quick picker 2: Video nền (desktop) */}
                            <div className="bay-home-field">
                              <label
                                htmlFor={`hero-desktop-video-${block.slotKey}`}
                                className="bay-home-field-label"
                              >
                                Video nền (desktop)
                              </label>
                              <select
                                id={`hero-desktop-video-${block.slotKey}`}
                                className="bay-home-select"
                                data-testid={`hero-desktop-video-select-${block.slotKey}`}
                                disabled={isSavingHeroThis}
                                value={heroDraft.desktopVideoId}
                                onChange={(event) => {
                                  const val = event.target.value
                                  setHeroDrafts((prev) => ({
                                    ...prev,
                                    [block.slotKey]: {
                                      ...heroDraft,
                                      desktopVideoId: val,
                                      mobileVideoId: val ? heroDraft.mobileVideoId : '',
                                    },
                                  }))
                                }}
                              >
                                <option value="">Không dùng (hình động mặc định)</option>
                                {data.backgroundVideos.map((video) => (
                                  <option key={video.id} value={String(video.id)}>
                                    {formatVideoOptionLabel(video)}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Quick picker 3: Video nền (mobile) */}
                            <div className="bay-home-field">
                              <label
                                htmlFor={`hero-mobile-video-${block.slotKey}`}
                                className="bay-home-field-label"
                              >
                                Video nền (mobile)
                              </label>
                              <select
                                id={`hero-mobile-video-${block.slotKey}`}
                                className="bay-home-select"
                                data-testid={`hero-mobile-video-select-${block.slotKey}`}
                                disabled={!heroDraft.desktopVideoId || isSavingHeroThis}
                                value={heroDraft.mobileVideoId}
                                onChange={(event) => {
                                  const val = event.target.value
                                  setHeroDrafts((prev) => ({
                                    ...prev,
                                    [block.slotKey]: {
                                      ...heroDraft,
                                      mobileVideoId: val,
                                    },
                                  }))
                                }}
                              >
                                <option value="">
                                  {heroDraft.desktopVideoId
                                    ? 'Dùng chung video desktop'
                                    : 'Chọn video desktop trước'}
                                </option>
                                {data.backgroundVideos.map((video) => (
                                  <option key={video.id} value={String(video.id)}>
                                    {formatVideoOptionLabel(video)}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="bay-home-hero-media-footer">
                            <div className="bay-home-hero-media-feedback">
                              {heroMsg ? (
                                <span
                                  role={heroMsg.tone === 'error' ? 'alert' : 'status'}
                                  className={`bay-home-inline-msg bay-home-inline-msg--${heroMsg.tone}`}
                                  data-testid={`hero-media-feedback-${block.slotKey}`}
                                >
                                  {heroMsg.text}
                                </span>
                              ) : (
                                <span className="bay-home-hero-source-hint">
                                  Mục chính: <strong>{block.heroMedia.primaryContentTitle}</strong>
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              className={
                                heroDirty
                                  ? 'bay-home-btn-orange bay-btn-sm'
                                  : 'bay-btn-navy bay-btn-sm'
                              }
                              data-testid={`hero-media-save-${block.slotKey}`}
                              disabled={isSavingHeroThis}
                              onClick={() => handleSaveHeroMedia(block)}
                            >
                              {isSavingHeroThis ? 'Đang lưu...' : 'Lưu ảnh & video nền'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Card Footer Actions */}
                <div className="bay-home-card-footer">
                  <button
                    type="button"
                    className="bay-btn-navy bay-btn-sm"
                    data-testid={`home-block-edit-${block.slotKey}`}
                    onClick={() => openBlockDrawer(block)}
                  >
                    <AdminIcon name="edit" size={14} />
                    <span>Sửa nội dung</span>
                  </button>

                  <a
                    href={block.previewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bay-btn-secondary bay-btn-sm"
                    data-testid={`home-block-preview-${block.slotKey}`}
                  >
                    <span>Xem trên web ↗</span>
                  </a>
                </div>
              </article>

              {/* UX-14: Trust Stats card placed directly after "Đầu trang" (home.hero) */}
              {block.slotKey === 'home.hero' ? (
                <article
                  className="bay-card bay-home-card bay-home-trust-card"
                  data-testid="home-trust-stats-card"
                >
                  <div className="bay-home-card-top">
                    <div className="bay-home-card-identity">
                      <span className="bay-home-order-badge" aria-hidden="true">
                        ★
                      </span>
                      <div className="bay-home-card-title-wrap">
                        <div className="bay-home-card-name-row">
                          <h2 className="bay-home-card-name">Số liệu uy tín</h2>
                          <span
                            className={`bay-status-pill ${
                              data.trustStats.length > 0
                                ? 'bay-status-pill--success'
                                : 'bay-status-pill--neutral'
                            }`}
                            data-testid="home-trust-stats-count"
                          >
                            <span className="bay-status-pill-dot" aria-hidden="true" />
                            <span>
                              {data.trustStats.length > 0
                                ? `${data.trustStats.length} chỉ số đang hiện`
                                : 'Đang ẩn (trống)'}
                            </span>
                          </span>
                        </div>
                        <p className="bay-home-card-desc">
                          Dải số liệu nổi bật trên nền tối ngay dưới phần đầu trang chủ (ví dụ: học
                          viên tốt nghiệp, giờ bay, sân bay thực hành). Để trống sẽ tự ẩn khối.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="bay-home-card-body">
                    {data.canEditTrustStats ? (
                      <div className="bay-home-trust-editor">
                        {trustDraft.length === 0 ? (
                          <p className="bay-home-empty-hint">
                            Chưa có số liệu nào. Bấm &ldquo;＋ Thêm số liệu&rdquo; để hiển thị dải
                            số liệu trên trang chủ.
                          </p>
                        ) : (
                          <div className="bay-home-trust-rows">
                            {trustDraft.map((row, rowIdx) => (
                              <div
                                key={row.id ?? `trust-row-${rowIdx}`}
                                className="bay-home-trust-row"
                                data-testid={`trust-stat-row-${rowIdx}`}
                              >
                                <div className="bay-home-field">
                                  <label
                                    htmlFor={`trust-value-${rowIdx}`}
                                    className="bay-home-field-label"
                                  >
                                    Giá trị
                                  </label>
                                  <input
                                    id={`trust-value-${rowIdx}`}
                                    type="text"
                                    className="bay-home-input"
                                    value={row.value}
                                    placeholder="Ví dụ: 1.200+"
                                    disabled={isSavingTrust}
                                    data-testid={`trust-stat-value-${rowIdx}`}
                                    onChange={(e) => {
                                      const nextVal = e.target.value
                                      setTrustDraft((prev) =>
                                        prev.map((item, idx) =>
                                          idx === rowIdx ? { ...item, value: nextVal } : item,
                                        ),
                                      )
                                    }}
                                  />
                                </div>

                                <div className="bay-home-field">
                                  <label
                                    htmlFor={`trust-label-${rowIdx}`}
                                    className="bay-home-field-label"
                                  >
                                    Nhãn mô tả
                                  </label>
                                  <input
                                    id={`trust-label-${rowIdx}`}
                                    type="text"
                                    className="bay-home-input"
                                    value={row.label}
                                    placeholder="Ví dụ: Học viên tốt nghiệp"
                                    disabled={isSavingTrust}
                                    data-testid={`trust-stat-label-${rowIdx}`}
                                    onChange={(e) => {
                                      const nextLabel = e.target.value
                                      setTrustDraft((prev) =>
                                        prev.map((item, idx) =>
                                          idx === rowIdx ? { ...item, label: nextLabel } : item,
                                        ),
                                      )
                                    }}
                                  />
                                </div>

                                <div className="bay-home-trust-row-actions">
                                  <button
                                    type="button"
                                    className="bay-nav-move-btn"
                                    aria-label="Di chuyển lên"
                                    disabled={rowIdx === 0 || isSavingTrust}
                                    onClick={() =>
                                      setTrustDraft((prev) => {
                                        if (rowIdx === 0) return prev
                                        const next = [...prev]
                                        const [moved] = next.splice(rowIdx, 1)
                                        next.splice(rowIdx - 1, 0, moved!)
                                        return next
                                      })
                                    }
                                  >
                                    ↑
                                  </button>
                                  <button
                                    type="button"
                                    className="bay-nav-move-btn"
                                    aria-label="Di chuyển xuống"
                                    disabled={rowIdx === trustDraft.length - 1 || isSavingTrust}
                                    onClick={() =>
                                      setTrustDraft((prev) => {
                                        if (rowIdx >= prev.length - 1) return prev
                                        const next = [...prev]
                                        const [moved] = next.splice(rowIdx, 1)
                                        next.splice(rowIdx + 1, 0, moved!)
                                        return next
                                      })
                                    }
                                  >
                                    ↓
                                  </button>
                                  <button
                                    type="button"
                                    className="bay-home-btn-danger"
                                    disabled={isSavingTrust}
                                    data-testid={`trust-stat-remove-${rowIdx}`}
                                    onClick={() =>
                                      setTrustDraft((prev) =>
                                        prev.filter((_, idx) => idx !== rowIdx),
                                      )
                                    }
                                  >
                                    Xóa
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <div className="bay-home-trust-toolbar">
                          <button
                            type="button"
                            className="bay-btn-secondary bay-btn-sm"
                            disabled={trustDraft.length >= 8 || isSavingTrust}
                            data-testid="trust-stat-add-btn"
                            onClick={() =>
                              setTrustDraft((prev) => [...prev, { value: '', label: '' }])
                            }
                          >
                            ＋ Thêm số liệu
                          </button>

                          <div className="bay-home-hero-media-feedback">
                            {trustFeedback ? (
                              <span
                                role={trustFeedback.tone === 'error' ? 'alert' : 'status'}
                                className={`bay-home-inline-msg bay-home-inline-msg--${trustFeedback.tone}`}
                                data-testid="trust-stats-feedback"
                              >
                                {trustFeedback.text}
                              </span>
                            ) : null}
                          </div>

                          <button
                            type="button"
                            className={
                              trustDirty
                                ? 'bay-home-btn-orange bay-btn-sm'
                                : 'bay-btn-navy bay-btn-sm'
                            }
                            disabled={isSavingTrust || !trustDirty}
                            data-testid="trust-stat-save-btn"
                            onClick={handleSaveTrustStats}
                          >
                            {isSavingTrust ? 'Đang lưu...' : 'Lưu số liệu uy tín'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="bay-home-trust-readonly" data-testid="trust-stats-readonly">
                        {data.trustStats.length === 0 ? (
                          <p className="bay-home-empty-hint">Chưa có số liệu uy tín nào.</p>
                        ) : (
                          <div className="bay-home-trust-pills">
                            {data.trustStats.map((row, idx) => (
                              <span key={row.id ?? idx} className="bay-home-trust-pill">
                                <strong>{row.value}</strong> {row.label}
                              </span>
                            ))}
                          </div>
                        )}
                        <p className="bay-home-hero-source-hint">
                          Chỉ Quản trị viên có quyền chỉnh sửa Số liệu uy tín.
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="bay-home-card-footer">
                    <a
                      href="/#trust-strip"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bay-btn-secondary bay-btn-sm"
                      data-testid="home-trust-stats-preview"
                    >
                      <span>Xem trên web ↗</span>
                    </a>
                  </div>
                </article>
              ) : null}
            </React.Fragment>
          )
        })}
      </div>

      {/* Slide-over Drawer for editing block placement items (reusing PlacementDrawerClient) & slot settings */}
      {activeBlock ? (
        <div
          className="bay-home-drawer-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeBlockDrawer()
            }
          }}
        >
          <aside
            className="bay-home-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={`Sửa nội dung khối ${activeBlock.vietnameseName}`}
            data-testid="homepage-editor-drawer"
          >
            <div className="bay-home-drawer-header">
              <div>
                <div className="bay-home-drawer-eyebrow">
                  Khối {formatOrderBadge(activeBlock.order)} · {activeBlock.modeLabel}
                </div>
                <h2 className="bay-home-drawer-title">{activeBlock.vietnameseName}</h2>
              </div>

              <div className="bay-home-drawer-header-actions">
                <a
                  href={activeBlock.previewHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="bay-btn-secondary bay-btn-sm"
                >
                  Xem trên web ↗
                </a>
                <button
                  type="button"
                  className="bay-home-drawer-close"
                  data-testid="homepage-editor-drawer-close"
                  aria-label="Đóng bảng sửa nội dung"
                  onClick={closeBlockDrawer}
                >
                  ×
                </button>
              </div>
            </div>

            <div className="bay-home-drawer-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'items'}
                className={`bay-home-drawer-tab${drawerTab === 'items' ? ' bay-home-drawer-tab--active' : ''}`}
                data-testid="drawer-tab-items"
                onClick={() => setDrawerTab('items')}
              >
                Nội dung trong khối ({activeBlock.manualItems.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={drawerTab === 'settings'}
                className={`bay-home-drawer-tab${drawerTab === 'settings' ? ' bay-home-drawer-tab--active' : ''}`}
                data-testid="drawer-tab-settings"
                onClick={() => setDrawerTab('settings')}
              >
                Cài đặt khối
              </button>
            </div>

            {drawerNotice ? (
              <div
                role={drawerNotice.tone === 'error' ? 'alert' : 'status'}
                className={`bay-home-alert bay-home-alert--${drawerNotice.tone} bay-home-drawer-notice`}
                data-testid="homepage-drawer-notice"
              >
                <span>{drawerNotice.text}</span>
              </div>
            ) : null}

            <div className="bay-home-drawer-body">
              {drawerTab === 'items' ? (
                activeBlock.slotKey === 'home.campaign' ||
                activeBlock.slotKey === 'home.explore' ||
                activeBlock.slotKey === 'home.proof' ? (
                  <HomeBlockConfigPanel
                    key={`${activeBlock.slotKey}:${activeBlock.slotId}`}
                    block={activeBlock}
                    mediaItems={data.mediaItems}
                    publishedCourses={data.publishedCourses}
                    publishedConsentedStories={data.publishedConsentedStories}
                    publishedPeople={data.publishedPeople}
                    isPending={isPending}
                    onSaveCampaign={handleSaveCampaign}
                    onSaveExplore={handleSaveExplore}
                    onSaveProof={handleSaveProof}
                  />
                ) : (
                  <div className="bay-home-drawer-stack">
                    {/* Manual pinned items list */}
                    <section className="bay-home-drawer-section">
                      <h3 className="bay-home-drawer-section-title">Nội dung đang ghim thủ công</h3>
                      {activeBlock.manualItems.length === 0 ? (
                        <p className="bay-home-empty-hint">
                          {activeBlock.mode === 'auto'
                            ? 'Khối này đang ở chế độ Tự động — hệ thống tự chọn nội dung mới nhất theo quy tắc.'
                            : 'Chưa có nội dung nào được ghim thủ công vào khối này.'}
                        </p>
                      ) : (
                        <div className="bay-home-drawer-items">
                          {activeBlock.manualItems.map((item) => {
                            const draftOrder = itemOrderDrafts[item.id] ?? String(item.order)
                            const orderDirty = draftOrder.trim() !== String(item.order)
                            const canInspect = isDrawerSupportedCollection(item.contentType)
                            const isInspecting =
                              inspectTarget &&
                              inspectTarget.collectionSlug === item.contentType &&
                              String(inspectTarget.docId) === String(item.docId)

                            return (
                              <div
                                key={item.id}
                                className={`bay-home-drawer-item${isInspecting ? ' bay-home-drawer-item--selected' : ''}`}
                                data-testid={`drawer-placement-item-${item.id}`}
                              >
                                <div className="bay-home-drawer-item-top">
                                  <span className="bay-home-thumb-box">
                                    {item.thumbnailUrl ? (
                                      // eslint-disable-next-line @next/next/no-img-element
                                      <img
                                        src={item.thumbnailUrl}
                                        alt={item.title}
                                        className="bay-home-thumb-img"
                                      />
                                    ) : (
                                      <span className="bay-home-thumb-fallback" aria-hidden="true">
                                        {getInitials(item.title)}
                                      </span>
                                    )}
                                  </span>

                                  <div className="bay-home-drawer-item-info">
                                    <div className="bay-home-drawer-item-title">{item.title}</div>
                                    <div className="bay-home-drawer-item-sub">
                                      <span>
                                        {CONTENT_TYPE_LABELS[item.contentType] ?? item.contentType}
                                      </span>
                                      <span>·</span>
                                      <span>{item.enabled ? 'Đang bật' : 'Đang tắt'}</span>
                                    </div>
                                  </div>

                                  <Link
                                    href={`/admin/collections/${item.contentType}/${item.docId}`}
                                    className="bay-text-link"
                                  >
                                    Mở bài ↗
                                  </Link>
                                </div>

                                <div className="bay-home-drawer-item-actions">
                                  <label
                                    htmlFor={`home-item-order-${item.id}`}
                                    className="bay-home-order-label"
                                  >
                                    Thứ tự
                                  </label>
                                  <input
                                    id={`home-item-order-${item.id}`}
                                    type="number"
                                    min={0}
                                    max={999}
                                    className="bay-home-order-input"
                                    value={draftOrder}
                                    disabled={isPending}
                                    onChange={(event) =>
                                      setItemOrderDrafts((prev) => ({
                                        ...prev,
                                        [item.id]: event.target.value,
                                      }))
                                    }
                                  />
                                  {orderDirty ? (
                                    <button
                                      type="button"
                                      className="bay-home-btn-orange bay-btn-sm"
                                      disabled={isPending}
                                      onClick={() => handleSaveItemOrder(item.id)}
                                    >
                                      Lưu
                                    </button>
                                  ) : null}

                                  <button
                                    type="button"
                                    className="bay-btn-secondary bay-btn-sm"
                                    disabled={isPending}
                                    onClick={() => handleToggleItemEnabled(item.id, item.enabled)}
                                  >
                                    {item.enabled ? 'Tắt' : 'Bật'}
                                  </button>

                                  {canInspect ? (
                                    <button
                                      type="button"
                                      className="bay-btn-secondary bay-btn-sm"
                                      onClick={() =>
                                        setInspectTarget({
                                          collectionSlug:
                                            item.contentType as PlacementDrawerCollection,
                                          docId: item.docId,
                                          title: item.title,
                                        })
                                      }
                                    >
                                      Vị trí hiển thị
                                    </button>
                                  ) : null}

                                  <button
                                    type="button"
                                    className="bay-home-btn-danger bay-btn-sm"
                                    disabled={isPending}
                                    onClick={() => handleRemoveItem(item.id)}
                                  >
                                    Gỡ
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </section>

                    {/* Pin a new content document into this slot */}
                    {activeBlock.mode !== 'auto' &&
                    getConcreteAllowedTypes(activeBlock.allowedTypes).length > 0 ? (
                      <section className="bay-home-drawer-section">
                        <h3 className="bay-home-drawer-section-title">
                          Ghim thêm nội dung vào khối
                        </h3>
                        <form onSubmit={handleAddManualItem} className="bay-home-add-form">
                          <div className="bay-home-add-row">
                            <div className="bay-home-field">
                              <label htmlFor="home-add-type" className="bay-home-field-label">
                                Loại nội dung
                              </label>
                              <select
                                id="home-add-type"
                                className="bay-home-select"
                                value={addType}
                                disabled={isPending}
                                onChange={(event) => {
                                  const nextType = event.target.value
                                  setAddType(nextType)
                                  void loadSelectableDocsForType(nextType)
                                }}
                              >
                                {getConcreteAllowedTypes(activeBlock.allowedTypes).map((slug) => (
                                  <option key={slug} value={slug}>
                                    {CONTENT_TYPE_LABELS[slug] ?? slug}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="bay-home-field bay-home-field--narrow">
                              <label htmlFor="home-add-order" className="bay-home-field-label">
                                Thứ tự
                              </label>
                              <input
                                id="home-add-order"
                                type="number"
                                min={0}
                                max={999}
                                className="bay-home-input"
                                value={addOrder}
                                disabled={isPending}
                                onChange={(event) => setAddOrder(event.target.value)}
                              />
                            </div>
                          </div>

                          <div className="bay-home-field">
                            <label htmlFor="home-add-doc" className="bay-home-field-label">
                              Chọn nội dung
                            </label>
                            <select
                              id="home-add-doc"
                              className="bay-home-select"
                              value={addDocId}
                              disabled={isPending || loadingDocs || selectableDocs.length === 0}
                              onChange={(event) => setAddDocId(event.target.value)}
                            >
                              {loadingDocs ? (
                                <option value="">Đang tải danh sách...</option>
                              ) : selectableDocs.length === 0 ? (
                                <option value="">Chưa có nội dung phù hợp</option>
                              ) : (
                                selectableDocs.map((doc) => (
                                  <option key={doc.id} value={String(doc.id)}>
                                    {doc.title} ({doc.statusLabel})
                                  </option>
                                ))
                              )}
                            </select>
                          </div>

                          <div className="bay-home-form-actions">
                            <button
                              type="submit"
                              className="bay-home-btn-orange bay-btn-sm"
                              disabled={isPending || !addDocId}
                              data-testid="drawer-add-item-submit"
                            >
                              + Ghim vào khối
                            </button>
                          </div>
                        </form>
                      </section>
                    ) : null}

                    {/* Reused PlacementDrawerClient for fine-grained schedule, notes & cross-slot placement */}
                    {inspectTarget ? (
                      <section className="bay-home-drawer-section">
                        <div className="bay-home-drawer-inspect-head">
                          <h3 className="bay-home-drawer-section-title">
                            Chi tiết vị trí hiển thị: {inspectTarget.title}
                          </h3>
                        </div>
                        <PlacementDrawerClient
                          key={`${inspectTarget.collectionSlug}:${String(inspectTarget.docId)}`}
                          collectionSlug={inspectTarget.collectionSlug}
                          initialDocId={inspectTarget.docId}
                          initialState={null}
                          onStateChange={refreshEditorFromServer}
                        />
                      </section>
                    ) : null}
                  </div>
                )
              ) : (
                /* Slot Settings Tab */
                <form onSubmit={handleSaveSlotSettings} className="bay-home-drawer-stack">
                  <div className="bay-home-field">
                    <label htmlFor="slot-settings-title" className="bay-home-field-label">
                      Tiêu đề hiển thị trên trang chủ
                    </label>
                    <input
                      id="slot-settings-title"
                      type="text"
                      className="bay-home-input"
                      value={settingsTitle}
                      disabled={isPending}
                      onChange={(event) => setSettingsTitle(event.target.value)}
                      placeholder="Nhập tiêu đề khối hiển thị cho khách truy cập"
                    />
                  </div>

                  <div className="bay-home-field">
                    <label htmlFor="slot-settings-subtitle" className="bay-home-field-label">
                      Mô tả ngắn (tùy chọn)
                    </label>
                    <textarea
                      id="slot-settings-subtitle"
                      rows={3}
                      className="bay-home-textarea"
                      value={settingsSubtitle}
                      disabled={isPending}
                      onChange={(event) => setSettingsSubtitle(event.target.value)}
                      placeholder="1–2 câu giới thiệu ngắn dưới tiêu đề khối"
                    />
                  </div>

                  <div className="bay-home-add-row">
                    <div className="bay-home-field">
                      <label htmlFor="slot-settings-mode" className="bay-home-field-label">
                        Chế độ chọn nội dung
                      </label>
                      <select
                        id="slot-settings-mode"
                        className="bay-home-select"
                        value={settingsMode}
                        disabled={isPending}
                        onChange={(event) => setSettingsMode(event.target.value as SlotMode)}
                      >
                        {(['manual', 'auto', 'mixed'] as const).map((m) => (
                          <option key={m} value={m}>
                            {SLOT_MODE_LABELS[m]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="bay-home-field bay-home-field--narrow">
                      <label htmlFor="slot-settings-limit" className="bay-home-field-label">
                        Số mục hiển thị
                      </label>
                      <input
                        id="slot-settings-limit"
                        type="number"
                        min={1}
                        max={24}
                        className="bay-home-input"
                        value={settingsLimit}
                        disabled={isPending}
                        onChange={(event) => setSettingsLimit(event.target.value)}
                      />
                    </div>
                  </div>

                  <label htmlFor="slot-settings-enabled" className="bay-home-checkbox-row">
                    <input
                      id="slot-settings-enabled"
                      type="checkbox"
                      checked={settingsEnabled}
                      disabled={isPending}
                      onChange={(event) => setSettingsEnabled(event.target.checked)}
                    />
                    <span>Bật hiển thị khối này trên trang chủ</span>
                  </label>

                  {activeBlock.slotKey === 'home.hero' ? (
                    <>
                      <label
                        htmlFor="slot-settings-show-backdrop-media"
                        className="bay-home-checkbox-row"
                      >
                        <input
                          id="slot-settings-show-backdrop-media"
                          type="checkbox"
                          checked={settingsShowBackdropMedia}
                          disabled={isPending}
                          data-testid="drawer-show-backdrop-media"
                          onChange={(event) => setSettingsShowBackdropMedia(event.target.checked)}
                        />
                        <span>Hiện ảnh/video nền ở Hero</span>
                      </label>

                      <div className="bay-home-field">
                        <label
                          htmlFor="slot-settings-hero-secondary-cta"
                          className="bay-home-field-label"
                        >
                          Nút phụ của hero
                        </label>
                        <select
                          id="slot-settings-hero-secondary-cta"
                          className="bay-home-select"
                          data-testid="drawer-hero-secondary-cta-select"
                          disabled={isPending}
                          value={settingsHeroSecondaryCta}
                          onChange={(event) =>
                            setSettingsHeroSecondaryCta(event.target.value as HeroSecondaryCtaMode)
                          }
                        >
                          {HERO_SECONDARY_CTA_SELECT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                        <span
                          className="bay-home-hero-media-note"
                          data-testid="drawer-hero-secondary-cta-description"
                        >
                          {HERO_SECONDARY_CTA_DESCRIPTION}
                        </span>
                      </div>
                    </>
                  ) : null}

                  <div className="bay-home-form-actions bay-home-form-actions--between">
                    <Link
                      href={`/admin/collections/slots/${activeBlock.slotId}`}
                      className="bay-text-link"
                    >
                      Mở cấu hình nâng cao của khối ↗
                    </Link>

                    <button
                      type="submit"
                      className="bay-home-btn-orange"
                      disabled={isPending}
                      data-testid="drawer-save-settings-submit"
                    >
                      {isPending ? 'Đang lưu...' : 'Lưu cài đặt khối'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </aside>
        </div>
      ) : null}
    </div>
  )
}
