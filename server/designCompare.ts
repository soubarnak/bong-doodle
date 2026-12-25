import type { Page } from 'puppeteer-core'
import sharp from 'sharp'
import type { Frame } from '../shared/types.ts'
import { fetchRemote, getAsset } from './assets.ts'
import { env } from './env.ts'
import { wholeDocument } from './frameCompose.ts'
import { importPage } from './importer.ts'
import { onDrawnFrame } from './screenshot.ts'

/**
 * A frame beside the page built from it (`compare_with_code`): what each piece of text looks like
 * on both, and where the pictures differ. The page is read the way import_webpage reads one, and
 * drawn at the frame's width in the same browser, so a difference is one in the work.
 */

export interface TextFact {
  text: string
  x: number
  y: number
  width: number
  height: number
  color: string
  fontSize: string
  fontWeight: string
  font: string
}

export interface TextDifference {
  text: string
  /** `missing`: only in the design; `extra`: only in the page */
  kind: 'missing' | 'extra' | 'changed'
  /** for `changed`: each property as `design → page` */
  changes?: Record<string, string>
}

interface Region {
  x: number
  y: number
  width: number
  height: number
}

export interface Comparison {
  /** how much of the picture differs, 0 to 100 */
  differentPercent: number
  regions: Region[]
  text: TextDifference[]
  size: { design: string; page: string }
  /** the design, the page and the difference side by side */
  picture: Buffer
}

const MAX_TEXTS = 400
const MAX_DIFFERENCES = 60
/** px a text may sit off before it counts: rounding and font hinting move it by one or two */
const MOVED = 4
const CELL = 24
const MAX_REGIONS = 15
/** the tallest picture compared: a very long page costs memory for little more to learn */
const MAX_HEIGHT = 4000

/** Runs in the page. */
function readTexts(max: number): TextFact[] {
  const facts: TextFact[] = []
  for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
    if (facts.length >= max) break
    if (!(el instanceof HTMLElement)) continue
    const own = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim())
    if (!own) continue
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    if (style.visibility === 'hidden' || Number(style.opacity) === 0 || rect.width < 1 || rect.height < 1) continue
    facts.push({
      text: (el.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
      x: Math.round(rect.left + scrollX),
      y: Math.round(rect.top + scrollY),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      color: style.color,
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      font: (style.fontFamily.split(',')[0] ?? '').replace(/["']/g, '').trim(),
    })
  }
  return facts.filter((fact) => fact.text)
}

/** Each text of the design beside the same text of the page, in reading order. */
export function compareTexts(design: readonly TextFact[], page: readonly TextFact[]): TextDifference[] {
  const key = (fact: TextFact) => fact.text.toLowerCase()
  const waiting = new Map<string, TextFact[]>()
  for (const fact of page) waiting.set(key(fact), [...(waiting.get(key(fact)) ?? []), fact])
  const differences: TextDifference[] = []
  for (const fact of design) {
    const match = waiting.get(key(fact))?.shift()
    if (!match) {
      differences.push({ text: fact.text, kind: 'missing' })
      continue
    }
    const changes: Record<string, string> = {}
    for (const name of ['fontSize', 'fontWeight', 'font', 'color'] as const)
      if (fact[name] !== match[name]) changes[name] = `${fact[name]} → ${match[name]}`
    if (Math.abs(fact.x - match.x) > MOVED || Math.abs(fact.y - match.y) > MOVED)
      changes.position = `${fact.x},${fact.y} → ${match.x},${match.y}`
    if (Object.keys(changes).length) differences.push({ text: fact.text, kind: 'changed', changes })
  }
  for (const left of waiting.values()) for (const fact of left) differences.push({ text: fact.text, kind: 'extra' })
  return differences
}

/** Two pictures of one width: how much differs, where, and all three side by side. */
export async function comparePictures(design: Buffer, page: Buffer, width: number) {
  const height = Math.min(
    MAX_HEIGHT,
    Math.max(...(await Promise.all([design, page].map(async (buf) => (await sharp(buf).metadata()).height)))),
  )
  const raw = async (buf: Buffer) => {
    const meta = await sharp(buf).metadata()
    const cut = Math.min(height, meta.height)
    return sharp(buf)
      .flatten({ background: '#ffffff' })
      .extract({ left: 0, top: 0, width, height: cut })
      .extend({ bottom: height - cut, background: '#ffffff' })
      .removeAlpha()
      .raw()
      .toBuffer()
  }
  const [a, b] = await Promise.all([raw(design), raw(page)])
  const shown = Buffer.alloc(width * height * 3)
  const columns = Math.ceil(width / CELL)
  const rows = Math.ceil(height / CELL)
  const cells = new Uint16Array(columns * rows)
  let different = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 3
      const apart = Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!)
      if (apart > 60) {
        different++
        cells[Math.floor(y / CELL) * columns + Math.floor(x / CELL)]!++
        shown[i] = 220
        shown[i + 1] = 38
        shown[i + 2] = 38
      } else {
        /* what matches stays faintly visible, to show where the marks are */
        const grey = 255 - Math.round((255 - (a[i]! + a[i + 1]! + a[i + 2]!) / 3) * 0.2)
        shown.fill(grey, i, i + 3)
      }
    }
  const raws = { raw: { width, height, channels: 3 as const } }
  const gap = 16
  const strip = await sharp({
    create: { width: width * 3 + gap * 2, height, channels: 3, background: '#e5e7eb' },
  })
    .composite(
      await Promise.all(
        [a, b, shown].map(async (data, i) => ({
          input: await sharp(data, raws).png({ compressionLevel: 1 }).toBuffer(),
          left: i * (width + gap),
          top: 0,
        })),
      ),
    )
    .png({ compressionLevel: 1 })
    .toBuffer()
  const picture = await sharp(strip)
    .resize({ width: 2000, height: 3000, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer()
  return {
    differentPercent: Math.round((different / (width * height)) * 1000) / 10,
    regions: regionsOf(cells, columns, rows, { width, height }),
    picture,
  }
}

/** The changed cells grouped into boxes, the largest first. */
function regionsOf(cells: Uint16Array, columns: number, rows: number, max: { width: number; height: number }) {
  /* a cell with a handful of changed pixels is the edge of a letter */
  const changed = (i: number) => cells[i]! > (CELL * CELL) / 50
  const seen = new Uint8Array(cells.length)
  const regions: Region[] = []
  for (let start = 0; start < cells.length; start++) {
    if (seen[start] || !changed(start)) continue
    let [left, top, right, bottom] = [columns, rows, 0, 0]
    const stack = [start]
    seen[start] = 1
    while (stack.length) {
      const at = stack.pop()!
      const x = at % columns
      const y = Math.floor(at / columns)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ] as const) {
        const next = ny * columns + nx
        if (nx < 0 || ny < 0 || nx >= columns || ny >= rows || seen[next] || !changed(next)) continue
        seen[next] = 1
        stack.push(next)
      }
    }
    const x = left * CELL
    const y = top * CELL
    regions.push({
      x,
      y,
      width: Math.min((right + 1) * CELL, max.width) - x,
      height: Math.min((bottom + 1) * CELL, max.height) - y,
    })
  }
  return regions.sort((a, b) => b.width * b.height - a.width * a.height).slice(0, MAX_REGIONS)
}

