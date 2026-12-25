import { heicToWebp, isHeic } from './heic.ts'
import { isLottie, lottieMarkup, riveMarkup } from '../shared/animationFiles.ts'
import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5'
import { nanoid } from 'nanoid'
import { eq, inArray } from 'drizzle-orm'
import { db } from './db/index.ts'
import * as t from './db/schema.ts'
import * as storage from './storage.ts'
import type { FrameImage } from '../shared/imageDescriptions.ts'
import { emitCanvasEvent } from './events.ts'
import { DOODLE_ATTR } from '../shared/doodleAttrs.ts'

/**
 * Uploaded assets (images, and the files of font libraries): bytes in object storage (server/storage.ts), one
 * metadata row per asset in the assets table (including the canvas it was
 * uploaded for). Frame HTML is the ground truth for which assets are still
 * in use, tracked as a projection in asset_refs: every durable frame write
 * re-extracts that frame's /a/<id> references (db/persist.ts), and boot
 * rebuilds the whole table from hydrated frames — so a failed fire-and-
 * forget write self-heals. Nothing is ever deleted; if cleanup is wanted
 * some day, asset_refs is the ledger to build it on.
 */

/** Imports and generated images have a separate cap from user uploads.
 *  @public */
export const MAX_ASSET_BYTES = 5 * 1024 * 1024

const MIME_EXT = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
} as const

type AssetMime = keyof typeof MIME_EXT

export function imageType(buf: Buffer) {
  const mime = sniffMime(buf)
  return mime && { mime, ext: MIME_EXT[mime] }
}

/** Files a design plays or loads as data: video, a Lottie or Rive animation, and what a 3D scene is made of. */
const MEDIA_EXT = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'model/gltf-binary': 'glb',
  'model/gltf+json': 'gltf',
  'image/vnd.radiance': 'hdr',
  'image/x-exr': 'exr',
  'image/ktx2': 'ktx2',
  'application/json': 'json',
  'application/vnd.rive': 'riv',
} as const
type MediaMime = keyof typeof MEDIA_EXT

/** What an upload may be, as people and agents read it. */
export const UPLOAD_TYPES =
  'png, jpg, webp, avif, gif, svg, heic (kept as webp), mp4, webm, Lottie json, riv, glb, gltf, hdr, exr, ktx2'

const starts = (buf: Buffer, bytes: readonly number[]) => bytes.every((byte, i) => buf[i] === byte)
const MP4_BRANDS = /^(?:iso[2-9m]|mp4[12]|avc1|hvc1|av01|dash|M4V |MSNV|cmfc)$/

