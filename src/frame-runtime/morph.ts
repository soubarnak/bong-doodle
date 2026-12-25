import { markDesignHeadNode, isScriptMadeStyle } from './designHead'
import { syncCropVisibility } from './cropVisibility'
import { syncPathVisibility } from './paths'
import { runtimePort, sendToEditor } from './channel'
import { editsSent, stopSaves } from './edit'
import { importDesign, isScriptMadeScene, matchDesign, syncChangedAttrs } from './scenes'
import { outlivesScripts, RAN, runScripts, scriptKey, scriptsRan } from './scripts'
import { holdStill, releaseStill } from './sheets'
import { rebaseStyleEdits } from './styles'

/* The parent posts HTML in and the runtime morphs the live DOM to match:
   only changed elements are touched, so updates render in place with no
   white reload flash. */

/* A script's own changes stay on a canvas always, and on the rest of a
   document that draws one until the person edits it: a 3D design's script
   hides its loading screen or sizes a stage, and an agent's change to some
   other layer must not undo that. */
let sceneLive = false
let editsSeen = 0

function syncAttrs(from: Element, to: Element): void {
  const kept = (from.nodeName === 'CANVAS' || sceneLive) && syncChangedAttrs(from, to)
  if (!kept) {
    for (let i = from.attributes.length - 1; i >= 0; i--) {
      const name = from.attributes[i]!.name
      if (name === RAN) continue
      if (!to.hasAttribute(name)) from.removeAttribute(name)
    }
    for (const a of to.attributes) {
      if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value)
    }
  }
  matchDesign(from, to)
}

function isOpaque(el: Element): boolean {
  // subtrees we swap wholesale instead of walking
  const n = el.nodeName
  return n === 'STYLE' || n === 'TEXTAREA' || n === 'IFRAME' || el.namespaceURI !== 'http://www.w3.org/1999/xhtml'
}

/* Children are matched by their place, except scripts and canvases, which
   are matched by what they are: a layer added above one must neither run a
   script again nor replace a canvas that is being drawn on. Each entry is
   the live node for the new child at that index, or undefined for one to
   add; `extra` holds the live nodes nothing matched. */
function matchChildren(own: Node[], to: NodeListOf<ChildNode>): { matched: (Node | undefined)[]; extra: Node[] } {
  const matched: (Node | undefined)[] = []
  const extra: Node[] = []
  let next = 0
  let segment = 0
  const fill = (toEnd: number, ownEnd: number): void => {
    while (segment < toEnd) matched[segment++] = next < ownEnd ? own[next++] : undefined
    while (next < ownEnd) extra.push(own[next++]!)
  }
  for (let i = 0; i < to.length; i++) {
    const child = to[i]!
    const at = own.findIndex((node, index) => index >= next && isSameAnchor(node, child))
    if (at < 0) continue
    fill(i, at)
    matched[i] = own[at]
    next = at + 1
    segment = i + 1
  }
  fill(to.length, own.length)
  return { matched, extra }
}

function isSameAnchor(live: Node, child: Node): boolean {
  if (live.nodeName !== child.nodeName) return false
  if (live instanceof HTMLScriptElement) return scriptKey(live) === scriptKey(child as HTMLScriptElement)
  return live.nodeName === 'CANVAS' && (live as Element).id === (child as Element).id
}