const drawn = (frame: Frame) =>
  onDrawnFrame(frame, async (page: Page, shoot) => ({
    texts: await page.evaluate(readTexts, MAX_TEXTS),
    picture: await shoot(),
  }))

/** The frame beside a live page. */
export async function compareWithPage(frame: Frame, url: string): Promise<Comparison> {
  const imported = await importPage(url)
  const page = wholeDocument({ ...frame, id: `${frame.id}-page`, html: imported.html, height: imported.height })
  const [design, built] = [await drawn(frame), await drawn(page)]
  return {
    ...(await comparePictures(design.picture, built.picture, Math.round(frame.width))),
    text: compareTexts(design.texts, built.texts).slice(0, MAX_DIFFERENCES),
    size: { design: `${frame.width}×${frame.height}`, page: `${frame.width}×${imported.height}` },
  }
}

/** The frame beside a screenshot of the page, for a page only the agent's machine can open. */
export async function compareWithPicture(frame: Frame, url: string): Promise<Comparison> {
  const given = await pictureAt(url)
  const width = Math.round(frame.width)
  const shot = await sharp(given).metadata()
  const [design, built] = [await drawn(frame), await sharp(given).resize({ width }).png().toBuffer()]
  return {
    ...(await comparePictures(design.picture, built, width)),
    text: [],
    size: { design: `${frame.width}×${frame.height}`, page: `${shot.width}×${shot.height}` },
  }
}

async function pictureAt(url: string): Promise<Buffer> {
  const parsed = new URL(url, env.BETTER_AUTH_URL)
  const ours = parsed.origin === new URL(env.BETTER_AUTH_URL).origin
  const id = /^\/a\/([\w-]+)\.(?:png|jpe?g|webp|avif)$/i.exec(parsed.pathname)?.[1]
  if (ours && id) {
    const asset = await getAsset(id)
    if (!asset) throw new Error('that image is not on this server any more: upload it again with upload_asset')
    return asset.buf
  }
  return fetchRemote(parsed.href)
}
