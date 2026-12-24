import { rgbToHex } from './cssValues'
import { readDocument } from './layers'

export interface SelectionColor {
  color: string
  count: number
}

const STYLE_COLOR_PROPS = ['color', 'background-color', 'border-color', 'fill', 'stroke'] as const
const SVG_PAINT_ATTRS = ['fill', 'stroke'] as const
const IGNORED_KEYWORDS = new Set(['transparent', 'none', 'currentcolor', 'inherit', 'initial', 'unset'])

function normalizeColor(raw: string | null | undefined): string | null {
  if (!raw) return null
  const value = raw.trim().toLowerCase()
  if (!value || IGNORED_KEYWORDS.has(value)) return null
  const shortHex = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(value)
  if (shortHex) return `#${shortHex[1]}${shortHex[1]}${shortHex[2]}${shortHex[2]}${shortHex[3]}${shortHex[3]}`
  return rgbToHex(value, false)
}

function collectSubtreeElements(doc: Document, selectors: string[]): Element[] {
  const seen = new Set<Element>()
  for (const selector of selectors) {
    let root: Element | null = null
    try {
      root = doc.querySelector(selector)
    } catch {
      continue
    }
    if (!root) continue
    seen.add(root)
    for (const descendant of root.querySelectorAll('*')) {
      seen.add(descendant)
    }
  }
  return [...seen]
}

function parseStyleDeclarations(el: Element): CSSStyleDeclaration | null {
  return (el as HTMLElement | SVGElement).style ?? null
}

/** Extract every distinct non-transparent color used across the selected
 *  element(s) and their descendants, normalized to lowercase `#rrggbb` with
 *  accurate occurrence counts. */
export function extractSelectionColors(html: string, selectors: string[]): SelectionColor[] {
  if (!html || !selectors.length) return []
  const doc = readDocument(html)
  const counts = new Map<string, number>()
  const add = (raw: string | null | undefined) => {
    const color = normalizeColor(raw)
    if (!color) return
    counts.set(color, (counts.get(color) ?? 0) + 1)
  }

  for (const el of collectSubtreeElements(doc, selectors)) {
    const style = parseStyleDeclarations(el)
    if (style) {
      for (const prop of STYLE_COLOR_PROPS) {
        add(style.getPropertyValue(prop))
      }
    }
    for (const attr of SVG_PAINT_ATTRS) {
      if (el.hasAttribute(attr)) add(el.getAttribute(attr))
    }
  }

  return [...counts.entries()]
    .map(([color, count]) => ({ color, count }))
    .sort((a, b) => b.count - a.count || a.color.localeCompare(b.color))
}

/** Pure transformer that replaces every matching occurrence of `fromColor`
 *  with `toColor` inside the selected subtree(s) without touching elements
 *  outside the selection. */
export function replaceSelectionColor(
  html: string,
  selectors: string[],
  fromColor: string,
  toColor: string,
): string {
  const from = normalizeColor(fromColor)
  const to = normalizeColor(toColor)
  if (!html || !selectors.length || !from || !to || from === to) return html

  const doc = new DOMParser().parseFromString(html, 'text/html')
  let changed = false

  for (const el of collectSubtreeElements(doc, selectors)) {
    const style = parseStyleDeclarations(el)
    if (style) {
      for (const prop of STYLE_COLOR_PROPS) {
        if (normalizeColor(style.getPropertyValue(prop)) === from) {
          style.setProperty(prop, to)
          changed = true
        }
      }
    }
    for (const attr of SVG_PAINT_ATTRS) {
      if (el.hasAttribute(attr) && normalizeColor(el.getAttribute(attr)) === from) {
        el.setAttribute(attr, to)
        changed = true
      }
    }
  }

  return changed ? '<!doctype html>\n' + doc.documentElement.outerHTML : html
}
