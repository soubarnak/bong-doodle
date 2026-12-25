/* The design's own drawing: the canvases its scripts paint and the loop they paint them in.

   A 3D canvas gives its picture up only in the task that drew it, so an image of the frame taken any
   other time came out empty: WebGL is asked to keep what it drew (`preserveDrawingBuffer`).

   Off screen a loop keeps a graphics card busy for nobody. The runtime tells the editor that the
   document draws (doodle:draws), and the editor says when it is out of sight (hold.ts): the loop then
   gets a frame a second, so what is still loading arrives and the picture stays recent.

   A browser keeps about sixteen WebGL contexts and drops the oldest for the next, which left scenes
   blank without a word. The editor keeps count of them (liveScenes.ts) and rests the scenes past
   its budget: each canvas shows its last picture and gives its context back. Waking a rested scene
   takes a fresh document (morph.ts, `goStale`), since few designs know how to restore a context. */

import { postToEditor } from './channel'
import { cancelAnimationFrame, clearTimeout, requestAnimationFrame, setTimeout } from './timers'

const SLOW_FRAME_MS = 1000
/* a script that asks for a frame now and then is not a loop */
const LOOP_FRAMES = 30

/* the canvases that hold a WebGL context, and what each last showed once rested */
const scenes = new Set<HTMLCanvasElement>()
const pictures = new Map<HTMLCanvasElement, string>()
let restSheet: CSSStyleSheet | null = null

let slow = false
let slowTimer: number | null = null
let waiting = new Map<number, FrameRequestCallback>()
let nextWaiting = -1
let frames = 0
let told = -1

function tellDraws(): void {
  let count = 0
  for (const scene of scenes) if (!pictures.has(scene)) count++
  if (count === told) return
  told = count
  postToEditor({ type: 'doodle:draws', scenes: count })
}

/** a canvas's picture as the person sees it: a rested one shows its last */
export function pictureOf(canvas: HTMLCanvasElement): string {
  return pictures.get(canvas) ?? canvas.toDataURL()
}

function keepPictures(): void {
  const getContext = HTMLCanvasElement.prototype.getContext as (
    this: HTMLCanvasElement,
    id: string,
    options?: unknown,
  ) => RenderingContext | null
  function patched(this: HTMLCanvasElement, id: string, options?: unknown): RenderingContext | null {
    if (!/^(webgl2?|experimental-webgl)$/.test(id)) return getContext.call(this, id, options)
    const context = getContext.call(this, id, { ...(options as object), preserveDrawingBuffer: true })
    if (context && !scenes.has(this)) {
      scenes.add(this)
      tellDraws()
    }
    return context
  }
  HTMLCanvasElement.prototype.getContext = patched as HTMLCanvasElement['getContext']
}

function runWaiting(): void {
  clearTimeout(slowTimer)
  slowTimer = null
  const due = waiting
  waiting = new Map()
  for (const callback of due.values()) requestAnimationFrame(callback)
}

function paceFrames(): void {
  window.requestAnimationFrame = (callback) => {
    if (++frames === LOOP_FRAMES) tellDraws()
    if (!slow) return requestAnimationFrame(callback)
    const id = nextWaiting--
    waiting.set(id, callback)
    slowTimer ??= setTimeout(runWaiting, SLOW_FRAME_MS)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    if (!waiting.delete(id)) cancelAnimationFrame(id)
  }
}

export function installDrawing(): void {
  keepPictures()
  paceFrames()
  /* it does not bubble */
  document.addEventListener('playing', tellDraws, true)
}

/* the videos that played when the frame went out of sight */
let stopped: HTMLVideoElement[] = []

/** The design's loops at a frame a second and its videos stopped while nobody sees them, or as they were again. */
export function setSlow(on: boolean): void {
  if (on === slow) return
  slow = on
  if (on) {
    stopped = [...document.querySelectorAll('video')].filter((video) => !video.paused)
    for (const video of stopped) video.pause()
    return
  }
  runWaiting()
  /* one the browser will not play now stays as it is */
  for (const video of stopped) video.play().catch(() => {})
  stopped = []
}

/** Show every scene's last picture and give its context back. */
export function restScenes(): void {
  let rules = ''
  for (const scene of scenes) {
    if (pictures.has(scene)) continue
    const context = (scene.getContext('webgl2') ?? scene.getContext('webgl')) as WebGLRenderingContext | null
    if (!context || context.isContextLost()) continue
    let picture
    try {
      picture = scene.toDataURL()
    } catch {
      continue // a picture that cannot be read stays live
    }
    pictures.set(scene, picture)
    context.getExtension('WEBGL_lose_context')?.loseContext()
  }
  let at = 0
  for (const [scene, picture] of pictures) {
    const id = String(at++)
    scene.setAttribute('data-v-rested', id)
    rules += `canvas[data-v-rested="${id}"]{background:url("${picture}") 0 0/100% 100% no-repeat!important}`
  }
  if (!restSheet) {
    restSheet = new CSSStyleSheet()
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat(restSheet)
  }
  restSheet.replaceSync(rules)
  tellDraws()
}

export function isRestSheet(sheet: CSSStyleSheet): boolean {
  return sheet === restSheet
}
