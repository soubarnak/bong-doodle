import type { Page } from 'puppeteer-core'
import sharp from 'sharp'

/**
 * What a drawn frame can be asked that its HTML cannot answer: is the text readable against what
 * is behind it, does every picture and control have a name, and did its 3D scenes draw. Read by
 * `check_frame`, on the page `inspectFrame` has already loaded.
 */

interface ContrastProblem {
  selector: string
  text: string
  color: string
  background: string
  ratio: number
  /** what WCAG AA asks for: 3 for large text, 4.5 otherwise */
  needs: number
}

interface SceneCheck {
  selector: string
  /** `ok`; `lost`: the graphics context was lost; `blank`: it drew nothing but one flat color;
   *  `off-screen`: it has no size to draw at */
  state: 'ok' | 'lost' | 'blank' | 'off-screen'
  width: number
  height: number
  detail?: string
}

export interface FrameChecks {
  contrast: ContrastProblem[]
  contrastCount: number
  /** pictures without alt text and controls without a name */
  unnamed: { selector: string; detail: string }[]
  scenes: SceneCheck[]
}

const MAX_LISTED = 20
/** scenes photographed to see whether they drew; each picture costs about a tenth of a second */
const MAX_SCENES = 4
/** a drawing buffer past this is slow on an ordinary laptop: 4K */
const HEAVY_PIXELS = 3840 * 2160
/** a picture whose channels vary less than this is one flat color */
const FLAT_DEVIATION = 1.2

export async function checksOn(page: Page): Promise<FrameChecks> {
  const read = await page.evaluate(readChecks, MAX_LISTED)
  const scenes: SceneCheck[] = []
  const canvases = await page.$$('canvas')
  for (const [i, scene] of read.scenes.entries()) {
    const { index, webgl, lost, width, height, bufferPixels, selector } = scene
    const base = { selector, width, height }
    const heavy =
      bufferPixels > HEAVY_PIXELS
        ? `draws ${Math.round(bufferPixels / 1_000_000)} million pixels a frame: cap the pixel ratio at 2`
        : undefined
    if (lost) scenes.push({ ...base, state: 'lost', detail: 'the graphics context was lost while it loaded' })
    else if (width < 2 || height < 2) scenes.push({ ...base, state: 'off-screen', detail: 'the canvas has no size' })
    else if (webgl && i < MAX_SCENES && (await isFlat(canvases[index]))) {
      scenes.push({
        ...base,
        state: 'blank',
        detail: 'the scene drew one flat color: check the camera, the lights and that its files loaded',
      })
    } else scenes.push({ ...base, state: 'ok', ...(heavy ? { detail: heavy } : {}) })
  }
  return { contrast: read.contrast, contrastCount: read.contrastCount, unnamed: read.unnamed, scenes }
}

async function isFlat(canvas: Awaited<ReturnType<Page['$$']>>[number] | undefined): Promise<boolean> {
  if (!canvas) return false
  try {
    const picture = await canvas.screenshot({ type: 'png' })
    const { channels } = await sharp(picture).stats()
    return channels.slice(0, 3).every((channel) => channel.stdev < FLAT_DEVIATION)
  } catch {
    /* scrolled out of reach or gone: nothing to say about it */
    return false
  }
}

