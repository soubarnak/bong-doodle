import { DOODLE_ATTR } from '../../shared/doodleAttrs'

/* A drawn scene (a 3D engine, a chart, a shader) lives in its <canvas>, not
   in the markup: the engine sizes the element, marks it, often makes it, and
   an edit that put the element back as the design wrote it, or took it out,
   left a blank box until the frame was opened again. So what the design
   supplied is remembered here, and the rest is the engine's to keep. */

/** elements the design's own HTML put in the document */
const designed = new WeakSet<Element>()
/** the design's markup each live element was last matched to */
const source = new WeakMap<Element, Element>()
/** the inline styles an editor edit wrote on a canvas since then */
const edited = new WeakMap<Element, Set<string>>()

/** `live` is now what the design's `markup` says. */
export function matchDesign(live: Element, markup: Element): void {
  designed.add(live)
  source.set(live, markup)
  edited.delete(live)
}

/** A copy of the design's markup for this document, remembered as the design's. */
export function importDesign(markup: Node): Node {
  const live = document.importNode(markup, true)
  if (!(markup instanceof Element) || !(live instanceof Element)) return live
  matchDesign(live, markup)
  const copies = live.querySelectorAll('*')
  let i = 0
  for (const element of markup.querySelectorAll('*')) matchDesign(copies[i++]!, element)
  return live
}

/** a <canvas> a design script made, or the wrapper it made around one */
export function isScriptMadeScene(node: Node): boolean {
  if (!(node instanceof Element) || designed.has(node)) return false
  if (node.nodeName === 'CANVAS') return true
  if (!node.querySelector('canvas')) return false
  for (const inner of node.querySelectorAll('*')) if (designed.has(inner)) return false
  return true
}

/** Give `live` the attributes that changed in the design since it was last matched, and no others:
 *  the size, style and marks a script has set since stay. False when there is nothing to compare with. */
export function syncChangedAttrs(live: Element, to: Element): boolean {
  const before = source.get(live)
  if (!before) return false
  for (const { name } of before.attributes) if (!to.hasAttribute(name)) live.removeAttribute(name)
  for (const { name, value } of to.attributes) {
    if (before.getAttribute(name) !== value || editedStyle(live, name)) live.setAttribute(name, value)
  }
  return true
}

function editedStyle(live: Element, attribute: string): boolean {
  return attribute === 'style' && edited.has(live)
}

/** An editor edit wrote these inline styles: on a canvas they are the design's, unlike the engine's own. */
export function noteStyleEdit(el: Element, properties: string[]): void {
  if (el.nodeName !== 'CANVAS') return
  const known = edited.get(el) ?? new Set()
  for (const property of properties) known.add(property)
  edited.set(el, known)
}

/* what the editor writes on a layer besides its style */
function isEditorAttribute(name: string): boolean {
  return name === 'id' || name.startsWith('data-doodle-') || name === DOODLE_ATTR.name
}

/** Take out of a copy of the document (still node for node the live one) what scripts did to its scenes:
 *  saved, an engine's canvas would come back beside the one the engine makes again. */
export function dropSceneState(root: Element): void {
  const live = document.querySelectorAll('canvas')
  const copies = root.querySelectorAll('canvas')
  const made: Element[] = []
  live.forEach((canvas, i) => {
    const copy = copies[i]
    if (!copy) return
    if (isScriptMadeScene(canvas)) {
      let outer: Element = canvas
      let outerCopy: Element = copy
      while (outer.parentElement && outerCopy.parentElement && isScriptMadeScene(outer.parentElement)) {
        outer = outer.parentElement
        outerCopy = outerCopy.parentElement
      }
      made.push(outerCopy)
    } else restoreCanvas(canvas, copy)
  })
  for (const copy of made) copy.remove()
}

function restoreCanvas(canvas: HTMLCanvasElement, copy: HTMLCanvasElement): void {
  const before = source.get(canvas)
  if (!before) return
  for (const { name } of [...copy.attributes])
    if (!isEditorAttribute(name) && !before.hasAttribute(name)) copy.removeAttribute(name)
  for (const { name, value } of before.attributes) if (!isEditorAttribute(name)) copy.setAttribute(name, value)
  const properties = edited.get(canvas)
  if (!properties) return
  for (const property of properties) {
    const value = canvas.style.getPropertyValue(property)
    if (value) copy.style.setProperty(property, value, canvas.style.getPropertyPriority(property))
    else copy.style.removeProperty(property)
  }
  if (!copy.getAttribute('style')) copy.removeAttribute('style')
}
