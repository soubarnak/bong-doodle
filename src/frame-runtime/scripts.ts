import { postToEditor } from './channel'
import { replayScript } from './replay'
import { vSheet } from './sheets'
import { clearTimeout, requestAnimationFrame, setTimeout } from './timers'

/* The order a browser runs a page's scripts in, kept for a document that is
   morphed in rather than parsed. A script node that arrives by import never
   runs, so each one is swapped for a fresh element; swapped in all at once,
   an inline script ran before the library above it had loaded (`THREE is not
   defined`) and a 3D design stayed blank. */

/** set on every script the runtime has swapped in, so an edit does not run it again */
export const RAN = 'data-v-ran'

/** the types a browser runs as a classic script; anything else unknown is data to it */
const CLASSIC = /^((text|application)\/(x-)?(java|ecma)script|text\/(javascript1\.[0-5]|jscript|livescript))$/

/**
 * - `inline`: runs the moment it is reached, after every external script before it
 * - `external`: fetched, and what follows waits for it
 * - `deferred`: runs in order once the rest of the document has been read (`defer`, modules)
 * - `async`: runs whenever it has loaded
 * - `inert`: never runs, and fires no event that could be waited for (JSON, shaders, `nomodule`)
 */
type Timing = 'inline' | 'external' | 'deferred' | 'async' | 'inert'

function timing(script: HTMLScriptElement): Timing {
  const type = script.hasAttribute('type')
    ? script.type.trim().toLowerCase() || 'text/javascript'
    : script.hasAttribute('language') && script.getAttribute('language')
      ? 'text/' + script.getAttribute('language')!.toLowerCase()
      : 'text/javascript'
  if (type === 'module') return script.hasAttribute('async') ? 'async' : 'deferred'
  if (type === 'importmap') return 'inline'
  if (!CLASSIC.test(type) || script.hasAttribute('nomodule')) return 'inert'
  if (!script.hasAttribute('src')) return 'inline'
  if (script.hasAttribute('async')) return 'async'
  return script.hasAttribute('defer') ? 'deferred' : 'external'
}

/* The design's scripts that have not run yet, in document order. Taken after
   each render, when every script in the document is the design's: one a design
   script adds later runs by itself and is not ours to run again. */
let queue: HTMLScriptElement[] = []
/** swapped in, and what follows them waits for their load or error */
const running = new Set<HTMLScriptElement>()
/** `async` scripts still loading: only the document's load event waits for them */
const loose = new Set<HTMLScriptElement>()
/** something ran since the document's load event was last sent */
let unannounced = false

function isWaiting(script: HTMLScriptElement): boolean {
  return script.isConnected && !script.hasAttribute(RAN)
}

/** a script's attributes and text: two alike are the same script to an edit */
export function scriptKey(script: HTMLScriptElement): string {
  const attributes = [...script.attributes].filter((a) => a.name !== RAN).map((a) => `${a.name}=${a.value}`)
  return attributes.sort().join('\n') + '\n\n' + script.textContent
}

/** how many of each script (by `scriptKey`) this document has run or read */
const started = new Map<string, number>()
let anyRan = false

/** whether a script of the design has run in this document */
export function scriptsRan(): boolean {
  return anyRan
}

function countKeys(scripts: Iterable<HTMLScriptElement>): Map<string, number> {
  const counts = new Map<string, number>()
  for (const script of scripts) counts.set(scriptKey(script), (counts.get(scriptKey(script)) ?? 0) + 1)
  return counts
}

/** Whether `doc` changes or drops a script that has already run here (or one that such a script may have read). */
export function outlivesScripts(doc: Document): boolean {
  if (!anyRan) return false
  const next = countKeys(doc.scripts)
  for (const [key, count] of started) if ((next.get(key) ?? 0) < count) return true
  return false
}

/* A script that took itself out of the document, or whose element an edit
   replaced, comes back with the design's HTML. It has run already. */
function skipFinished(waiting: HTMLScriptElement[]): HTMLScriptElement[] {
  const present = countKeys(document.querySelectorAll<HTMLScriptElement>(`script[${RAN}]`))
  return waiting.filter((script) => {
    const key = scriptKey(script)
    const seen = present.get(key) ?? 0
    if (seen >= (started.get(key) ?? 0)) return true
    present.set(key, seen + 1)
    script.setAttribute(RAN, '1')
    return false
  })
}

/* A fresh copy in the script's place: a cloned or imported script never runs. */
function start(old: HTMLScriptElement, when: Timing): void {
  const script = document.createElement('script')
  for (const attr of old.attributes) script.setAttribute(attr.name, attr.value)
  script.textContent = old.textContent
  script.setAttribute(RAN, '1')
  started.set(scriptKey(script), (started.get(scriptKey(script)) ?? 0) + 1)
  if (when !== 'inert') anyRan = unannounced = true
  if (when !== 'inert' && when !== 'inline') {
    /* A script a page adds is async unless told otherwise. Several told so
       load side by side and still run in the order they were added. */
    if (when !== 'async') script.async = false
    const waits = when === 'async' ? loose : running
    waits.add(script)
    const settled = (ev: Event): void => {
      if (ev.target !== script || !waits.delete(script)) return
      if (ev.type === 'error') reportProblem(script.src, 'load')
      /* An external script can start observing after the whole design is in
         place. Give document observers a child-list change on first load so
         they can generate styles without waiting for the next edit. */
      else if (script.src && script.isConnected) document.head.appendChild(document.createComment('')).remove()
      run()
    }
    script.addEventListener('load', settled)
    script.addEventListener('error', settled)
  }
  old.parentNode!.replaceChild(script, old)
}

