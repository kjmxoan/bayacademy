import type { Payload, PayloadRequest } from 'payload'
import sharp from 'sharp'

import { getVnDateParts, parseVnDateTime, toUtcIso } from '@/lib/time'
import { applyDefaultBayWorldZones } from '@/seed/bay-world-defaults'
import { DEFAULT_SLOT_DEFINITIONS } from '@/seed/slots'

export interface CollectionSeedStats {
  created: number
  reused: number
  ids: number[]
}

export interface CreatedMediaArtifact {
  id: number
  filename?: string | null
  sizes?: Record<string, { filename?: string | null } | undefined> | null
}

export interface StarterContentGlobalsResult {
  siteSettingsUpdated: boolean
  navigationUpdated: boolean
}

export interface StarterContentResult {
  media: CollectionSeedStats
  vocabularies: CollectionSeedStats
  terms: CollectionSeedStats
  slots: CollectionSeedStats
  placementItems: CollectionSeedStats
  locations: CollectionSeedStats
  people: CollectionSeedStats
  courses: CollectionSeedStats
  classes: CollectionSeedStats
  projects: CollectionSeedStats
  studentStories: CollectionSeedStats
  posts: CollectionSeedStats
  pages: CollectionSeedStats
  globals: StarterContentGlobalsResult
}

export interface DemoOperationsResult {
  registrations: CollectionSeedStats
  registrationActivities: CollectionSeedStats
  payments: CollectionSeedStats
}

export interface SeedResult extends Omit<StarterContentResult, 'globals'>, DemoOperationsResult {}

export interface StarterContentCounts {
  media: number
  locations: number
  people: number
  vocabularies: number
  terms: number
  courses: number
  classes: number
  projects: number
  studentStories: number
  posts: number
  pages: number
  slots: number
  placementItems: number
  siteSettings: number
  navigation: number
}

export interface SeedStarterContentOptions {
  now?: Date
  req?: Partial<PayloadRequest>
  disableRevalidate?: boolean
  onMediaCreated?: (artifact: CreatedMediaArtifact) => void
}

export interface SeedDemoOperationsOptions {
  now?: Date
  req?: Partial<PayloadRequest>
  disableRevalidate?: boolean
}

export interface SeedSampleOptions {
  now?: Date
}

function createEmptyStats(): CollectionSeedStats {
  return { created: 0, reused: 0, ids: [] }
}

function buildPayloadOpOptions(
  options: Pick<SeedStarterContentOptions, 'req' | 'disableRevalidate'>,
  extraContext?: Record<string, unknown>,
): {
  req?: Partial<PayloadRequest>
  context?: Record<string, unknown>
} {
  const context: Record<string, unknown> = {
    ...(options.disableRevalidate ? { disableRevalidate: true } : {}),
    ...(extraContext ?? {}),
  }
  const hasContext = Object.keys(context).length > 0
  return {
    ...(options.req ? { req: { ...options.req } } : {}),
    ...(hasContext ? { context } : {}),
  }
}

export function getStarterContentDryRunCounts(): StarterContentCounts {
  return {
    media: SAMPLE_MEDIA_SPECS.length,
    locations: 3,
    people: 4,
    vocabularies: 2,
    terms: 16,
    courses: 8,
    classes: 5,
    projects: 3,
    studentStories: 2,
    posts: 3,
    pages: 5,
    slots: DEFAULT_SLOT_DEFINITIONS.length,
    placementItems: 9,
    siteSettings: 1,
    navigation: 1,
  }
}

export function extractStarterContentCreatedCounts(
  result: StarterContentResult,
): StarterContentCounts {
  return {
    media: result.media.created,
    locations: result.locations.created,
    people: result.people.created,
    vocabularies: result.vocabularies.created,
    terms: result.terms.created,
    courses: result.courses.created,
    classes: result.classes.created,
    projects: result.projects.created,
    studentStories: result.studentStories.created,
    posts: result.posts.created,
    pages: result.pages.created,
    slots: result.slots.created,
    placementItems: result.placementItems.created,
    siteSettings: result.globals.siteSettingsUpdated ? 1 : 0,
    navigation: result.globals.navigationUpdated ? 1 : 0,
  }
}

function createRichText(paragraphs: readonly string[]) {
  return {
    root: {
      type: 'root',
      children: paragraphs.map((text) => ({
        type: 'paragraph',
        version: 1,
        direction: 'ltr' as const,
        format: '' as const,
        indent: 0,
        children: [
          {
            type: 'text',
            version: 1,
            detail: 0,
            format: 0,
            mode: 'normal',
            style: '',
            text,
          },
        ],
      })),
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      version: 1,
    },
  }
}

type StructuredBlock =
  | { type: 'quote'; text: string }
  | { type: 'heading'; tag: 'h2' | 'h3'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bulletList'; items: readonly string[] }

function createLexicalTextNode(text: string) {
  return {
    type: 'text',
    version: 1,
    detail: 0,
    format: 0,
    mode: 'normal',
    style: '',
    text,
  }
}

function createStructuredRichText(blocks: readonly StructuredBlock[]) {
  return {
    root: {
      type: 'root',
      children: blocks.map((block) => {
        if (block.type === 'quote') {
          return {
            type: 'quote',
            version: 1,
            direction: 'ltr' as const,
            format: '' as const,
            indent: 0,
            children: [createLexicalTextNode(block.text)],
          }
        }
        if (block.type === 'heading') {
          return {
            type: 'heading',
            tag: block.tag,
            version: 1,
            direction: 'ltr' as const,
            format: '' as const,
            indent: 0,
            children: [createLexicalTextNode(block.text)],
          }
        }
        if (block.type === 'bulletList') {
          return {
            type: 'list',
            listType: 'bullet',
            start: 1,
            tag: 'ul',
            version: 1,
            direction: 'ltr' as const,
            format: '' as const,
            indent: 0,
            children: block.items.map((itemText, idx) => ({
              type: 'listitem',
              value: idx + 1,
              version: 1,
              direction: 'ltr' as const,
              format: '' as const,
              indent: 0,
              children: [createLexicalTextNode(itemText)],
            })),
          }
        }
        return {
          type: 'paragraph',
          version: 1,
          direction: 'ltr' as const,
          format: '' as const,
          indent: 0,
          children: [createLexicalTextNode(block.text)],
        }
      }),
      direction: 'ltr' as const,
      format: '' as const,
      indent: 0,
      version: 1,
    },
  }
}

function addVnDaysUtcIso(baseDate: Date, deltaDays: number): string {
  const { year, month, day } = getVnDateParts(baseDate)
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays))
  const yyyy = String(shifted.getUTCFullYear()).padStart(4, '0')
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(shifted.getUTCDate()).padStart(2, '0')
  return toUtcIso(parseVnDateTime(`${yyyy}-${mm}-${dd}`, '00:00:00'))
}

type SampleMediaKey =
  'course' | 'instructor' | 'projectA' | 'projectB' | 'projectC' | 'student' | 'post'

