import { postToEditor } from './channel'
import { cssPath } from './geometry'
import { clearTimeout, setTimeout } from './timers'

/* The pictures and fonts a design asks for that never came: said to the editor, which puts them on the
   frame's badge. A script that failed is scripts.ts's to say. */

export interface MissingPart {
  kind: 'picture' | 'font'
  /** a picture's address, or a font family's name */
  detail: string
  /** a layer that wants it */
  selector: string
}

const MAX_MISSING = 8
/** a document is read once it has rested this long: fonts and pictures are still on their way before */
const REST_MS = 1200
/** layers whose font is read: enough for a page, bounded for one with tens of thousands */
const MAX_LAYERS = 1500

const failed = new WeakSet<HTMLImageElement>()
let timer: number | undefined
let said = ''

/* families a browser answers itself, or that a design names only to reach one system's own font */
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|math|emoji|fangsong)$/i
const SYSTEM = /^(system-ui|ui-[a-z-]+|-apple-system|blinkmacsystemfont)$/i

/** the families of a `font-family` value, without their quotes */
function familiesOf(value: string): string[] {
  return (value.match(/"[^"]*"|'[^']*'|[^,]+/g) ?? [])
    .map((name) =>
      name
        .trim()
        .replace(/^["']|["']$/g, '')
        .trim(),
    )
    .filter(Boolean)
}

/* whether text set in this family is drawn with it: a font that is not here falls to the generic one behind it, and
   draws exactly as wide as that one does */
const PROBE = 'mmmmMMWWlli10&@'
const known = new Map<string, boolean>()
let pen: CanvasRenderingContext2D | null = null

function isHere(family: string): boolean {
  const before = known.get(family)
  if (before !== undefined) return before
  pen ??= document.createElement('canvas').getContext('2d')
  if (!pen) return true
  const width = (font: string) => {
    pen!.font = `72px ${font}`
    return pen!.measureText(PROBE).width
  }
  const quoted = `"${family.replace(/["\\]/g, '\\$&')}"`
  const here = ['monospace', 'serif', 'sans-serif'].some((generic) => width(`${quoted}, ${generic}`) !== width(generic))
  known.set(family, here)
  return here
}

function missingPictures(found: MissingPart[]): void {
  for (const img of document.images) {
    if (found.length >= MAX_MISSING) return
    if (failed.has(img)) found.push({ kind: 'picture', detail: img.currentSrc || img.src, selector: cssPath(img) })
  }
}

function missingFonts(found: MissingPart[]): void {
  const looked = new Set<string>()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let i = 0; i < MAX_LAYERS && walker.nextNode() && found.length < MAX_MISSING; i++) {
    const layer = walker.currentNode.parentElement
    if (!layer || !walker.currentNode.nodeValue?.trim() || /^(STYLE|SCRIPT|NOSCRIPT|TEMPLATE)$/.test(layer.tagName))
      continue
    const value = getComputedStyle(layer).fontFamily
    if (looked.has(value)) continue
    looked.add(value)
    const named = familiesOf(value)
    /* a later name that is here, or the system's own font, is the design's second choice */
    const wanted = named.filter((name) => !GENERIC.test(name))
    if (wanted.length === 0 || wanted.some((name) => SYSTEM.test(name) || isHere(name))) continue
    if (!found.some((part) => part.kind === 'font' && part.detail === wanted[0]))
      found.push({ kind: 'font', detail: wanted[0]!, selector: cssPath(layer) })
  }
}

function look(): void {
  timer = undefined
  /* a face still on its way is not missing */
  if (document.fonts.status === 'loading') return lookSoon()
  known.clear()
  const missing: MissingPart[] = []
  missingPictures(missing)
  missingFonts(missing)
  const now = JSON.stringify(missing)
  if (now === said || (missing.length === 0 && !said)) return
  said = missing.length ? now : ''
  postToEditor({ type: 'doodle:missing', missing })
}

/** The document changed: read it again once it rests. */
export function lookSoon(): void {
  clearTimeout(timer)
  timer = setTimeout(look, REST_MS)
}

export function installMissing(): void {
  const heard = (ev: Event) => {
    if (!(ev.target instanceof HTMLImageElement)) return
    if (ev.type === 'error') failed.add(ev.target)
    else failed.delete(ev.target)
    lookSoon()
  }
  /* neither event bubbles */
  document.addEventListener('error', heard, true)
  document.addEventListener('load', heard, true)
  document.fonts.addEventListener('loadingdone', lookSoon)
  document.fonts.addEventListener('loadingerror', lookSoon)
}