function morphChildren(from: Node, to: Node): void {
  const head = from === document.head
  /* a script-made style the new HTML also holds (a copy saved before saves
     left them out, or pasted in) is the design's from now on, so the morph
     matches it rather than adding a second copy in front of it */
  if (head) {
    for (const node of from.childNodes) {
      if (isScriptMadeStyle(node) && [...to.childNodes].some((t) => t.isEqualNode(node))) markDesignHeadNode(node)
    }
  }
  /* the children the morph matches against: in the head, the script-made
     styles stand aside and stay where they are, and so does a canvas a
     script made anywhere else */
  const own = [...from.childNodes].filter((n) => !(head ? isScriptMadeStyle(n) : isScriptMadeScene(n)))
  const tc = to.childNodes
  const { matched, extra } = matchChildren(own, tc)
  let last: Node | null = null
  for (let i = 0; i < tc.length; i++) {
    const t = tc[i]!
    let f: Node | undefined = matched[i]
    if (!f) {
      f = importDesign(t)
      /* after the last matched node: ahead of the script-made styles, so the
         cascade keeps the order the scripts wrote them in */
      from.insertBefore(f, last ? last.nextSibling : from.firstChild)
    } else if (f.nodeType !== t.nodeType || (f.nodeType === 1 && f.nodeName !== t.nodeName)) {
      const fresh = importDesign(t)
      from.replaceChild(fresh, f)
      f = fresh
    } else if (t.nodeType === 3 || t.nodeType === 8) {
      if (f.nodeValue !== t.nodeValue) f.nodeValue = t.nodeValue
    } else if (t.nodeType === 1) {
      const fe = f as Element
      const te = t as Element
      syncAttrs(fe, te)
      if (fe.nodeName === 'SCRIPT') {
        if (fe.textContent !== te.textContent) fe.textContent = te.textContent
      } else if (isOpaque(fe)) {
        if (fe.innerHTML !== te.innerHTML) fe.innerHTML = te.innerHTML
      } else {
        morphChildren(fe, te)
      }
    }
    if (head) markDesignHeadNode(f)
    last = f
  }
  for (const node of extra) from.removeChild(node)
}

/* A script that has run cannot be taken back: its loops, listeners and names
   outlive its element. Once one changes, or an edit takes away a canvas it
   draws on, only a fresh document shows the design as it is. The editor is
   told so with each answer until it starts one. */
let stale = false

/** The design as it is needs a new document: the editor is told to start one. */
export function goStale(): void {
  stale = true
  /* what waits to be saved was made on a design that has been replaced */
  stopSaves()
  if (runtimePort) sendToEditor({ event: 'stale' })
}

/** Show `html`. False when this document cannot, and the editor must start a fresh one. */
export function render(html: string): boolean {
  if (stale) return false
  holdStill()
  try {
    morph(html)
  } finally {
    releaseStill()
  }
  return !stale
}

/* While an agent streams a design in, its last script can be half there. It
   is one that a parser would not run either, so it waits for its end. */
function dropUnfinishedScript(doc: Document, html: string): void {
  const text = html.toLowerCase()
  if (text.lastIndexOf('<script') <= text.lastIndexOf('</script')) return
  const last = doc.scripts[doc.scripts.length - 1]
  if (last && !last.nextElementSibling) last.remove()
}

function morph(html: string): void {
  let doc: Document | undefined
  try {
    doc = new DOMParser().parseFromString(html, 'text/html')
    dropUnfinishedScript(doc, html)
    if (outlivesScripts(doc)) {
      goStale()
      return
    }
    const canvases = [...document.querySelectorAll('canvas')]
    sceneLive = canvases.length > 0 && editsSeen === editsSent
    editsSeen = editsSent
    syncAttrs(document.documentElement, doc.documentElement)
    /* the body's own attributes carry whole design systems (<body class="glaze">
       with every rule scoped under .glaze) — morphing only its children left
       those designs unstyled on the canvas */
    syncAttrs(document.body, doc.body)
    morphChildren(document.head, doc.head)
    morphChildren(document.body, doc.body)
    if (scriptsRan() && canvases.some((canvas) => !canvas.isConnected)) {
      goStale()
      return
    }
    runScripts()
    syncPathVisibility()
    syncCropVisibility(true)
  } catch {
    if (doc) {
      document.documentElement.innerHTML = doc.documentElement.innerHTML
      for (const node of document.head.childNodes) markDesignHeadNode(node)
    }
  }
  rebaseStyleEdits()
}