function buildSampleSceneSvg(key: SampleMediaKey): string {
  switch (key) {
    case 'course':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#22324a"/><stop offset="100%" stop-color="#0e1622"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <circle cx="590" cy="145" r="56" fill="#ff8a5c" opacity="0.55"/>
        <path d="M0 340 L140 275 L260 315 L420 245 L580 305 L710 260 L800 295 V450 H0 Z" fill="#172233"/>
        <path d="M0 390 L210 345 L440 375 L640 340 L800 370 V450 H0 Z" fill="#0e1622"/>
        <path d="M220 440 C 390 365, 560 355, 800 395" stroke="#ff8a5c" stroke-width="2.5" stroke-dasharray="8 10" fill="none" opacity="0.65"/>
        <g transform="translate(520 190) rotate(-7)">
          <g stroke="#0b111b" stroke-width="6" stroke-linecap="round"><path d="M-48 0 L-82 -24"/><path d="M48 0 L82 -24"/><path d="M-48 12 L-82 36"/><path d="M48 12 L82 36"/></g>
          <g fill="#0b111b" opacity="0.9"><ellipse cx="-82" cy="-26" rx="30" ry="5"/><ellipse cx="82" cy="-26" rx="30" ry="5"/><ellipse cx="-82" cy="38" rx="30" ry="5"/><ellipse cx="82" cy="38" rx="30" ry="5"/></g>
          <rect x="-50" y="-15" width="100" height="38" rx="13" fill="#0b111b"/><rect x="-36" y="-6" width="42" height="5" rx="2.5" fill="#ff5520"/>
        </g>
      </svg>`
    case 'projectA':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3d5a80"/><stop offset="100%" stop-color="#0e1622"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <path d="M0 450 V310 L120 260 V200 H185 V265 L290 230 V140 H365 V240 L480 205 V115 H550 V215 L665 250 L800 225 V450 Z" fill="#0b1320"/>
        <g fill="#ffd28a" opacity="0.82"><rect x="140" y="220" width="10" height="10"/><rect x="310" y="160" width="10" height="10"/><rect x="335" y="185" width="10" height="10"/><rect x="500" y="135" width="10" height="10"/><rect x="520" y="160" width="10" height="10"/></g>
        <path d="M60 390 C 260 280, 480 250, 760 155" stroke="#ff5520" stroke-width="3" stroke-dasharray="10 10" fill="none" opacity="0.7"/>
      </svg>`
    case 'projectB':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#8a6f4e"/><stop offset="100%" stop-color="#241c13"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <path d="M0 325 L160 250 L320 295 L500 210 L680 275 L800 235 V450 H0 Z" fill="#1b150e" opacity="0.82"/>
        <g stroke="#e5c89e" stroke-width="1.8" fill="none" opacity="0.45"><path d="M0 360 Q200 320 400 360 T800 345"/><path d="M0 395 Q200 355 400 395 T800 380"/></g>
        <circle cx="585" cy="125" r="32" fill="#ffd28a" opacity="0.45"/>
      </svg>`
    case 'projectC':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#5d8363"/><stop offset="100%" stop-color="#18291e"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <g stroke="#cfe3c8" stroke-width="3" opacity="0.45"><path d="M0 295 L800 225"/><path d="M0 340 L800 270"/><path d="M0 385 L800 315"/><path d="M0 430 L800 360"/></g>
        <circle cx="460" cy="145" r="24" fill="#ffffff" opacity="0.7"/>
      </svg>`
    case 'student':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#47385c"/><stop offset="100%" stop-color="#141022"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <circle cx="600" cy="130" r="64" fill="#ff8a5c" opacity="0.32"/>
        <path d="M0 360 L190 295 L380 345 L610 275 L800 325 V450 H0 Z" fill="#0e1622" opacity="0.78"/>
      </svg>`
    case 'post':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#dbe3ee"/><stop offset="100%" stop-color="#b8c4d6"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <rect x="210" y="90" width="380" height="270" rx="18" fill="#ffffff"/>
        <path d="M265 160 H535 M265 215 H470 M265 270 H505" stroke="#5b6475" stroke-width="14" stroke-linecap="round"/>
        <circle cx="545" cy="270" r="16" fill="#ff5520"/>
      </svg>`
    case 'instructor':
      return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2b3d57"/><stop offset="100%" stop-color="#0f1b2d"/></linearGradient></defs>
        <rect width="800" height="450" fill="url(#g)"/>
        <circle cx="400" cy="170" r="62" fill="#a3adbf" opacity="0.5"/>
        <path d="M275 370 C295 280, 505 280, 525 370 Z" fill="#a3adbf" opacity="0.4"/>
      </svg>`
  }
}

async function createSamplePngBuffer(key: SampleMediaKey): Promise<Buffer> {
  return sharp(Buffer.from(buildSampleSceneSvg(key), 'utf8'))
    .png()
    .toBuffer()
}

interface SampleMediaSpec {
  key: SampleMediaKey
  filename: string
  alt: string
}

const SAMPLE_MEDIA_SPECS: readonly SampleMediaSpec[] = [
  {
    key: 'course',
    filename: 'seed-mau-khoa-hoc.png',
    alt: '[Mẫu] Ảnh bìa khóa học bay UAV tại BAY Academy',
  },
  {
    key: 'instructor',
    filename: 'seed-mau-giang-vien.png',
    alt: '[Mẫu] Ảnh chân dung giảng viên BAY Academy',
  },
  {
    key: 'projectA',
    filename: 'seed-mau-du-an-fpv.png',
    alt: '[Mẫu] Ảnh bìa dự án quay FPV sự kiện âm nhạc',
  },
  {
    key: 'projectB',
    filename: 'seed-mau-du-an-uav.png',
    alt: '[Mẫu] Ảnh bìa dự án khảo sát UAV địa hình Đà Nẵng',
  },
  {
    key: 'projectC',
    filename: 'seed-mau-du-an-nong-nghiep.png',
    alt: '[Mẫu] Ảnh bìa dự án drone nông nghiệp tại An Giang',
  },
  {
    key: 'student',
    filename: 'seed-mau-hoc-vien.png',
    alt: '[Mẫu] Ảnh đại diện câu chuyện học viên BAY Academy',
  },
  {
    key: 'post',
    filename: 'seed-mau-bai-viet.png',
    alt: '[Mẫu] Ảnh bìa bài viết kiến thức bay UAV',
  },
]

async function ensureSampleMedia(
  payload: Payload,
  options: SeedStarterContentOptions,
): Promise<{ idsByKey: Record<SampleMediaSpec['key'], number>; stats: CollectionSeedStats }> {
  const stats = createEmptyStats()
  const idsByKey = {} as Record<SampleMediaSpec['key'], number>

  for (const spec of SAMPLE_MEDIA_SPECS) {
    const existing = await payload.find({
      collection: 'media',
      where: { alt: { equals: spec.alt } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...buildPayloadOpOptions(options),
    })

    const existingDoc = existing.docs[0]
    if (existingDoc) {
      idsByKey[spec.key] = existingDoc.id
      stats.reused += 1
      stats.ids.push(existingDoc.id)
      continue
    }

    const buffer = await createSamplePngBuffer(spec.key)
    const created = await payload.create({
      collection: 'media',
      data: {
        alt: spec.alt,
      },
      file: {
        name: spec.filename,
        data: buffer,
        mimetype: 'image/png',
        size: buffer.byteLength,
      },
      overrideAccess: true,
      ...buildPayloadOpOptions(options),
    })

    options.onMediaCreated?.({
      id: created.id,
      filename: created.filename ?? null,
      sizes: created.sizes
        ? {
            thumbnail: created.sizes.thumbnail
              ? { filename: created.sizes.thumbnail.filename }
              : undefined,
            card: created.sizes.card ? { filename: created.sizes.card.filename } : undefined,
            hero: created.sizes.hero ? { filename: created.sizes.hero.filename } : undefined,
          }
        : null,
    })

    idsByKey[spec.key] = created.id
    stats.created += 1
    stats.ids.push(created.id)
  }

  return { idsByKey, stats }
}

interface StarterContentInternalRefs {
  hnId: number
  hcmId: number
  uavAId: number
  fpvRtfId: number
  flycamCineId: number
  openUavAClassId?: number
  almostFullClassId?: number
}

async function seedStarterContentInternal(
  payload: Payload,
  options: SeedStarterContentOptions = {},
  internalOptions: { includeUatExploreItems?: boolean } = {},
): Promise<{ result: StarterContentResult; refs: StarterContentInternalRefs }> {
  const now = options.now ?? new Date()
  const includeUatExploreItems = internalOptions.includeUatExploreItems === true
  const opOpts = () => buildPayloadOpOptions(options)

  // 1. Media
  const { idsByKey: mediaIds, stats: mediaStats } = await ensureSampleMedia(payload, options)

  // 2. Locations (Hà Nội, TP.HCM, Đà Nẵng)
  const locationSpecs = [
    {
      slug: 'ha-noi',
      name: '[Mẫu] Sân bay thực hành Hòa Lạc — Hà Nội',
      city: 'Hà Nội',
      address: '[Dữ liệu mẫu] Khu Công nghệ cao Hòa Lạc, huyện Thạch Thất, Hà Nội',
      mapUrl: 'https://maps.google.com/?q=21.0124,105.5253',
      active: true,
    },
    {
      slug: 'tp-hcm',
      name: '[Mẫu] Sân bay thực hành Thủ Đức — TP.HCM',
      city: 'TP.HCM',
      address: '[Dữ liệu mẫu] Khu đô thị Thủ Đức, TP. Hồ Chí Minh',
      mapUrl: 'https://maps.google.com/?q=10.8411,106.8099',
      active: true,
    },
    {
      slug: 'da-nang',
      name: '[Mẫu] Bãi bay thực hành Hòa Vang — Đà Nẵng',
      city: 'Đà Nẵng',
      address: '[Dữ liệu mẫu] Huyện Hòa Vang, TP. Đà Nẵng',
      mapUrl: 'https://maps.google.com/?q=16.0544,108.2022',
      active: true,
    },
  ] as const

  const locationStats = createEmptyStats()
  const locationIdBySlug = new Map<string, number>()

  for (const spec of locationSpecs) {
    const existing = await payload.find({
      collection: 'locations',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      locationIdBySlug.set(spec.slug, existingDoc.id)
      locationStats.reused += 1
      locationStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'locations',
      data: {
        name: spec.name,
        slug: spec.slug,
        city: spec.city,
        address: spec.address,
        mapUrl: spec.mapUrl,
        active: spec.active,
      },
      overrideAccess: true,
      ...opOpts(),
    })
    locationIdBySlug.set(spec.slug, created.id)
    locationStats.created += 1
    locationStats.ids.push(created.id)
  }

  const hnId = locationIdBySlug.get('ha-noi')!
  const hcmId = locationIdBySlug.get('tp-hcm')!
  const dnId = locationIdBySlug.get('da-nang')!

  // 3. People (Instructors)
  const peopleSpecs = [
    {
      slug: 'gv-mau-nguyen-minh-quan',
      name: '[Mẫu] Nguyễn Minh Quân',
      roleTitle: 'Giảng viên trưởng UAV & Pháp lý bay',
      kind: ['instructor', 'expert'] as ('instructor' | 'expert')[],
      bio: '[Dữ liệu mẫu] Giảng viên mẫu phụ trách lý thuyết an toàn bay, pháp lý UAV và chứng chỉ hạng A/B.',
    },
    {
      slug: 'gv-mau-tran-hoang-nam',
      name: '[Mẫu] Trần Hoàng Nam',
      roleTitle: 'Giảng viên FPV & Phi công sự kiện',
      kind: ['instructor', 'pilot'] as ('instructor' | 'pilot')[],
      bio: '[Dữ liệu mẫu] Giảng viên mẫu chuyên đào tạo điều khiển FPV Ready to Fly, FPV Cinematic và triển khai job sự kiện.',
    },
    {
      slug: 'gv-mau-le-thu-ha',
      name: '[Mẫu] Lê Thu Hà',
      roleTitle: 'Giảng viên Flycam & Đạo diễn hình ảnh',
      kind: ['instructor', 'pilot'] as ('instructor' | 'pilot')[],
      bio: '[Dữ liệu mẫu] Giảng viên mẫu chuyên về vận hành Flycam an toàn, bố cục khung hình và dựng cảnh cinematic.',
    },
    {
      slug: 'gv-mau-pham-quoc-bao',
      name: '[Mẫu] Phạm Quốc Bảo',
      roleTitle: 'Huấn luyện viên Dù lượn & Paramotor',
      kind: ['instructor', 'expert'] as ('instructor' | 'expert')[],
      bio: '[Dữ liệu mẫu] Huấn luyện viên mẫu phụ trách khí tượng cơ bản, kỹ thuật cất hạ cánh dù lượn không động cơ và Paramotor.',
    },
  ]

  const peopleStats = createEmptyStats()
  const personIdBySlug = new Map<string, number>()

  for (const spec of peopleSpecs) {
    const existing = await payload.find({
      collection: 'people',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      personIdBySlug.set(spec.slug, existingDoc.id)
      peopleStats.reused += 1
      peopleStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'people',
      data: {
        name: spec.name,
        slug: spec.slug,
        roleTitle: spec.roleTitle,
        avatar: mediaIds.instructor,
        bio: createRichText([spec.bio]),
        kind: spec.kind,
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    personIdBySlug.set(spec.slug, created.id)
    peopleStats.created += 1
    peopleStats.ids.push(created.id)
  }

  const quanId = personIdBySlug.get('gv-mau-nguyen-minh-quan')!
  const namId = personIdBySlug.get('gv-mau-tran-hoang-nam')!
  const haId = personIdBySlug.get('gv-mau-le-thu-ha')!
  const baoId = personIdBySlug.get('gv-mau-pham-quoc-bao')!

  // 3b. Vocabularies & Terms (E2-01)
  const vocabularySpecs = [
    {
      key: 'linh-vuc',
      name: 'Lĩnh vực',
      appliesTo: ['courses', 'posts'] as ('courses' | 'posts')[],
      hierarchical: true,
      multiple: true,
      visible: true,
    },
    {
      key: 'loai-job',
      name: 'Loại job',
      appliesTo: ['projects'] as 'projects'[],
      hierarchical: false,
      multiple: true,
      visible: true,
    },
  ]

  const vocabularyStats = createEmptyStats()
  const vocabularyIdByKey = new Map<string, number>()

  for (const spec of vocabularySpecs) {
    const existing = await payload.find({
      collection: 'vocabularies',
      where: { key: { equals: spec.key } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      vocabularyIdByKey.set(spec.key, existingDoc.id)
      vocabularyStats.reused += 1
      vocabularyStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'vocabularies',
      data: {
        name: spec.name,
        key: spec.key,
        appliesTo: spec.appliesTo,
        hierarchical: spec.hierarchical,
        multiple: spec.multiple,
        visible: spec.visible,
      },
      overrideAccess: true,
      ...opOpts(),
    })
    vocabularyIdByKey.set(spec.key, created.id)
    vocabularyStats.created += 1
    vocabularyStats.ids.push(created.id)
  }

  const linhVucVocabId = vocabularyIdByKey.get('linh-vuc')!
  const loaiJobVocabId = vocabularyIdByKey.get('loai-job')!

  const termSpecs: Array<{
    vocabKey: 'linh-vuc' | 'loai-job'
    slug: string
    name: string
    parentSlug?: string
    order: number
    description?: string
  }> = [
    // Lĩnh vực: Chứng chỉ UAV (Hạng A, Hạng B), Flycam, FPV, Dù lượn
    {
      vocabKey: 'linh-vuc',
      slug: 'chung-chi-uav',
      name: 'Chứng chỉ UAV',
      order: 1,
      description: '[Dữ liệu mẫu] Nhóm khóa đào tạo và ôn luyện cấp chứng chỉ điều khiển UAV.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'hang-a',
      name: 'Hạng A',
      parentSlug: 'chung-chi-uav',
      order: 1,
      description: '[Dữ liệu mẫu] Chứng chỉ điều khiển UAV hạng A.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'hang-b',
      name: 'Hạng B',
      parentSlug: 'chung-chi-uav',
      order: 2,
      description: '[Dữ liệu mẫu] Chứng chỉ điều khiển UAV hạng B.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'flycam',
      name: 'Flycam',
      order: 2,
      description: '[Dữ liệu mẫu] Nhóm khóa học điều khiển và quay phim bằng Flycam.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'flycam-ready-to-fly',
      name: 'Ready to Fly',
      parentSlug: 'flycam',
      order: 1,
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'flycam-cinematic',
      name: 'Cinematic',
      parentSlug: 'flycam',
      order: 2,
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'fpv',
      name: 'FPV',
      order: 3,
      description: '[Dữ liệu mẫu] Nhóm khóa học bay và quay phim bằng drone FPV.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'fpv-ready-to-fly',
      name: 'Ready to Fly',
      parentSlug: 'fpv',
      order: 1,
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'fpv-cinematic',
      name: 'Cinematic',
      parentSlug: 'fpv',
      order: 2,
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'du-luon',
      name: 'Dù lượn',
      order: 4,
      description: '[Dữ liệu mẫu] Nhóm khóa huấn luyện Dù lượn không động cơ và Paramotor.',
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'khong-dong-co',
      name: 'Không động cơ',
      parentSlug: 'du-luon',
      order: 1,
    },
    {
      vocabKey: 'linh-vuc',
      slug: 'paramotor',
      name: 'Paramotor',
      parentSlug: 'du-luon',
      order: 2,
    },
    // Loại job cho projects
    {
      vocabKey: 'loai-job',
      slug: 'cinematic',
      name: 'Cinematic',
      order: 1,
      description: '[Dữ liệu mẫu] Dự án quay phim quảng cáo, TVC và hình ảnh điện ảnh.',
    },
    {
      vocabKey: 'loai-job',
      slug: 'su-kien',
      name: 'Sự kiện',
      order: 2,
      description: '[Dữ liệu mẫu] Dự án ghi hình trực tiếp lễ hội, concert và sự kiện lớn.',
    },
    {
      vocabKey: 'loai-job',
      slug: 'khao-sat',
      name: 'Khảo sát',
      order: 3,
      description: '[Dữ liệu mẫu] Dự án khảo sát địa hình, lập bản đồ và hạ tầng bằng UAV.',
    },
    {
      vocabKey: 'loai-job',
      slug: 'nong-nghiep',
      name: 'Nông nghiệp',
      order: 4,
      description: '[Dữ liệu mẫu] Dự án ứng dụng UAV trong nông nghiệp công nghệ cao.',
    },
  ]

  const termStats = createEmptyStats()
  const termIdByCompositeKey = new Map<string, number>()

  for (const spec of termSpecs) {
    const vocabularyId = spec.vocabKey === 'linh-vuc' ? linhVucVocabId : loaiJobVocabId
    const compositeKey = `${spec.vocabKey}:${spec.slug}`
    const existing = await payload.find({
      collection: 'terms',
      where: {
        and: [{ vocabulary: { equals: vocabularyId } }, { slug: { equals: spec.slug } }],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      termIdByCompositeKey.set(compositeKey, existingDoc.id)
      termStats.reused += 1
      termStats.ids.push(existingDoc.id)
      continue
    }

    const parentId = spec.parentSlug
      ? termIdByCompositeKey.get(`${spec.vocabKey}:${spec.parentSlug}`)
      : undefined

    const created = await payload.create({
      collection: 'terms',
      data: {
        vocabulary: vocabularyId,
        name: spec.name,
        slug: spec.slug,
        parent: parentId,
        order: spec.order,
        visible: true,
        description: spec.description,
      },
      overrideAccess: true,
      ...opOpts(),
    })
    termIdByCompositeKey.set(compositeKey, created.id)
    termStats.created += 1
    termStats.ids.push(created.id)
  }

  const termId = (vocabKey: 'linh-vuc' | 'loai-job', slug: string): number =>
    termIdByCompositeKey.get(`${vocabKey}:${slug}`)!

  // 4. Courses (8 courses matching current academy structure)
  const courseSpecs = [
    {
      slug: 'chung-chi-uav-hang-a',
      title: '[Mẫu] Chứng chỉ điều khiển UAV Hạng A',
      summary:
        '[Dữ liệu mẫu] Khóa đào tạo và ôn luyện cấp chứng chỉ điều khiển UAV hạng A dành cho người vận hành thiết bị bay không người lái cơ bản.',
      learningMode: 'hybrid' as const,
      level: 'beginner' as const,
      durationLabel: '3 ngày (24 giờ)',
      referencePriceVnd: 6500000,
      instructors: [quanId],
      availableLocations: [hnId, hcmId, dnId],
      terms: [termId('linh-vuc', 'hang-a')],
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: '[Mẫu] Tổng quan khóa Chứng chỉ UAV Hạng A',
          poster: mediaIds.course,
          durationSec: 120,
          featured: true,
        },
      ],
    },
    {
      slug: 'chung-chi-uav-hang-b',
      title: '[Mẫu] Chứng chỉ điều khiển UAV Hạng B',
      summary:
        '[Dữ liệu mẫu] Khóa đào tạo nâng cao phục vụ vận hành UAV thương mại, khảo sát và nông nghiệp theo tiêu chuẩn hạng B.',
      learningMode: 'hybrid' as const,
      level: 'intermediate' as const,
      durationLabel: '4 ngày (32 giờ)',
      referencePriceVnd: 9500000,
      instructors: [quanId, namId],
      availableLocations: [hnId, hcmId, dnId],
      terms: [termId('linh-vuc', 'hang-b')],
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://youtu.be/M7lc1UVf-VE',
          title: '[Mẫu] Thực hành bài bay Chứng chỉ UAV Hạng B',
          poster: mediaIds.course,
          durationSec: 165,
          featured: true,
        },
      ],
    },
    {
      slug: 'flycam-ready-to-fly',
      title: '[Mẫu] Flycam Ready to Fly',
      summary:
        '[Dữ liệu mẫu] Khóa nhập môn giúp người mới làm chủ thao tác cất hạ cánh, kiểm soát an toàn và quay cơ bản với Flycam.',
      learningMode: 'offline' as const,
      level: 'beginner' as const,
      durationLabel: '2 ngày cuối tuần',
      referencePriceVnd: 4500000,
      instructors: [haId],
      availableLocations: [hnId, hcmId, dnId],
      terms: [termId('linh-vuc', 'flycam-ready-to-fly')],
      videos: [],
    },
    {
      slug: 'flycam-cinematic',
      title: '[Mẫu] Flycam Cinematic',
      summary:
        '[Dữ liệu mẫu] Nâng cao tư duy góc máy, chuyển động mượt, ánh sáng và quy trình hậu kỳ cho dự án thương mại bằng Flycam.',
      learningMode: 'offline' as const,
      level: 'intermediate' as const,
      durationLabel: '3 ngày thực chiến',
      referencePriceVnd: 7500000,
      instructors: [haId, namId],
      availableLocations: [hnId, hcmId],
      terms: [termId('linh-vuc', 'flycam-cinematic')],
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
          title: '[Mẫu] Sản phẩm thực hành Flycam Cinematic',
          poster: mediaIds.course,
          durationSec: 140,
          featured: true,
        },
      ],
    },
    {
      slug: 'fpv-ready-to-fly',
      title: '[Mẫu] FPV Ready to Fly',
      summary:
        '[Dữ liệu mẫu] Làm quen chế độ bay Acro/Manual từ mô phỏng đến sân bay thực tế, hiểu cấu tạo và thiết lập FPV cơ bản.',
      learningMode: 'offline' as const,
      level: 'beginner' as const,
      durationLabel: '3 ngày thực chiến',
      referencePriceVnd: 6900000,
      instructors: [namId],
      availableLocations: [hnId, hcmId, dnId],
      terms: [termId('linh-vuc', 'fpv-ready-to-fly')],
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://youtu.be/dQw4w9WgXcQ',
          title: '[Mẫu] Buổi bay thực hành FPV Ready to Fly',
          poster: mediaIds.course,
          durationSec: 110,
          featured: true,
        },
      ],
    },
    {
      slug: 'fpv-cinematic',
      title: '[Mẫu] FPV Cinematic',
      summary:
        '[Dữ liệu mẫu] Đào tạo phi công FPV quay xuyên không gian, sự kiện, bất động sản và xử lý ổn định hình ảnh chuyên sâu.',
      learningMode: 'offline' as const,
      level: 'advanced' as const,
      durationLabel: '5 ngày chuyên sâu',
      referencePriceVnd: 11500000,
      instructors: [namId, haId],
      availableLocations: [hnId, hcmId],
      terms: [termId('linh-vuc', 'fpv-cinematic')],
      videos: [
        {
          provider: 'vimeo' as const,
          url: 'https://vimeo.com/76979871',
          title: '[Mẫu] Showreel khóa FPV Cinematic',
          poster: mediaIds.course,
          durationSec: 135,
          featured: true,
        },
      ],
    },
    {
      slug: 'du-luon-khong-dong-co',
      title: '[Mẫu] Dù lượn Không động cơ',
      summary:
        '[Dữ liệu mẫu] Khóa huấn luyện mặt đất, đọc gió, kiểm soát cánh dù và thực hành các chuyến bay đơn an toàn.',
      learningMode: 'offline' as const,
      level: 'beginner' as const,
      durationLabel: '4 ngày sân bay',
      referencePriceVnd: 14500000,
      instructors: [baoId],
      availableLocations: [hnId, dnId],
      terms: [termId('linh-vuc', 'khong-dong-co')],
      videos: [],
    },
    {
      slug: 'du-luon-paramotor',
      title: '[Mẫu] Dù lượn Paramotor',
      summary:
        '[Dữ liệu mẫu] Huấn luyện vận hành động cơ đeo lưng Paramotor, kiểm tra an toàn thiết bị và kỹ thuật cất hạ cánh bằng phẳng.',
      learningMode: 'offline' as const,
      level: 'advanced' as const,
      durationLabel: '6 ngày thực hành',
      referencePriceVnd: 24000000,
      instructors: [baoId, quanId],
      availableLocations: [hnId, dnId],
      terms: [termId('linh-vuc', 'paramotor')],
      videos: [],
    },
  ]

  const courseStats = createEmptyStats()
  const courseIdBySlug = new Map<string, number>()

  for (const spec of courseSpecs) {
    const existing = await payload.find({
      collection: 'courses',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      if (!existingDoc.level || !existingDoc.durationLabel) {
        await payload.update({
          collection: 'courses',
          id: existingDoc.id,
          data: {
            level: existingDoc.level ?? spec.level,
            durationLabel: existingDoc.durationLabel ?? spec.durationLabel,
          },
          overrideAccess: true,
          ...opOpts(),
        })
      }
      courseIdBySlug.set(spec.slug, existingDoc.id)
      courseStats.reused += 1
      courseStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'courses',
      data: {
        title: spec.title,
        slug: spec.slug,
        summary: spec.summary,
        heroImage: mediaIds.course,
        intro: createRichText([
          `[Dữ liệu mẫu] Giới thiệu chi tiết cho ${spec.title}. Nội dung này chỉ dùng để minh họa bố cục trước khi biên tập viên nhập nội dung chính thức.`,
        ]),
        outcomes: createRichText([
          '[Dữ liệu mẫu] Nắm vững quy trình kiểm tra an toàn trước khi bay và hoàn thành bài thực hành chuẩn tại sân bay.',
        ]),
        prerequisites: createRichText([
          '[Dữ liệu mẫu] Đủ 18 tuổi, sức khỏe ổn định và tuân thủ nội quy an toàn tại sân bay thực hành.',
        ]),
        curriculum: createRichText([
          '[Dữ liệu mẫu] Buổi 1: Lý thuyết an toàn & pháp lý. Buổi 2: Thực hành cơ bản. Buổi 3: Bài bay tổng hợp.',
        ]),
        audienceNote: createRichText([
          '[Dữ liệu mẫu] Phù hợp cho người mới bắt đầu hoặc kỹ thuật viên muốn nâng cao tay nghề bài bản.',
        ]),
        learningMode: spec.learningMode,
        level: spec.level,
        durationLabel: spec.durationLabel,
        instructors: spec.instructors,
        referencePriceVnd: spec.referencePriceVnd,
        faq: [
          {
            question: '[Mẫu] Học viên chưa có thiết bị riêng có tham gia được không?',
            answer:
              '[Dữ liệu mẫu] Học viện có thiết bị thực hành mẫu tại lớp. Nội dung chính sách cụ thể sẽ được cập nhật bởi biên tập viên.',
          },
        ],
        acceptsWaitlist: true,
        availableLocations: spec.availableLocations,
        terms: spec.terms,
        videos: spec.videos,
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    courseIdBySlug.set(spec.slug, created.id)
    courseStats.created += 1
    courseStats.ids.push(created.id)
  }

  const uavAId = courseIdBySlug.get('chung-chi-uav-hang-a')!
  const uavBId = courseIdBySlug.get('chung-chi-uav-hang-b')!
  const flycamRtfId = courseIdBySlug.get('flycam-ready-to-fly')!
  const flycamCineId = courseIdBySlug.get('flycam-cinematic')!
  const fpvRtfId = courseIdBySlug.get('fpv-ready-to-fly')!
  const fpvCineId = courseIdBySlug.get('fpv-cinematic')!
  const paraId = courseIdBySlug.get('du-luon-khong-dong-co')!

  // 5. Classes covering all statuses: open, almost_full, full/closed, past deadline, postponed
  const classSpecs = [
    {
      name: '[Mẫu] Chứng chỉ UAV Hạng A – Hà Nội – Còn chỗ',
      course: uavAId,
      location: hnId,
      instructors: [quanId],
      startDate: addVnDaysUtcIso(now, 21),
      endDate: addVnDaysUtcIso(now, 23),
      registrationDeadline: addVnDaysUtcIso(now, 18),
      scheduleNote: 'Thứ 7–CN, 08:00–17:00',
      capacity: 12,
      priceVnd: 6500000,
      manuallyClosed: false,
      postponed: false,
    },
    {
      name: '[Mẫu] FPV Ready to Fly – TP.HCM – Sắp đủ chỗ',
      course: fpvRtfId,
      location: hcmId,
      instructors: [namId],
      startDate: addVnDaysUtcIso(now, 14),
      endDate: addVnDaysUtcIso(now, 16),
      registrationDeadline: addVnDaysUtcIso(now, 11),
      scheduleNote: 'Thứ 7–CN, 08:00–11:30',
      capacity: 2,
      priceVnd: 6900000,
      manuallyClosed: false,
      postponed: false,
    },
    {
      name: '[Mẫu] Flycam Cinematic – Hà Nội – Đã đầy (đóng đăng ký)',
      course: flycamCineId,
      location: hnId,
      instructors: [haId, namId],
      startDate: addVnDaysUtcIso(now, 28),
      endDate: addVnDaysUtcIso(now, 30),
      registrationDeadline: addVnDaysUtcIso(now, 24),
      scheduleNote: 'T2–T4–T6, 18:30–21:00',
      capacity: 6,
      priceVnd: 7500000,
      manuallyClosed: true,
      postponed: false,
    },
    {
      name: '[Mẫu] Flycam Ready to Fly – Đà Nẵng – Quá hạn đăng ký',
      course: flycamRtfId,
      location: dnId,
      instructors: [haId],
      startDate: addVnDaysUtcIso(now, 5),
      endDate: addVnDaysUtcIso(now, 7),
      registrationDeadline: addVnDaysUtcIso(now, -2),
      scheduleNote: 'T3–T5–T7, 18:30–21:00',
      capacity: 10,
      priceVnd: 4500000,
      manuallyClosed: false,
      postponed: false,
    },
    {
      name: '[Mẫu] Dù lượn Không động cơ – Đà Nẵng – Tạm hoãn',
      course: paraId,
      location: dnId,
      instructors: [baoId],
      startDate: addVnDaysUtcIso(now, 35),
      endDate: addVnDaysUtcIso(now, 38),
      registrationDeadline: addVnDaysUtcIso(now, 30),
      scheduleNote: 'Cuối tuần, 07:30–16:30',
      capacity: 8,
      priceVnd: 14500000,
      manuallyClosed: false,
      postponed: true,
      postponedNote: '[Dữ liệu mẫu] Tạm hoãn lịch bay do dự báo gió mạnh, sẽ thông báo lịch mới.',
    },
  ]

  const classStats = createEmptyStats()
  const classIdByName = new Map<string, number>()

  for (const spec of classSpecs) {
    const existing = await payload.find({
      collection: 'classes',
      where: {
        and: [{ name: { equals: spec.name } }, { course: { equals: spec.course } }],
      },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      if (
        typeof existingDoc.scheduleNote === 'string' &&
        existingDoc.scheduleNote.startsWith('[Dữ liệu mẫu') &&
        existingDoc.scheduleNote !== spec.scheduleNote
      ) {
        await payload.update({
          collection: 'classes',
          id: existingDoc.id,
          data: { scheduleNote: spec.scheduleNote },
          overrideAccess: true,
          ...opOpts(),
        })
      }
      classIdByName.set(spec.name, existingDoc.id)
      classStats.reused += 1
      classStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'classes',
      data: {
        name: spec.name,
        course: spec.course,
        location: spec.location,
        instructors: spec.instructors,
        startDate: spec.startDate,
        endDate: spec.endDate,
        registrationDeadline: spec.registrationDeadline,
        scheduleNote: spec.scheduleNote,
        capacity: spec.capacity,
        priceVnd: spec.priceVnd,
        manuallyClosed: spec.manuallyClosed,
        postponed: spec.postponed,
        postponedNote: spec.postponedNote,
        publishStatus: 'published',
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    classIdByName.set(spec.name, created.id)
    classStats.created += 1
    classStats.ids.push(created.id)
  }

  const openUavAClassId = classIdByName.get('[Mẫu] Chứng chỉ UAV Hạng A – Hà Nội – Còn chỗ')
  const almostFullClassId = classIdByName.get('[Mẫu] FPV Ready to Fly – TP.HCM – Sắp đủ chỗ')

  // 6. Projects (3 sample projects for 1 featured + 2 secondary grid)
  const projectSpecs = [
    {
      slug: 'du-an-mau-quay-fpv-le-hoi-am-nhac',
      title: '[Mẫu] Quay FPV xuyên sân khấu Lễ hội Âm nhạc Hà Nội',
      summary:
        '[Dữ liệu mẫu] Triển khai ghi hình FPV tốc độ cao và Flycam toàn cảnh cho sự kiện âm nhạc ngoài trời quy mô lớn.',
      clientName: '[Mẫu] Đối tác Sự kiện Văn hóa Hà Nội',
      projectDate: addVnDaysUtcIso(now, -45),
      cover: mediaIds.projectA,
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: '[Mẫu] Video highlight dự án FPV Lễ hội Âm nhạc',
          poster: mediaIds.projectA,
          durationSec: 120,
          featured: true,
        },
      ],
      gallery: [
        {
          image: mediaIds.projectA,
          caption: '[Dữ liệu mẫu] Thiết lập tuyến bay an toàn trước giờ diễn.',
        },
      ],
      body: createRichText([
        '[Dữ liệu mẫu] Dự án minh họa năng lực quay FPV xuyên khu vực khán giả kết hợp Flycam toàn cảnh.',
        '[Dữ liệu mẫu] Toàn bộ kịch bản bay được diễn tập kỹ lưỡng theo quy trình an toàn sự kiện.',
      ]),
      relatedCourses: [fpvCineId, flycamCineId],
      terms: [termId('loai-job', 'cinematic'), termId('loai-job', 'su-kien')],
      crew: [namId, haId],
    },
    {
      slug: 'du-an-mau-khao-sat-uav-nong-nghiep-da-nang',
      title: '[Mẫu] Khảo sát địa hình và lập bản đồ UAV tại Đà Nẵng',
      summary:
        '[Dữ liệu mẫu] Ứng dụng UAV bay tự động thu thập ảnh trực giao phục vụ khảo sát hạ tầng và nông nghiệp công nghệ cao.',
      clientName: '[Mẫu] Doanh nghiệp Hạ tầng Miền Trung',
      projectDate: addVnDaysUtcIso(now, -30),
      cover: mediaIds.projectB,
      videos: [
        {
          provider: 'vimeo' as const,
          url: 'https://vimeo.com/76979871',
          title: '[Mẫu] Hậu trường triển khai bay khảo sát UAV tại Đà Nẵng',
          poster: mediaIds.projectB,
          durationSec: 150,
          featured: true,
        },
      ],
      gallery: [
        {
          image: mediaIds.projectB,
          caption: '[Dữ liệu mẫu] Lập đường bay tự động trên khu vực khảo sát.',
        },
      ],
      body: createRichText([
        '[Dữ liệu mẫu] Dự án minh họa quy trình xin phép bay, thiết lập lưới ảnh trực giao và xuất dữ liệu địa hình.',
      ]),
      relatedCourses: [uavAId, uavBId],
      terms: [termId('loai-job', 'khao-sat'), termId('loai-job', 'nong-nghiep')],
      crew: [quanId],
    },
    {
      slug: 'du-an-mau-phun-thuoc-drone-nong-nghiep-an-giang',
      title: '[Mẫu] Phun thuốc 120 ha lúa bằng drone nông nghiệp tại An Giang',
      summary:
        '[Dữ liệu mẫu] Triển khai đội drone nông nghiệp bay tự động phủ đều 120 ha cánh đồng mẫu lớn theo lộ trình GPS.',
      clientName: '[Mẫu] Hợp tác xã Nông nghiệp An Giang',
      projectDate: addVnDaysUtcIso(now, -15),
      cover: mediaIds.projectC,
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
          title: '[Mẫu] Video triển khai drone nông nghiệp 120 ha tại An Giang',
          poster: mediaIds.projectC,
          durationSec: 160,
          featured: true,
        },
      ],
      gallery: [
        {
          image: mediaIds.projectC,
          caption: '[Dữ liệu mẫu] Căn chỉnh tuyến bay tự động trên cánh đồng mẫu lớn.',
        },
      ],
      body: createRichText([
        '[Dữ liệu mẫu] Dự án minh họa ứng dụng UAV nông nghiệp thực tế giúp giảm công lao động và tối ưu liều lượng phun.',
      ]),
      relatedCourses: [uavAId, uavBId],
      terms: [termId('loai-job', 'nong-nghiep')],
      crew: [quanId, baoId],
    },
  ]

  const projectStats = createEmptyStats()

  for (const spec of projectSpecs) {
    const existing = await payload.find({
      collection: 'projects',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      projectStats.reused += 1
      projectStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'projects',
      data: {
        title: spec.title,
        slug: spec.slug,
        summary: spec.summary,
        clientName: spec.clientName,
        projectDate: spec.projectDate,
        cover: spec.cover,
        videos: spec.videos,
        gallery: spec.gallery,
        body: spec.body,
        terms: spec.terms,
        relatedCourses: spec.relatedCourses,
        crew: spec.crew,
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    projectStats.created += 1
    projectStats.ids.push(created.id)
  }

  // 7. Student Stories (2 published sample stories with valid consent)
  const storySpecs = [
    {
      slug: 'cau-chuyen-mau-anh-minh-phi-cong-fpv',
      title: '[Mẫu] Anh Minh — từ người mới đến phi công FPV sự kiện',
      studentName: '[Mẫu] Nguyễn Đức Minh',
      avatar: mediaIds.student,
      course: fpvCineId,
      classId: almostFullClassId,
      outcomeHeadline: '[Dữ liệu mẫu] Nhận dự án quay FPV thương mại đầu tiên sau 8 tuần luyện bay',
      summary:
        '[Dữ liệu mẫu] Chia sẻ hành trình luyện mô phỏng, thực hành tại sân bay và tham gia ekip quay sự kiện.',
      body: createRichText([
        '[Dữ liệu mẫu] Câu chuyện mẫu minh họa bố cục trang câu chuyện học viên gắn với khóa FPV Cinematic.',
      ]),
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://youtu.be/M7lc1UVf-VE',
          title: '[Mẫu] Video sản phẩm thực hành của học viên Minh',
          poster: mediaIds.student,
          durationSec: 95,
          featured: true,
        },
      ],
      consentConfirmed: true,
      consentNote:
        '[Dữ liệu mẫu] Học viên mẫu đã đồng ý công khai câu chuyện qua Zalo (01/12/2026).',
      publishedAt: addVnDaysUtcIso(now, -15),
    },
    {
      slug: 'cau-chuyen-mau-chi-lan-flycam-du-lich',
      title: '[Mẫu] Chị Lan — sản xuất series du lịch bằng Flycam Cinematic',
      studentName: '[Mẫu] Trần Ngọc Lan',
      avatar: mediaIds.student,
      course: flycamCineId,
      classId: undefined,
      outcomeHeadline:
        '[Dữ liệu mẫu] Làm chủ Flycam an toàn và tự quay dựng series du lịch miền Trung',
      summary:
        '[Dữ liệu mẫu] Từ bỡ ngỡ với quy định bay đến tự tin lập kế hoạch quay ngoại cảnh bằng Flycam.',
      body: createRichText([
        '[Dữ liệu mẫu] Câu chuyện mẫu minh họa bố cục hiển thị câu chuyện học viên trên trang khóa Flycam Cinematic.',
      ]),
      videos: [
        {
          provider: 'vimeo' as const,
          url: 'https://vimeo.com/148751763',
          title: '[Mẫu] Clip thực hành Flycam Cinematic của học viên Lan',
          poster: mediaIds.student,
          durationSec: 110,
          featured: true,
        },
      ],
      consentConfirmed: true,
      consentNote:
        '[Dữ liệu mẫu] Học viên mẫu đã đồng ý công khai câu chuyện qua email (03/12/2026).',
      publishedAt: addVnDaysUtcIso(now, -10),
    },
  ]

  const storyStats = createEmptyStats()

  for (const spec of storySpecs) {
    const existing = await payload.find({
      collection: 'student-stories',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      storyStats.reused += 1
      storyStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'student-stories',
      data: {
        title: spec.title,
        slug: spec.slug,
        studentName: spec.studentName,
        avatar: spec.avatar,
        course: spec.course,
        class: spec.classId,
        outcomeHeadline: spec.outcomeHeadline,
        summary: spec.summary,
        body: spec.body,
        videos: spec.videos,
        consentConfirmed: spec.consentConfirmed,
        consentNote: spec.consentNote,
        publishedAt: spec.publishedAt,
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    storyStats.created += 1
    storyStats.ids.push(created.id)
  }

  // 8. Posts (3 sample posts)
  const postSpecs = [
    {
      slug: 'bai-viet-mau-quy-dinh-phap-ly-bay-uav',
      title: '[Mẫu] Tổng quan quy định pháp lý và chứng chỉ bay UAV tại Việt Nam',
      excerpt:
        '[Dữ liệu mẫu] Các điểm người mới cần biết về đăng ký thiết bị, khu vực hạn chế bay và chứng chỉ điều khiển UAV.',
      author: quanId,
      publishedAt: addVnDaysUtcIso(now, -20),
      body: createRichText([
        '[Dữ liệu mẫu] Bài viết minh họa nội dung kiến thức pháp lý bay UAV trên mục Tin tức / Blog của BAY Academy.',
      ]),
      videos: [
        {
          provider: 'youtube' as const,
          url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          title: '[Mẫu] Tóm tắt quy định pháp lý bay UAV tại Việt Nam',
          poster: mediaIds.post,
          durationSec: 125,
          featured: true,
        },
      ],
    },
    {
      slug: 'bai-viet-mau-chon-flycam-hay-fpv-cho-nguoi-moi',
      title: '[Mẫu] Người mới nên bắt đầu từ Flycam hay FPV?',
      excerpt:
        '[Dữ liệu mẫu] So sánh mục đích sử dụng, thời gian làm quen và lộ trình luyện tập an toàn giữa Flycam và FPV.',
      author: namId,
      publishedAt: addVnDaysUtcIso(now, -12),
      body: createRichText([
        '[Dữ liệu mẫu] Bài viết minh họa nội dung tư vấn lộ trình học tập cho người mới tìm hiểu thiết bị bay.',
      ]),
    },
    {
      slug: 'bai-viet-mau-chuan-bi-truoc-buoi-bay-du-luon-dau-tien',
      title: '[Mẫu] 5 điều cần chuẩn bị trước buổi thực hành Dù lượn đầu tiên',
      excerpt:
        '[Dữ liệu mẫu] Hướng dẫn chuẩn bị trang phục, thể lực, theo dõi thời tiết và quy tắc an toàn trên bãi bay.',
      author: baoId,
      publishedAt: addVnDaysUtcIso(now, -5),
      body: createRichText([
        '[Dữ liệu mẫu] Bài viết minh họa checklist an toàn trước khi học viên ra bãi thực hành Dù lượn.',
      ]),
    },
  ]

  const postStats = createEmptyStats()

  for (const spec of postSpecs) {
    const existing = await payload.find({
      collection: 'posts',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      postStats.reused += 1
      postStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'posts',
      data: {
        title: spec.title,
        slug: spec.slug,
        excerpt: spec.excerpt,
        cover: mediaIds.post,
        body: spec.body,
        videos: 'videos' in spec ? spec.videos : [],
        author: spec.author,
        publishedAt: spec.publishedAt,
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    postStats.created += 1
    postStats.ids.push(created.id)
  }

  // 8b. Value-pillar Pages for `home.why_bay` (4 pillars aligned with landing-page-demo-v2)
  const whyBayPageSpecs = [
    {
      slug: 'vi-sao-chon-bay-thuc-hanh-moi-buoi',
      title: 'Bay thật mỗi buổi',
      summary:
        'Tối đa 6 học viên mỗi huấn luyện viên, thực hành trực tiếp tại sân bay chuẩn an toàn.',
    },
    {
      slug: 'vi-sao-chon-bay-giang-vien-hanh-nghe',
      title: 'Giảng viên đang hành nghề',
      summary: 'Đội ngũ phi công đang trực tiếp làm quay phim, khảo sát và nông nghiệp thực tế.',
    },
    {
      slug: 'vi-sao-chon-bay-thiet-bi-duoc-cap',
      title: 'Thiết bị được cấp',
      summary: 'Học viện chuẩn bị sẵn thiết bị bay và mô phỏng; không cần mua máy trước khi học.',
    },
    {
      slug: 'vi-sao-chon-bay-ho-tro-phap-ly-viec-lam',
      title: 'Hỗ trợ pháp lý và việc làm',
      summary: 'Hướng dẫn thủ tục xin phép bay hợp pháp và kết nối cơ hội tham gia dự án thực tế.',
    },
  ] as const

  const pageStats = createEmptyStats()
  const pageIdBySlug = new Map<string, number>()

  for (const spec of whyBayPageSpecs) {
    const existing = await payload.find({
      collection: 'pages',
      where: { slug: { equals: spec.slug } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      pageIdBySlug.set(spec.slug, existingDoc.id)
      pageStats.reused += 1
      pageStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'pages',
      data: {
        title: spec.title,
        slug: spec.slug,
        summary: spec.summary,
        body: createRichText([spec.summary]),
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    pageIdBySlug.set(spec.slug, created.id)
    pageStats.created += 1
    pageStats.ids.push(created.id)
  }

  // 8c. Privacy Policy static page (BR-PRV-01 / E7-03, Nghị định 13/2023/NĐ-CP) — idempotent
  const privacyPageSlug = 'chinh-sach-bao-mat'
  const existingPrivacyPage = await payload.find({
    collection: 'pages',
    where: { slug: { equals: privacyPageSlug } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    ...opOpts(),
  })
  let privacyPageId: number
  if (existingPrivacyPage.docs[0]) {
    privacyPageId = existingPrivacyPage.docs[0].id
    pageIdBySlug.set(privacyPageSlug, privacyPageId)
    pageStats.reused += 1
    pageStats.ids.push(privacyPageId)
  } else {
    const createdPrivacyPage = await payload.create({
      collection: 'pages',
      data: {
        title: 'Chính sách bảo mật & Bảo vệ dữ liệu cá nhân',
        slug: privacyPageSlug,
        summary:
          'Quy định thu thập, sử dụng, lưu trữ và bảo vệ dữ liệu cá nhân của học viên theo Nghị định 13/2023/NĐ-CP.',
        body: createStructuredRichText([
          {
            type: 'quote',
            text: '[Bản mẫu – cần luật sư rà soát trước khi ra mắt] Nội dung dưới đây là bản mẫu tham khảo được soạn theo Nghị định 13/2023/NĐ-CP về bảo vệ dữ liệu cá nhân. Đơn vị vận hành cần rà soát pháp lý và điều chỉnh phù hợp trước khi đưa vào sử dụng chính thức.',
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '1. Dữ liệu cá nhân chúng tôi thu thập',
          },
          {
            type: 'paragraph',
            text: 'Khi anh/chị gửi biểu mẫu đăng ký lớp học, đăng ký chờ đợt sau, đăng ký sớm hoặc cung cấp thông tin qua điện thoại/Zalo, chúng tôi chỉ thu thập các dữ liệu cá nhân cơ bản sau:',
          },
          {
            type: 'bulletList',
            items: [
              'Họ và tên học viên hoặc người đăng ký.',
              'Số điện thoại liên hệ (dùng làm căn cứ xác minh, tư vấn và chống tạo phiếu trùng).',
              'Địa chỉ email (tùy chọn, nếu khách hàng cung cấp).',
              'Tài khoản / số Zalo liên hệ (tùy chọn, nếu khác số điện thoại chính).',
              'Ghi chú, yêu cầu tư vấn, khóa học/lớp học quan tâm, địa điểm và thời gian học mong muốn.',
              'Thời điểm xác nhận đồng ý xử lý dữ liệu cá nhân theo biểu mẫu đăng ký.',
            ],
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '2. Mục đích xử lý dữ liệu cá nhân',
          },
          {
            type: 'bulletList',
            items: [
              'Liên hệ tư vấn lộ trình học, điều kiện bay và giải đáp thắc mắc về khóa học.',
              'Sắp xếp lớp khai giảng, thông báo mở lớp khi đủ sĩ số nhóm chờ và quản lý giữ chỗ học viên.',
              'Ghi nhận, đối soát khoản thu học phí (kèm mã phiếu chuyển khoản) và hỗ trợ hoàn tiền/chuyển lớp khi phát sinh thay đổi lịch học.',
              'Thống kê tổng hợp chất lượng tuyển sinh và cải thiện chương trình đào tạo (không sử dụng thông tin định danh cá nhân trong báo cáo công khai).',
            ],
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '3. Thời gian lưu trữ dữ liệu',
          },
          {
            type: 'paragraph',
            text: 'Dữ liệu cá nhân được lưu trữ trong khoảng thời gian cần thiết để thực hiện mục đích tư vấn, đào tạo và chăm sóc học viên, hoặc cho đến khi chủ thể dữ liệu gửi yêu cầu rút lại sự đồng ý / xóa dữ liệu hợp lệ. Đối với các phiếu đăng ký đã phát sinh khoản thu học phí, chứng từ kế toán và số liệu thanh toán được lưu trữ theo thời hạn quy định của pháp luật về kế toán; khi học viên yêu cầu xóa dữ liệu, hệ thống sẽ thực hiện ẩn danh hóa hoàn toàn thông tin cá nhân nhưng vẫn bảo toàn sổ sách tài chính.',
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '4. Bên tiếp nhận, chia sẻ dữ liệu và biện pháp bảo vệ',
          },
          {
            type: 'bulletList',
            items: [
              'Chúng tôi cam kết tuyệt đối không bán, cho thuê, trao đổi hoặc chia sẻ dữ liệu cá nhân của học viên cho bên thứ ba vì mục đích thương mại hay quảng cáo.',
              'Dữ liệu chỉ được truy cập nội bộ theo phân quyền nghiêm ngặt: Quản trị viên và Tư vấn viên phụ trách trực tiếp phiếu đăng ký; biên tập viên nội dung và khách truy cập công khai không có quyền xem dữ liệu phiếu.',
              'Kênh thông báo nhanh Telegram nội bộ chỉ nhận mã phiếu, loại phiếu, khóa học và lịch/địa điểm mong muốn — tuyệt đối không gửi họ tên, số điện thoại, email, Zalo hay ghi chú cá nhân (PII) của khách hàng.',
              'Các câu chuyện học viên trên website chỉ được xuất bản khi có xác nhận đồng ý rõ ràng từ học viên và sẽ được gỡ về bản nháp ngay khi có yêu cầu.',
            ],
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '5. Quyền của chủ thể dữ liệu (theo Nghị định 13/2023/NĐ-CP)',
          },
          {
            type: 'bulletList',
            items: [
              'Quyền được biết và quyền đồng ý hoặc không đồng ý cho phép xử lý dữ liệu cá nhân.',
              'Quyền truy cập, xem và yêu cầu trích xuất bản sao toàn bộ dữ liệu cá nhân gắn với số điện thoại của mình (định dạng JSON hoặc CSV).',
              'Quyền yêu cầu chỉnh sửa thông tin cá nhân chưa chính xác.',
              'Quyền rút lại sự đồng ý và yêu cầu ẩn danh hóa hoặc xóa vĩnh viễn dữ liệu cá nhân (xóa vĩnh viễn áp dụng khi chưa phát sinh chứng từ thu học phí; nếu đã có khoản thu sẽ thực hiện ẩn danh hóa theo quy định kế toán).',
              'Quyền yêu cầu gỡ bỏ bài viết/câu chuyện học viên có gắn thông tin của mình.',
            ],
          },
          {
            type: 'heading',
            tag: 'h2',
            text: '6. Cách liên hệ gửi yêu cầu và thời hạn phản hồi',
          },
          {
            type: 'paragraph',
            text: 'Để thực hiện quyền xem, trích xuất, chỉnh sửa, ẩn danh hóa, xóa dữ liệu hoặc rút lại sự đồng ý, anh/chị vui lòng liên hệ trực tiếp qua số Hotline hoặc địa chỉ Email hiển thị tại khung "Thông tin liên hệ hỗ trợ" bên dưới trang này (lấy tự động từ Cài đặt hệ thống) kèm số điện thoại đã dùng khi đăng ký. Quản trị viên sẽ xác minh chủ thể và xử lý yêu cầu theo đúng thời hạn quy định tại Nghị định 13/2023/NĐ-CP; mọi thao tác xử lý đều được ghi nhật ký kiểm toán nội bộ.',
          },
        ]),
        _status: 'published',
      },
      overrideAccess: true,
      ...opOpts(),
    })
    privacyPageId = createdPrivacyPage.id
    pageIdBySlug.set(privacyPageSlug, privacyPageId)
    pageStats.created += 1
    pageStats.ids.push(privacyPageId)
  }

  // 9. Default Placement Slots (E3-01 / HOME-01)
  const slotStats = createEmptyStats()
  const slotIdByKey = new Map<string, number>()

  const uatExploreItems = [
    {
      image: mediaIds.course,
      title: 'Khóa học',
      description: 'Lộ trình thực hành bài bản từ nhập môn đến chứng chỉ điều khiển UAV.',
      href: '/courses/',
    },
    {
      image: mediaIds.projectA,
      title: 'Dự án thực tế',
      description: 'Các dự án quay FPV, sự kiện, khảo sát địa hình và nông nghiệp đã triển khai.',
      href: '/projects/',
    },
    {
      image: mediaIds.post,
      title: 'Cộng đồng',
      description:
        'Kiến thức pháp lý bay, kinh nghiệm chọn thiết bị và góc nhìn phi công thực chiến.',
      href: '/blog/',
    },
    {
      image: mediaIds.instructor,
      title: 'Giới thiệu',
      description:
        'Đội ngũ giảng viên đang hành nghề cùng hệ thống sân bay thực hành chuẩn an toàn.',
      href: '/about/',
    },
  ]

  const firstStoryId = storyStats.ids[0]

  for (const spec of DEFAULT_SLOT_DEFINITIONS) {
    const existing = await payload.find({
      collection: 'slots',
      where: { key: { equals: spec.key } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      if (spec.key === 'course.stories' && existingDoc.title === 'Học viên sau khóa học này') {
        await payload.update({
          collection: 'slots',
          id: existingDoc.id,
          data: { title: spec.title },
          overrideAccess: true,
          ...opOpts(),
        })
      }

      // HOME-01 UAT defaults: populate ONLY when empty so admin edits are never overwritten
      if (spec.key === 'home.campaign') {
        const existingCourses = existingDoc.campaignConfig?.courses
        if (!Array.isArray(existingCourses) || existingCourses.length === 0) {
          await payload.update({
            collection: 'slots',
            id: existingDoc.id,
            data: {
              campaignConfig: {
                eyebrow: existingDoc.campaignConfig?.eyebrow || spec.campaignConfig?.eyebrow,
                secondaryCtaLabel:
                  existingDoc.campaignConfig?.secondaryCtaLabel ||
                  spec.campaignConfig?.secondaryCtaLabel,
                secondaryCtaHref:
                  existingDoc.campaignConfig?.secondaryCtaHref ||
                  spec.campaignConfig?.secondaryCtaHref,
                footnote: existingDoc.campaignConfig?.footnote || spec.campaignConfig?.footnote,
                courses: [uavAId, uavBId],
              },
            },
            overrideAccess: true,
            ...opOpts(),
          })
        }
      } else if (spec.key === 'home.explore' && includeUatExploreItems) {
        const existingExplore = existingDoc.exploreItems
        if (!Array.isArray(existingExplore) || existingExplore.length === 0) {
          await payload.update({
            collection: 'slots',
            id: existingDoc.id,
            data: {
              exploreItems: uatExploreItems,
            },
            overrideAccess: true,
            ...opOpts(),
          })
        }
      } else if (spec.key === 'home.proof') {
        const hasStory = Boolean(existingDoc.proofConfig?.story)
        const hasPerson = Boolean(existingDoc.proofConfig?.person)
        if (!hasStory && !hasPerson && firstStoryId !== undefined) {
          await payload.update({
            collection: 'slots',
            id: existingDoc.id,
            data: {
              proofConfig: {
                story: firstStoryId,
                person: quanId,
              },
            },
            overrideAccess: true,
            ...opOpts(),
          })
        }
      }

      slotIdByKey.set(spec.key, existingDoc.id)
      slotStats.reused += 1
      slotStats.ids.push(existingDoc.id)
      continue
    }

    const created = await payload.create({
      collection: 'slots',
      data: {
        key: spec.key,
        label: spec.label,
        enabled: spec.enabled,
        mode: spec.mode,
        allowedTypes: spec.allowedTypes,
        limit: spec.limit,
        emptyBehavior: spec.emptyBehavior,
        title: spec.title,
        subtitle: spec.subtitle,
        displayOrder: spec.displayOrder,
        autoRule: spec.autoRule,
        ...(spec.key === 'home.campaign'
          ? {
              campaignConfig: {
                ...spec.campaignConfig,
                courses: [uavAId, uavBId],
              },
            }
          : {}),
        ...(spec.key === 'home.explore' && includeUatExploreItems
          ? { exploreItems: uatExploreItems }
          : {}),
        ...(spec.key === 'home.proof' && firstStoryId !== undefined
          ? {
              proofConfig: {
                story: firstStoryId,
                person: quanId,
              },
            }
          : {}),
      },
      overrideAccess: true,
      ...opOpts(),
    })
    slotIdByKey.set(spec.key, created.id)
    slotStats.created += 1
    slotStats.ids.push(created.id)
  }

  // 9b. Default sample Placement Items (E3-03 / E3-04 / E3-07) — strictly idempotent
  const placementItemStats = createEmptyStats()
  const firstProjectId = projectStats.ids[0]
  const firstPostId = postStats.ids[0]

  // Clean up legacy sample instructor placement-items in `home.why_bay` when upgrading existing dev DBs
  const whyBaySlotId = slotIdByKey.get('home.why_bay')
  if (whyBaySlotId !== undefined) {
    const existingWhyBay = await payload.find({
      collection: 'placement-items',
      where: { slot: { equals: whyBaySlotId } },
      limit: 50,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    for (const item of existingWhyBay.docs) {
      if (
        item.content?.relationTo === 'people' &&
        typeof item.note === 'string' &&
        item.note.startsWith('[Mẫu] Điểm nổi bật đội ngũ')
      ) {
        await payload.delete({
          collection: 'placement-items',
          id: item.id,
          overrideAccess: true,
          ...opOpts(),
        })
      }
    }
  }

  const placementSpecs: Array<{
    slotKey: string
    relationTo: 'courses' | 'projects' | 'posts' | 'pages'
    value: number | undefined
    order: number
    note: string
  }> = [
    {
      slotKey: 'home.hero',
      relationTo: 'courses',
      value: fpvCineId,
      order: 1,
      note: '[Mẫu] Khóa học tiêu điểm tại Hero trang chủ',
    },
    {
      slotKey: 'home.showreel',
      relationTo: 'projects',
      value: firstProjectId,
      order: 1,
      note: '[Mẫu] Dự án video Showreel trang chủ',
    },
    {
      slotKey: 'home.hot_trend',
      relationTo: 'courses',
      value: fpvCineId,
      order: 1,
      note: '[Mẫu] Hot Trend #1 — Khóa học nổi bật',
    },
    {
      slotKey: 'home.hot_trend',
      relationTo: 'posts',
      value: firstPostId,
      order: 2,
      note: '[Mẫu] Hot Trend #2 — Bài viết pháp lý UAV',
    },
    {
      slotKey: 'home.hot_trend',
      relationTo: 'projects',
      value: firstProjectId,
      order: 3,
      note: '[Mẫu] Hot Trend #3 — Dự án thực tế nổi bật',
    },
    {
      slotKey: 'home.why_bay',
      relationTo: 'pages',
      value: pageIdBySlug.get('vi-sao-chon-bay-thuc-hanh-moi-buoi'),
      order: 1,
      note: '[Mẫu] Điểm giá trị BAY #1',
    },
    {
      slotKey: 'home.why_bay',
      relationTo: 'pages',
      value: pageIdBySlug.get('vi-sao-chon-bay-giang-vien-hanh-nghe'),
      order: 2,
      note: '[Mẫu] Điểm giá trị BAY #2',
    },
    {
      slotKey: 'home.why_bay',
      relationTo: 'pages',
      value: pageIdBySlug.get('vi-sao-chon-bay-thiet-bi-duoc-cap'),
      order: 3,
      note: '[Mẫu] Điểm giá trị BAY #3',
    },
    {
      slotKey: 'home.why_bay',
      relationTo: 'pages',
      value: pageIdBySlug.get('vi-sao-chon-bay-ho-tro-phap-ly-viec-lam'),
      order: 4,
      note: '[Mẫu] Điểm giá trị BAY #4',
    },
  ]

  const existingPlacementBySlotId = new Map<
    number,
    Array<{ id: number; relationTo: string; valueId: string }>
  >()

  for (const spec of placementSpecs) {
    const slotId = slotIdByKey.get(spec.slotKey)
    if (slotId === undefined || spec.value === undefined) {
      continue
    }

    let existingList = existingPlacementBySlotId.get(slotId)
    if (!existingList) {
      const found = await payload.find({
        collection: 'placement-items',
        where: { slot: { equals: slotId } },
        limit: 50,
        depth: 0,
        overrideAccess: true,
        ...opOpts(),
      })
      existingList = found.docs
        .filter((doc) => doc.content && typeof doc.content === 'object')
        .map((doc) => ({
          id: doc.id,
          relationTo: String(doc.content.relationTo),
          valueId: String(
            typeof doc.content.value === 'object' && doc.content.value !== null
              ? doc.content.value.id
              : doc.content.value,
          ),
        }))
      existingPlacementBySlotId.set(slotId, existingList)
    }

    const match = existingList.find(
      (item) => item.relationTo === spec.relationTo && item.valueId === String(spec.value),
    )
    if (match) {
      placementItemStats.reused += 1
      placementItemStats.ids.push(match.id)
      continue
    }

    const created = await payload.create({
      collection: 'placement-items',
      data: {
        slot: slotId,
        content: {
          relationTo: spec.relationTo,
          value: spec.value,
        },
        order: spec.order,
        enabled: true,
        note: spec.note,
      },
      overrideAccess: true,
      ...opOpts(),
    })
    existingList.push({
      id: created.id,
      relationTo: spec.relationTo,
      valueId: String(spec.value),
    })
    placementItemStats.created += 1
    placementItemStats.ids.push(created.id)
  }

  // 10. Sample SiteSettings (contact & trustStats) and Navigation (header & footer) — idempotent
  let siteSettingsUpdated = false
  let navigationUpdated = false

  const currentSettings = await payload.findGlobal({
    slug: 'site-settings',
    depth: 0,
    overrideAccess: true,
    ...opOpts(),
  })
  const needsSettingsSeed =
    !currentSettings.contact?.hotline &&
    (!Array.isArray(currentSettings.trustStats) || currentSettings.trustStats.length === 0)
  const needsSeoSeed = !currentSettings.seo?.defaultOgImage

  if (needsSettingsSeed) {
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        siteName: 'BAY Academy',
        seo: {
          defaultDescription:
            'Học viện đào tạo bay UAV, Flycam, FPV và Dù lượn thực chiến tại Việt Nam.',
          defaultOgImage: mediaIds.course,
        },
        contact: {
          hotline: '0900 000 000',
          email: 'lienhe@bayacademy.com.vn',
          address: '[Dữ liệu mẫu] Hà Nội · TP.HCM · Đà Nẵng',
          zaloUrl: 'https://zalo.me/0900000000',
          fanpageUrl: 'https://facebook.com/bayacademy.vn',
          youtubeUrl: 'https://youtube.com/@bayacademy',
        },
        trustStats: [
          { value: '1.200+', label: '[Mẫu] học viên tốt nghiệp' },
          { value: '350+', label: '[Mẫu] dự án bay thực tế' },
          { value: '4', label: '[Mẫu] nhóm khóa học' },
          { value: '3', label: '[Mẫu] sân bay thực hành' },
        ],
      },
      overrideAccess: true,
      ...opOpts(),
    })
    siteSettingsUpdated = true
  } else if (needsSeoSeed) {
    await payload.updateGlobal({
      slug: 'site-settings',
      data: {
        seo: {
          defaultDescription:
            currentSettings.seo?.defaultDescription?.trim() ||
            'Học viện đào tạo bay UAV, Flycam, FPV và Dù lượn thực chiến tại Việt Nam.',
          defaultOgImage: currentSettings.seo?.defaultOgImage ?? mediaIds.course,
        },
      },
      overrideAccess: true,
      ...opOpts(),
    })
    siteSettingsUpdated = true
  }

  const currentNavigation = await payload.findGlobal({
    slug: 'navigation',
    depth: 0,
    overrideAccess: true,
    ...opOpts(),
  })
  const needsNavigationSeed =
    (!Array.isArray(currentNavigation.header) || currentNavigation.header.length === 0) &&
    (!Array.isArray(currentNavigation.footer) || currentNavigation.footer.length === 0)

  if (needsNavigationSeed) {
    const uavTermId = termId('linh-vuc', 'chung-chi-uav')
    const flycamTermId = termId('linh-vuc', 'flycam')
    const fpvTermId = termId('linh-vuc', 'fpv')
    const paraTermId = termId('linh-vuc', 'du-luon')

    await payload.updateGlobal({
      slug: 'navigation',
      data: {
        bayWorld: {
          enabled: false,
          homeLabel: 'HOMEPOINT',
        },
        header: [
          {
            label: 'Khóa học',
            linkType: 'url',
            url: '/courses/',
            visible: true,
            zoneCode: 'TRAINING ZONE',
            distanceM: 450,
            headingDeg: 315,
            mapLabelSide: 'right',
            children: [
              {
                label: 'Chứng chỉ UAV',
                linkType: 'term',
                termTarget: uavTermId,
                visible: true,
              },
              {
                label: 'Flycam',
                linkType: 'term',
                termTarget: flycamTermId,
                visible: true,
              },
              {
                label: 'FPV',
                linkType: 'term',
                termTarget: fpvTermId,
                visible: true,
              },
              {
                label: 'Dù lượn',
                linkType: 'term',
                termTarget: paraTermId,
                visible: true,
              },
            ],
          },
          {
            label: 'Dự án thực tế',
            linkType: 'url',
            url: '/projects/',
            visible: true,
            zoneCode: 'MISSION FIELD',
            distanceM: 650,
            headingDeg: 40,
            mapLabelSide: 'right',
          },
          {
            label: 'Cộng đồng',
            linkType: 'url',
            url: '/blog/',
            visible: true,
            zoneCode: 'PILOT NETWORK',
            distanceM: 800,
            headingDeg: 110,
            mapLabelSide: 'right',
          },
          {
            label: 'Giới thiệu',
            linkType: 'url',
            url: '/about/',
            visible: true,
            zoneCode: 'ORIGIN POINT',
            distanceM: 250,
            headingDeg: 170,
            mapLabelSide: 'right',
          },
          {
            label: 'Liên hệ',
            linkType: 'url',
            url: '/contact/',
            visible: true,
            zoneCode: 'CONTROL TOWER',
            distanceM: 1200,
            headingDeg: 220,
            mapLabelSide: 'right',
          },
          {
            label: 'BAY Store',
            linkType: 'url',
            url: '/store/',
            visible: true,
            featureFlag: 'store',
            zoneCode: 'EQUIPMENT HANGAR',
            distanceM: 1000,
            headingDeg: 270,
            mapLabelSide: 'right',
          },
        ],
        footer: [
          {
            title: 'Khóa học',
            visible: true,
            items: [
              {
                label: 'Chứng chỉ UAV',
                linkType: 'term',
                termTarget: uavTermId,
                visible: true,
              },
              {
                label: 'Flycam',
                linkType: 'term',
                termTarget: flycamTermId,
                visible: true,
              },
              {
                label: 'FPV',
                linkType: 'term',
                termTarget: fpvTermId,
                visible: true,
              },
              {
                label: 'Dù lượn',
                linkType: 'term',
                termTarget: paraTermId,
                visible: true,
              },
            ],
          },
          {
            title: 'Thông tin',
            visible: true,
            items: [
              {
                label: 'Dự án thực tế',
                linkType: 'url',
                url: '/projects/',
                visible: true,
              },
              {
                label: 'Cộng đồng & Bài viết',
                linkType: 'url',
                url: '/blog/',
                visible: true,
              },
              {
                label: 'Tất cả khóa học',
                linkType: 'url',
                url: '/courses/',
                visible: true,
              },
              {
                label: 'Chính sách bảo mật',
                linkType: 'page',
                pageTarget: privacyPageId,
                visible: true,
              },
              {
                label: 'BAY Store',
                linkType: 'url',
                url: '/store/',
                visible: true,
                featureFlag: 'store',
              },
            ],
          },
        ],
      },
      overrideAccess: true,
      ...opOpts(),
    })
    navigationUpdated = true
  } else {
    // Idempotent upgrades on existing DBs:
    // 1. Ensure footer includes the Privacy Policy page link (BR-PRV-01 / E7-03)
    // 2. Fill default NAV-01 BAY World zones ONLY where empty (never overwrite admin edits)
    const existingHeader = Array.isArray(currentNavigation.header) ? currentNavigation.header : []
    const existingFooter = Array.isArray(currentNavigation.footer) ? currentNavigation.footer : []
    const hasPrivacyLink = existingFooter.some((col) =>
      (col.items ?? []).some((item) => {
        if (item.linkType === 'page') {
          const targetId =
            typeof item.pageTarget === 'object' && item.pageTarget !== null
              ? item.pageTarget.id
              : item.pageTarget
          return targetId === privacyPageId
        }
        return (
          item.linkType === 'url' &&
          typeof item.url === 'string' &&
          item.url.includes('chinh-sach-bao-mat')
        )
      }),
    )

    const { header: backfilledHeader, changed: headerZonesChanged } =
      applyDefaultBayWorldZones(existingHeader)

    const needsHomeLabelDefault = !currentNavigation.bayWorld?.homeLabel?.trim()
    const updatePatch: Record<string, unknown> = {}

    if (headerZonesChanged) {
      updatePatch.header = backfilledHeader
    }
    if (needsHomeLabelDefault) {
      updatePatch.bayWorld = {
        enabled: currentNavigation.bayWorld?.enabled === true,
        homeLabel: 'HOMEPOINT',
      }
    }
    if (!hasPrivacyLink && existingFooter.length > 0) {
      const targetIdx = Math.max(
        0,
        existingFooter.findIndex((col) => col.title === 'Thông tin'),
      )
      updatePatch.footer = existingFooter.map((col, idx) =>
        idx === targetIdx
          ? {
              ...col,
              items: [
                ...(col.items ?? []),
                {
                  label: 'Chính sách bảo mật',
                  linkType: 'page' as const,
                  pageTarget: privacyPageId,
                  visible: true,
                },
              ],
            }
          : col,
      )
    }

    if (Object.keys(updatePatch).length > 0) {
      await payload.updateGlobal({
        slug: 'navigation',
        data: updatePatch,
        overrideAccess: true,
        ...opOpts(),
      })
      navigationUpdated = true
    }
  }

  return {
    result: {
      media: mediaStats,
      vocabularies: vocabularyStats,
      terms: termStats,
      slots: slotStats,
      placementItems: placementItemStats,
      locations: locationStats,
      people: peopleStats,
      courses: courseStats,
      classes: classStats,
      projects: projectStats,
      studentStories: storyStats,
      posts: postStats,
      pages: pageStats,
      globals: {
        siteSettingsUpdated,
        navigationUpdated,
      },
    },
    refs: {
      hnId,
      hcmId,
      uavAId,
      fpvRtfId,
      flycamCineId,
      openUavAClassId,
      almostFullClassId,
    },
  }
}

/**
 * OPS-01: Seeds starter CMS content ONLY (media, locations, people, vocabularies/terms,
 * courses, future classes, projects, student stories, posts, pages, slots, placement items,
 * and site-settings / navigation globals).
 *
 * Strictly NEVER creates users, registrations, registration-activities, or payments.
 */
export async function seedStarterContent(
  payload: Payload,
  options: SeedStarterContentOptions = {},
): Promise<StarterContentResult> {
  const { result } = await seedStarterContentInternal(payload, options)
  return result
}

async function resolveDemoRefsFromDb(
  payload: Payload,
  options: SeedDemoOperationsOptions,
): Promise<StarterContentInternalRefs | null> {
  const opOpts = () => buildPayloadOpOptions(options)
  const [locationsRes, coursesRes, classesRes] = await Promise.all([
    payload.find({
      collection: 'locations',
      where: { slug: { in: ['ha-noi', 'tp-hcm'] } },
      limit: 10,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    }),
    payload.find({
      collection: 'courses',
      where: {
        slug: { in: ['chung-chi-uav-hang-a', 'fpv-ready-to-fly', 'flycam-cinematic'] },
      },
      limit: 10,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    }),
    payload.find({
      collection: 'classes',
      where: {
        name: {
          in: [
            '[Mẫu] Chứng chỉ UAV Hạng A – Hà Nội – Còn chỗ',
            '[Mẫu] FPV Ready to Fly – TP.HCM – Sắp đủ chỗ',
          ],
        },
      },
      limit: 10,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    }),
  ])

  const hnId = locationsRes.docs.find((doc) => doc.slug === 'ha-noi')?.id
  const hcmId = locationsRes.docs.find((doc) => doc.slug === 'tp-hcm')?.id
  const uavAId = coursesRes.docs.find((doc) => doc.slug === 'chung-chi-uav-hang-a')?.id
  const fpvRtfId = coursesRes.docs.find((doc) => doc.slug === 'fpv-ready-to-fly')?.id
  const flycamCineId = coursesRes.docs.find((doc) => doc.slug === 'flycam-cinematic')?.id

  if (
    hnId === undefined ||
    hcmId === undefined ||
    uavAId === undefined ||
    fpvRtfId === undefined ||
    flycamCineId === undefined
  ) {
    return null
  }

  const openUavAClassId = classesRes.docs.find(
    (doc) => doc.name === '[Mẫu] Chứng chỉ UAV Hạng A – Hà Nội – Còn chỗ',
  )?.id
  const almostFullClassId = classesRes.docs.find(
    (doc) => doc.name === '[Mẫu] FPV Ready to Fly – TP.HCM – Sắp đủ chỗ',
  )?.id

  return {
    hnId,
    hcmId,
    uavAId,
    fpvRtfId,
    flycamCineId,
    openUavAClassId,
    almostFullClassId,
  }
}

/**
 * OPS-01 / E5-01: Seeds demo CRM operations (registrations, registration-activities, payments)
 * strictly for non-production local/dev/test environments. Never called by production starter-content API.
 */
export async function seedDemoOperations(
  payload: Payload,
  options: SeedDemoOperationsOptions & { refs?: StarterContentInternalRefs } = {},
): Promise<DemoOperationsResult> {
  const now = options.now ?? new Date()
  const opOpts = (extraContext?: Record<string, unknown>) =>
    buildPayloadOpOptions(options, extraContext)

  const registrationStats = createEmptyStats()
  const activityStats = createEmptyStats()
  const paymentStats = createEmptyStats()

  if (process.env.NODE_ENV === 'production') {
    return {
      registrations: registrationStats,
      registrationActivities: activityStats,
      payments: paymentStats,
    }
  }

  const refs = options.refs ?? (await resolveDemoRefsFromDb(payload, options))
  if (!refs) {
    return {
      registrations: registrationStats,
      registrationActivities: activityStats,
      payments: paymentStats,
    }
  }

  const { hnId, hcmId, uavAId, fpvRtfId, flycamCineId, openUavAClassId, almostFullClassId } = refs

  interface SampleRegistrationSpec {
    code: string
    type: 'class' | 'waitlist' | 'early_bird'
    status: 'NEW' | 'CONTACTED' | 'WAITING' | 'HELD' | 'PAID'
    fullName: string
    phone: string
    email: string
    zalo: string
    course: number
    classId?: number
    preferredLocation: number
    preferredMonth?: string
    preferredSlot: 'weekend' | 'weekday' | 'flexible'
    source: 'web' | 'phone' | 'zalo' | 'manual'
    consentAt: string
    heldAt?: string
    paidAt?: string
    amountDueVnd?: number
    note: string
    internalNote: string
    activityKind: 'status_change' | 'call' | 'note' | 'payment'
    activityNote: string
    paymentAmountVnd?: number
    paymentRef?: string
  }

  const registrationSpecs: SampleRegistrationSpec[] = [
    {
      code: 'BAY-2612-M2A3',
      type: 'class',
      status: 'NEW',
      fullName: '[Mẫu] Nguyễn Minh An',
      phone: '0901000001',
      email: 'mau.an@bayacademy.test',
      zalo: '0901000001',
      course: uavAId,
      classId: openUavAClassId,
      preferredLocation: hnId,
      preferredSlot: 'weekend',
      source: 'web',
      consentAt: addVnDaysUtcIso(now, -1),
      note: '[Dữ liệu mẫu] Khách đăng ký đợt khai giảng Hà Nội qua website.',
      internalNote: '[Dữ liệu mẫu] Phiếu mới, chưa có tư vấn viên nhận.',
      activityKind: 'note',
      activityNote: '[Dữ liệu mẫu] Tiếp nhận phiếu đăng ký từ website.',
    },
    {
      code: 'BAY-2612-M3B4',
      type: 'class',
      status: 'CONTACTED',
      fullName: '[Mẫu] Trần Thu Hà',
      phone: '0901000002',
      email: 'mau.ha@bayacademy.test',
      zalo: '0901000002',
      course: fpvRtfId,
      classId: almostFullClassId,
      preferredLocation: hcmId,
      preferredSlot: 'weekend',
      source: 'phone',
      consentAt: addVnDaysUtcIso(now, -2),
      note: '[Dữ liệu mẫu] Khách gọi hotline hỏi lịch học FPV cuối tuần tại TP.HCM.',
      internalNote: '[Dữ liệu mẫu] Đã gọi tư vấn lần 1, khách đang cân nhắc lịch.',
      activityKind: 'call',
      activityNote: '[Dữ liệu mẫu] Đã gọi tư vấn chi tiết lịch học và học phí.',
    },
    {
      code: 'BAY-2612-M4C5',
      type: 'waitlist',
      status: 'WAITING',
      fullName: '[Mẫu] Lê Quốc Bảo',
      phone: '0901000003',
      email: 'mau.bao@bayacademy.test',
      zalo: '0901000003',
      course: flycamCineId,
      preferredLocation: hcmId,
      preferredMonth: '2027-01',
      preferredSlot: 'weekend',
      source: 'zalo',
      consentAt: addVnDaysUtcIso(now, -3),
      note: '[Dữ liệu mẫu] Mong muốn mở lớp Flycam Cinematic cuối tuần tại TP.HCM.',
      internalNote: '[Dữ liệu mẫu] Đã đưa vào danh sách chờ gom lớp tháng 01/2027.',
      activityKind: 'status_change',
      activityNote: '[Dữ liệu mẫu] Chuyển sang trạng thái Chờ lớp theo yêu cầu khách.',
    },
    {
      code: 'BAY-2612-M5D6',
      type: 'class',
      status: 'HELD',
      fullName: '[Mẫu] Phạm Gia Huy',
      phone: '0901000004',
      email: 'mau.huy@bayacademy.test',
      zalo: '0901000004',
      course: uavAId,
      classId: openUavAClassId,
      preferredLocation: hnId,
      preferredSlot: 'weekend',
      source: 'web',
      consentAt: addVnDaysUtcIso(now, -4),
      heldAt: addVnDaysUtcIso(now, -2),
      amountDueVnd: 6_500_000,
      note: '[Dữ liệu mẫu] Khách chọn lớp UAV Hạng A Hà Nội, hẹn chuyển khoản trong tuần.',
      internalNote: '[Dữ liệu mẫu] Đã giữ chỗ và gửi mã QR chuyển khoản qua Zalo.',
      activityKind: 'status_change',
      activityNote: '[Dữ liệu mẫu] Đã giữ chỗ lớp UAV Hạng A Hà Nội.',
    },
    {
      code: 'BAY-2612-M6E7',
      type: 'early_bird',
      status: 'PAID',
      fullName: '[Mẫu] Đỗ Thanh Mai',
      phone: '0901000005',
      email: 'mau.mai@bayacademy.test',
      zalo: '0901000005',
      course: uavAId,
      classId: openUavAClassId,
      preferredLocation: hnId,
      preferredSlot: 'flexible',
      source: 'manual',
      consentAt: addVnDaysUtcIso(now, -5),
      heldAt: addVnDaysUtcIso(now, -4),
      paidAt: addVnDaysUtcIso(now, -3),
      amountDueVnd: 6_500_000,
      note: '[Dữ liệu mẫu] Khách đăng ký sớm và đã hoàn tất chuyển khoản học phí.',
      internalNote: '[Dữ liệu mẫu] Đã đối soát đủ 6.500.000 ₫ qua chuyển khoản.',
      activityKind: 'payment',
      activityNote: '[Dữ liệu mẫu] Đã xác nhận thanh toán đủ học phí.',
      paymentAmountVnd: 6_500_000,
      paymentRef: 'MAU-BAY-2612-M6E7',
    },
  ]

  for (const spec of registrationSpecs) {
    const existing = await payload.find({
      collection: 'registrations',
      where: { code: { equals: spec.code } },
      limit: 1,
      depth: 0,
      overrideAccess: true,
      ...opOpts(),
    })
    const existingDoc = existing.docs[0]
    if (existingDoc) {
      registrationStats.reused += 1
      registrationStats.ids.push(existingDoc.id)

      const existingActivities = await payload.find({
        collection: 'registration-activities',
        where: { registration: { equals: existingDoc.id } },
        limit: 10,
        depth: 0,
        overrideAccess: true,
        ...opOpts(),
      })
      activityStats.reused += existingActivities.docs.length
      for (const act of existingActivities.docs) {
        activityStats.ids.push(act.id)
      }

      if (spec.paymentAmountVnd) {
        const existingPayments = await payload.find({
          collection: 'payments',
          where: { registration: { equals: existingDoc.id } },
          limit: 10,
          depth: 0,
          overrideAccess: true,
          ...opOpts(),
        })
        paymentStats.reused += existingPayments.docs.length
        for (const pay of existingPayments.docs) {
          paymentStats.ids.push(pay.id)
        }
      }
      continue
    }

    const createdReg = await payload.create({
      collection: 'registrations',
      data: {
        code: spec.code,
        type: spec.type,
        status: spec.status,
        fullName: spec.fullName,
        phone: spec.phone,
        email: spec.email,
        zalo: spec.zalo,
        course: spec.course,
        class: spec.classId,
        preferredLocation: spec.preferredLocation,
        preferredMonth: spec.preferredMonth,
        preferredSlot: spec.preferredSlot,
        source: spec.source,
        consentConfirmed: true,
        consentAt: spec.consentAt,
        lastActivityAt: spec.paidAt ?? spec.heldAt ?? spec.consentAt,
        heldAt: spec.heldAt,
        paidAt: spec.paidAt,
        amountDueVnd: spec.amountDueVnd,
        note: spec.note,
        internalNote: spec.internalNote,
      },
      overrideAccess: true,
      ...opOpts({ allowInitialStatus: true, allowCustomCode: true }),
    })
    registrationStats.created += 1
    registrationStats.ids.push(createdReg.id)

    const createdAct = await payload.create({
      collection: 'registration-activities',
      data: {
        registration: createdReg.id,
        kind: spec.activityKind,
        toStatus: spec.status,
        note: spec.activityNote,
        at: spec.consentAt,
      },
      overrideAccess: true,
      ...opOpts({ systemActivity: true }),
    })
    activityStats.created += 1
    activityStats.ids.push(createdAct.id)

    if (spec.paymentAmountVnd) {
      const createdPayment = await payload.create({
        collection: 'payments',
        data: {
          registration: createdReg.id,
          amountVnd: spec.paymentAmountVnd,
          method: 'bank_transfer',
          paidAt: spec.paidAt ?? spec.consentAt,
          bankRef: spec.paymentRef,
          note: '[Dữ liệu mẫu] Khoản thu mẫu cho phiếu đã thanh toán.',
          status: 'recorded',
        },
        overrideAccess: true,
        ...opOpts(),
      })
      paymentStats.created += 1
      paymentStats.ids.push(createdPayment.id)
    }
  }

  return {
    registrations: registrationStats,
    registrationActivities: activityStats,
    payments: paymentStats,
  }
}

export async function seedSampleData(
  payload: Payload,
  options: SeedSampleOptions = {},
): Promise<SeedResult> {
  const now = options.now ?? new Date()
  const { result: starter, refs } = await seedStarterContentInternal(
    payload,
    { now },
    { includeUatExploreItems: true },
  )
  const demo = await seedDemoOperations(payload, { now, refs })

  return {
    media: starter.media,
    vocabularies: starter.vocabularies,
    terms: starter.terms,
    slots: starter.slots,
    placementItems: starter.placementItems,
    locations: starter.locations,
    people: starter.people,
    courses: starter.courses,
    classes: starter.classes,
    projects: starter.projects,
    studentStories: starter.studentStories,
    posts: starter.posts,
    pages: starter.pages,
    registrations: demo.registrations,
    registrationActivities: demo.registrationActivities,
    payments: demo.payments,
  }
}