/** Run every script whose turn it is; called again as each one it waits for settles. */
function run(): void {
  if (document.readyState === 'loading') {
    /* the frame's own document is still being read: its events come first */
    document.addEventListener('DOMContentLoaded', run)
    return
  }
  if (!running.size) {
    const deferred: HTMLScriptElement[] = []
    for (const script of queue) {
      if (!isWaiting(script)) continue
      const when = timing(script)
      if (when === 'inline' && running.size) break
      if (when === 'deferred') deferred.push(script)
      else start(script, when)
    }
    if (!running.size) for (const script of deferred) if (isWaiting(script)) start(script, 'deferred')
  }
  if (!running.size) announceLoad()
  firstPaint()
}

/** Run what the last render brought in, without starting again what already ran. */
export function runScripts(): void {
  const waiting = document.querySelectorAll<HTMLScriptElement>(`script:not([${RAN}]):not([data-v-boot])`)
  queue = skipFinished([...waiting].filter((script) => script !== replayScript))
  run()
}

/* ---------- DOMContentLoaded and load ---------- */

/* The frame's own document had loaded long before its design arrived, so a
   design that starts from either event never started. Each is sent once the
   design's scripts have run, and heard once by each listener: a script added
   by a later edit must not start the earlier ones again. */
const LOAD_EVENTS = ['DOMContentLoaded', 'load']

export function installLoadEvents(): void {
  for (const target of [document, window]) {
    const add = target.addEventListener
    target.addEventListener = (type: string, listener: EventListenerOrEventListenerObject, options?: unknown): void => {
      const once = LOAD_EVENTS.includes(type) && !(target === document && type === 'load')
      const given = typeof options === 'object' ? options : { capture: options === true }
      Reflect.apply(add, target, [type, listener, once ? { ...given, once: true } : options])
    }
  }
}

let parsed = true
function announceLoad(): void {
  if (unannounced) {
    unannounced = false
    parsed = false
    document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))
  }
  if (parsed || loose.size) return
  parsed = true
  /* the frame's own load event is still to come: it reaches the design by itself */
  if (document.readyState !== 'complete') return
  window.dispatchEvent(new Event('load'))
  window.onload = null
}

/* ---------- the first paint ---------- */

/* A classic head script normally runs before the parser reaches the body.
   Here the body is already laid out. Keep that layout available to scripts
   but don't paint it unstyled while they load. Never hide a painted design
   again on edits, or wait indefinitely for an unreachable host. */
let painted = false
let deadline: number | undefined

function reveal(): void {
  if (painted) return
  painted = true
  if (deadline !== undefined) {
    clearTimeout(deadline)
    vSheet?.deleteRule(0)
  }
}

/** a script in the head that the page's first paint would have waited for */
function headIsLoading(): boolean {
  for (const script of running) if (document.head.contains(script) && timing(script) === 'external') return true
  return queue.some((script) => isWaiting(script) && document.head.contains(script) && timing(script) === 'external')
}

function firstPaint(): void {
  if (painted || !vSheet) return
  if (headIsLoading()) {
    if (deadline !== undefined) return
    vSheet.insertRule('html:root{opacity:0!important;transition:none!important}', 0)
    deadline = setTimeout(reveal, 5000)
  } else if (deadline !== undefined) {
    // Let load handlers and their mutation observers finish generating CSS.
    requestAnimationFrame(() => {
      if (!headIsLoading()) reveal()
    })
  } else if (document.body.firstElementChild) reveal()
}

/* ---------- what went wrong ---------- */

/** enough to explain a blank design, never enough to flood the editor */
const MAX_PROBLEMS = 5
const MAX_TEXT = 300
const reported = new Set<string>()

function reportProblem(detail: string, kind: 'load' | 'error'): void {
  const text = detail.slice(0, MAX_TEXT)
  if (reported.size >= MAX_PROBLEMS || reported.has(kind + text)) return
  reported.add(kind + text)
  postToEditor({ type: 'doodle:script-problem', kind, detail: text })
}

/** Hear the errors a design's scripts throw, so the editor can say why a design is blank. */
export function installScriptErrors(): void {
  window.addEventListener('error', (ev) => {
    /* a browser's own remark on a busy layout, which breaks nothing */
    if (ev.message?.startsWith('ResizeObserver loop')) return
    if (ev instanceof ErrorEvent && ev.message) reportProblem(ev.message, 'error')
  })
  window.addEventListener('unhandledrejection', (ev) => {
    const reason: unknown = ev.reason
    reportProblem(reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason), 'error')
  })
}