function sniffMedia(buf: Buffer): MediaMime | undefined {
  const text = (from: number, to: number) => buf.toString('latin1', from, to)
  if (text(0, 4) === 'glTF') return 'model/gltf-binary'
  if (text(0, 4) === 'RIVE') return 'application/vnd.rive'
  if (/^#\?(?:RADIANCE|RGBE)\s/.test(text(0, 12))) return 'image/vnd.radiance'
  if (starts(buf, [0x76, 0x2f, 0x31, 0x01])) return 'image/x-exr'
  if (starts(buf, [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/ktx2'
  /* an EBML file that names its kind in the header: .mkv is EBML too, and no browser plays it */
  if (starts(buf, [0x1a, 0x45, 0xdf, 0xa3]) && text(0, 64).includes('webm')) return 'video/webm'
  if (text(4, 8) === 'ftyp') {
    const end = Math.min(buf.readUInt32BE(0), buf.length, 256)
    for (let i = 8; i + 4 <= end; i += i === 8 ? 8 : 4) if (MP4_BRANDS.test(text(i, i + 4))) return 'video/mp4'
  }
  return jsonMedia(buf)
}

/** What a JSON upload is, if it is one of the two kinds a design loads. */
function jsonMedia(buf: Buffer): MediaMime | undefined {
  if (!/^(?:\u{feff})?\s*\{/u.test(buf.toString('utf8', 0, 64))) return undefined
  try {
    const file: unknown = JSON.parse(buf.toString('utf8').replace(/^\u{feff}/u, ''))
    if (typeof (file as { asset?: { version?: unknown } }).asset?.version === 'string') return 'model/gltf+json'
    return isLottie(file) ? 'application/json' : undefined
  } catch {
    return undefined
  }
}

/** The description worker sends a JPEG preview of these raster formats to the model. */
export const DESCRIBABLE_IMAGE_MIMES: readonly string[] = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
]
const DESCRIBABLE_MIMES: ReadonlySet<string> = new Set(DESCRIBABLE_IMAGE_MIMES)

export function isDescribableImage(mime: string): boolean {
  return DESCRIBABLE_MIMES.has(mime)
}

/* trust the bytes, not the sender: content sniffing decides the type */
export function sniffMime(buf: Buffer): AssetMime | undefined {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 6 && buf.toString('latin1', 0, 4) === 'GIF8') return 'image/gif'
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP')
    return 'image/webp'
  if (buf.length >= 16 && buf.toString('latin1', 4, 8) === 'ftyp') {
    // The file type box holds a major brand, a four-byte version, then compatible brands.
    const end = buf.readUInt32BE(0)
    if (end < 16 || end > buf.length || end % 4 !== 0) return undefined
    const avif = 0x61766966 // 'avif' as a four-byte code
    if (buf.readUInt32BE(8) === avif) return 'image/avif'
    for (let i = 16; i < end; i += 4) {
      if (buf.readUInt32BE(i) === avif) return 'image/avif'
    }
  }
  const head = buf.toString('utf8', 0, Math.min(buf.length, 1500)).trimStart()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'image/svg+xml'
  return undefined
}

/* One-time upload tickets: a local file can't ride an MCP tool call (every
   byte of a tool argument streams through the model — slow, and corruptible
   past a few KB), so upload_asset hands out a capability URL instead and the
   agent curls the bytes to PUT /u/<token>. In-memory on purpose: single
   process, short TTL, single use. */
const TICKET_TTL_MS = 15 * 60 * 1000

interface UploadTicket {
  canvasId: string
  ownerId?: string
  uploadedBy: string
  /** what the curl brings: an image for upload_asset (the default), a font file for upload_font */
  kind?: 'asset' | 'font'
  expiresAt: number
  inFlight: boolean
}
const tickets = new Map<string, UploadTicket>()

export function createUploadTicket(meta: {
  canvasId: string
  ownerId?: string
  uploadedBy: string
  kind?: 'asset' | 'font'
}): {
  token: string
  expiresAt: number
} {
  for (const [k, v] of tickets) if (v.expiresAt < Date.now()) tickets.delete(k)
  const token = nanoid(24)
  const expiresAt = Date.now() + TICKET_TTL_MS
  tickets.set(token, { ...meta, expiresAt, inFlight: false })
  return { token, expiresAt }
}

/** Claim a ticket for an upload attempt. Returns null when the token is
 *  unknown, expired, already consumed, or mid-upload elsewhere. */
export function beginTicketUpload(token: string): Omit<UploadTicket, 'inFlight'> | null {
  const t = tickets.get(token)
  if (!t || t.expiresAt < Date.now() || t.inFlight) return null
  t.inFlight = true
  return t
}

/** Success consumes the ticket; failure releases it for a retry until TTL. */
export function endTicketUpload(token: string, success: boolean): void {
  if (success) tickets.delete(token)
  else {
    const t = tickets.get(token)
    if (t) t.inFlight = false
  }
}

/** Asset ids referenced by a piece of frame HTML (/a/<id>.<ext> URLs). */
export function extractAssetIds(html: string): Set<string> {
  const ids = new Set<string>()
  for (const [, id] of html.matchAll(/\/a\/([A-Za-z0-9_-]+)\.[a-z0-9]+/g)) if (id) ids.add(id)
  return ids
}

export interface AssetMeta {
  id: string
  mime: string
  ext: string
  size: number
}

/** `limit` is the uploader's cap where a person uploads (entitlements.ts
 *  uploadLimit); imports and generated images keep the default. */
export async function createAsset(
  buf: Buffer,
  meta: { canvasId?: string; ownerId?: string; uploadedBy: string },
  limit: { bytes: number; message: (bytes: number) => string } = {
    bytes: MAX_ASSET_BYTES,
    message: (bytes) =>
      `file is ${(bytes / 1024 / 1024).toFixed(1)} MB — the limit is ${MAX_ASSET_BYTES / 1024 / 1024} MB`,
  },
): Promise<AssetMeta> {
  if (buf.length === 0) throw new Error('empty file')
  if (buf.length > limit.bytes) throw new Error(limit.message(buf.length))
  const type = imageType(buf)
  if (!type) throw new Error('unsupported file type — png, jpg, webp, avif, gif and svg are accepted')
  return storeAsset(buf, type, meta)
}

/** Store what a person or an agent uploads to a canvas: a picture, or a file its designs play or load. */
export async function createUpload(
  buf: Buffer,
  meta: Upload,
  limit: { bytes: number; message: (bytes: number) => string },
): Promise<AssetMeta> {
  if (buf.length <= limit.bytes && isHeic(buf)) return createAsset(await heicToWebp(buf), meta, limit)
  const media = buf.length <= limit.bytes && !imageType(buf) ? sniffMedia(buf) : undefined
  if (media) return storeAsset(buf, { mime: media, ext: MEDIA_EXT[media] }, meta)
  if (buf.length && buf.length <= limit.bytes && !imageType(buf))
    throw new Error(`unsupported file type — accepted: ${UPLOAD_TYPES}`)
  return createAsset(buf, meta, limit)
}

/** How a design uses the file it just got the address of. */
export function uploadUsage(mime: string, url: string): string {
  if (mime.startsWith('video/')) return `<video src="${url}" autoplay muted loop playsinline></video>`
  if (mime === 'application/json') return lottieMarkup(url)
  if (mime === 'application/vnd.rive') return riveMarkup(url)
  if (mime.startsWith('model/')) return `new GLTFLoader().loadAsync('${url}')`
  if (mime === 'image/vnd.radiance') return `new HDRLoader().loadAsync('${url}')`
  if (mime === 'image/x-exr') return `new EXRLoader().loadAsync('${url}')`
  if (mime === 'image/ktx2') return `new KTX2Loader().loadAsync('${url}')`
  return `<img src="${url}" alt="">`
}

type Upload = { canvasId?: string; ownerId?: string; uploadedBy: string }

/** Store bytes whose type the caller has already established (images via
 *  createAsset, fonts via server/fonts.ts) under a fresh /a/ id. */
export async function storeAsset(buf: Buffer, type: { mime: string; ext: string }, meta: Upload): Promise<AssetMeta> {
  const asset = { id: nanoid(10), mime: type.mime, ext: type.ext, size: buf.length }
  await writeAsset(buf, asset, meta)
  return asset
}

/** Imported files have stable, canvas-scoped IDs. Replays, pages sharing
 * a font and concurrent captures can reuse the same immutable object. */
export async function storeInlineAssets(files: Map<string, { asset: AssetMeta; buf: Buffer }>, meta: Upload) {
  const existing = await db
    .select({ id: t.assets.id })
    .from(t.assets)
    .where(inArray(t.assets.id, [...files.keys()]))
  const known = new Set(existing.map((row) => row.id))
  const pending = [...files.values()].filter(({ asset }) => !known.has(asset.id))
  for (let i = 0; i < pending.length; i += 4) {
    await Promise.all(pending.slice(i, i + 4).map(({ buf, asset }) => writeAsset(buf, asset, meta, true)))
  }
}

async function writeAsset(buf: Buffer, asset: AssetMeta, meta: Upload, inline = false) {
  const { id, mime, ext } = asset
  /* object first, row second: an orphaned object is swept later, but a row
     without bytes would serve 404s forever */
  await storage.putObject(`${id}.${ext}`, buf, mime)
  const insert = db.insert(t.assets).values({
    id,
    canvasId: meta.canvasId ?? null,
    /* Stable authenticated uploader ID; uploadedBy is only a display name. */
    ownerId: meta.ownerId ?? null,
    mime,
    ext,
    size: buf.length,
    uploadedBy: meta.uploadedBy,
    createdAt: Date.now(),
    // Moving files out of captured markup must not trigger model calls or billing.
    describeSkipped: inline && isDescribableImage(mime) ? 'inline' : null,
  })
  if (inline) {
    await insert.onConflictDoNothing()
    return
  }
  await insert
  if (meta.canvasId && isDescribableImage(mime))
    emitCanvasEvent(meta.canvasId, { type: 'asset.stored', asset: { ...asset, canvasId: meta.canvasId } })
}

/** Only a standalone image layer is reference material; detached designs also
 * carry data-doodle-canvas-element, so the marker alone is not enough. */
export function isStandaloneImage(html: string): boolean {
  const isElement = (node: Tree.ChildNode): node is Tree.Element => 'tagName' in node
  const doc = parse(html)
  const root = doc.childNodes.filter(isElement).find((node) => node.tagName === 'html')
  const body = root?.childNodes.filter(isElement).find((node) => node.tagName === 'body')
  if (!body?.attrs.some((attr) => attr.name === DOODLE_ATTR.canvasElement)) return false
  const content = body.childNodes.filter(
    (node) => node.nodeName !== '#comment' && !(node.nodeName === '#text' && 'value' in node && !node.value.trim()),
  )
  const image = content[0]
  return (
    content.length === 1 &&
    !!image &&
    isElement(image) &&
    image.tagName === 'img' &&
    image.attrs.some((attr) => attr.name === DOODLE_ATTR.drawing && attr.value === 'image')
  )
}

/** The images each frame references, with their descriptions, for agents
 *  reading the canvas: one query over asset_refs, grouped by frame. A frame
 *  with no raster image is absent from the map. */
export async function imagesForFrames(frameIds: string[]): Promise<Map<string, FrameImage[]>> {
  const images = new Map<string, FrameImage[]>()
  if (frameIds.length === 0) return images
  let rows: { frameId: string; id: string; ext: string; mime: string; description: string | null }[]
  try {
    rows = await db
      .select({
        frameId: t.assetRefs.frameId,
        id: t.assets.id,
        ext: t.assets.ext,
        mime: t.assets.mime,
        description: t.assets.description,
      })
      .from(t.assetRefs)
      .innerJoin(t.assets, eq(t.assetRefs.assetId, t.assets.id))
      .where(inArray(t.assetRefs.frameId, frameIds))
  } catch (err) {
    /* an enrichment: a canvas read must never fail because of it */
    console.error('[assets] could not read frame images', err)
    return images
  }
  for (const row of rows) {
    if (!isDescribableImage(row.mime)) continue
    const list = images.get(row.frameId) ?? []
    list.push({ src: `/a/${row.id}.${row.ext}`, description: row.description })
    images.set(row.frameId, list)
  }
  return images
}

export async function getAsset(id: string, signal?: AbortSignal): Promise<{ meta: AssetMeta; buf: Buffer } | null> {
  const [row] = await db.select().from(t.assets).where(eq(t.assets.id, id))
  if (!row) return null
  const buf = await storage.getObject(`${row.id}.${row.ext}`, signal)
  if (!buf) return null
  return { meta: { id: row.id, mime: row.mime, ext: row.ext, size: row.size }, buf }
}

/** An asset's row, without its bytes. */
export async function getAssetMeta(id: string): Promise<AssetMeta | null> {
  const [row] = await db.select().from(t.assets).where(eq(t.assets.id, id))
  return row ? { id: row.id, mime: row.mime, ext: row.ext, size: row.size } : null
}

/** Fetch a remote image through the SSRF guard, validating every redirect
 *  hop, with a hard size cap enforced while streaming. */
export async function fetchRemote(rawUrl: string, maxBytes: number = MAX_ASSET_BYTES): Promise<Buffer> {
  const { fetchPinnedPublicUrl, parsePublicHttpUrl } = await import('./publicUrl.ts')
  const tooBig = new Error(`file exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit`)
  let url = parsePublicHttpUrl(rawUrl)
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetchPinnedPublicUrl(url, {
      redirect: 'manual',
      headers: { accept: 'image/*,*/*;q=0.8', 'user-agent': 'DoodleAssets/1.0' },
      signal: AbortSignal.timeout(20_000),
    })
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location')
      if (!loc) throw new Error('redirect without a location')
      url = parsePublicHttpUrl(new URL(loc, url).href)
      continue
    }
    if (!res.ok) throw new Error(`fetch failed: HTTP ${res.status}`)
    if (Number(res.headers.get('content-length') || 0) > maxBytes) throw tooBig
    if (!res.body) throw new Error('empty response')
    const chunks: Uint8Array[] = []
    let total = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw tooBig
      }
      chunks.push(value)
    }
    return Buffer.concat(chunks)
  }
  throw new Error('too many redirects')
}