/** Runs in the page. */
function readChecks(maxListed: number) {
  type Rgba = [number, number, number, number]
  /* the browser reads any CSS color (oklch(), color-mix()) down to the pixel it paints */
  const pixel = document.createElement('canvas')
  pixel.width = pixel.height = 1
  const paint = pixel.getContext('2d', { willReadFrequently: true })!
  const seen = new Map<string, Rgba>()
  const rgba = (color: string): Rgba => {
    const known = seen.get(color)
    if (known) return known
    paint.clearRect(0, 0, 1, 1)
    paint.fillStyle = color
    paint.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data
    const value: Rgba = [r!, g!, b!, a! / 255]
    seen.set(color, value)
    return value
  }
  const over = (top: Rgba, under: Rgba): Rgba => {
    const mix = (i: 0 | 1 | 2) => top[i] * top[3] + under[i] * (1 - top[3])
    return [mix(0), mix(1), mix(2), 1]
  }
  const luminance = ([r, g, b]: Rgba) => {
    const linear = (value: number) => {
      const c = value / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  }
  const hex = ([r, g, b]: Rgba) =>
    `#${[r, g, b].map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`

  const selectorFor = (el: Element): string => {
    const id = el.getAttribute('data-doodle-id')
    if (id) return `[data-doodle-id="${id}"]`
    if (el.id && el.id.length < 80) return `#${CSS.escape(el.id)}`
    const parts: string[] = []
    let node: Element | null = el
    while (node && node !== document.body && parts.length < 7) {
      const { parentElement, tagName }: Element = node
      const same: Element[] = parentElement ? [...parentElement.children].filter((c) => c.tagName === tagName) : []
      parts.unshift(tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(node) + 1})` : ''))
      node = parentElement
    }
    return ['body', ...parts].join(' > ')
  }
  const shown = (el: Element) => {
    const style = getComputedStyle(el)
    const rect = el.getBoundingClientRect()
    return style.visibility !== 'hidden' && style.display !== 'none' && rect.width > 1 && rect.height > 1
  }

  /* The color behind an element, or nothing when a picture, a gradient or a filter is behind it:
     there the answer is in the pixels, and a guess would be a false alarm. */
  const behind = (el: Element): Rgba | undefined => {
    const layers: Rgba[] = []
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (style.backgroundImage !== 'none' || style.mixBlendMode !== 'normal' || Number(style.opacity) < 1) return
      const color = rgba(style.backgroundColor)
      if (color[3] > 0) layers.push(color)
      if (color[3] === 1) break
      /* out of the flow with nothing of its own behind it: it may sit on anything */
      if (style.position === 'absolute' || style.position === 'fixed') return
    }
    return layers.reduceRight<Rgba>((under, top) => over(top, under), [255, 255, 255, 1])
  }

  const contrast: ContrastProblem[] = []
  let contrastCount = 0
  const texts = [...document.body.querySelectorAll('*')].filter(
    (el) =>
      el instanceof HTMLElement &&
      [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim()) &&
      shown(el),
  )
  for (const el of texts.slice(0, 1500)) {
    if (el.closest('[disabled],[aria-disabled="true"],[aria-hidden="true"]')) continue
    const style = getComputedStyle(el)
    const background = behind(el)
    if (!background || style.webkitTextFillColor === 'rgba(0, 0, 0, 0)') continue
    const color = over(rgba(style.color), background)
    const [light, dark] = [luminance(color), luminance(background)].sort((a, b) => b - a)
    const ratio = (light! + 0.05) / (dark! + 0.05)
    const size = parseFloat(style.fontSize)
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700)
    const needs = large ? 3 : 4.5
    if (ratio >= needs - 0.005) continue
    contrastCount++
    if (contrast.length < maxListed)
      contrast.push({
        selector: selectorFor(el),
        text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80),
        color: hex(color),
        background: hex(background),
        ratio: Math.round(ratio * 100) / 100,
        needs,
      })
  }

  const unnamed: { selector: string; detail: string }[] = []
  const nameless = (el: Element) =>
    !el.getAttribute('aria-label')?.trim() && !el.getAttribute('aria-labelledby') && !el.getAttribute('title')?.trim()
  for (const el of document.querySelectorAll('img, button, a[href], input, select, textarea')) {
    if (unnamed.length >= maxListed) break
    if (!shown(el) || el.closest('[aria-hidden="true"]') || !nameless(el)) continue
    if (el instanceof HTMLImageElement) {
      if (!el.hasAttribute('alt')) unnamed.push({ selector: selectorFor(el), detail: 'picture without alt text' })
    } else if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      const quiet = ['hidden', 'submit', 'button', 'reset'].includes(el.type)
      if (!quiet && !el.labels?.length) unnamed.push({ selector: selectorFor(el), detail: 'field without a label' })
    } else if (!el.textContent?.trim() && !el.querySelector('img[alt]:not([alt=""]), svg title, [aria-label]'))
      unnamed.push({ selector: selectorFor(el), detail: `${el.tagName.toLowerCase()} without a name` })
  }

  const scenes = [...document.querySelectorAll('canvas')].map((canvas, index) => {
    /* asking for the kind it already has returns that context; asking a canvas that has none
       would make one, so a canvas nothing drew on is told apart by its default size first */
    const untouched = canvas.width === 300 && canvas.height === 150
    const gl = untouched
      ? null
      : (canvas.getContext('webgl2') ?? (canvas.getContext('webgl') as WebGLRenderingContext | null))
    const rect = canvas.getBoundingClientRect()
    return {
      index,
      selector: selectorFor(canvas),
      webgl: gl !== null,
      lost: gl?.isContextLost() ?? false,
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      bufferPixels: canvas.width * canvas.height,
    }
  })
  return { contrast, contrastCount, unnamed, scenes }
}
