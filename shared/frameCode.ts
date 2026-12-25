import { parse, type DefaultTreeAdapterTypes as Tree } from 'parse5'
import { attrOf, isElement } from './componentEngine.ts'
import { findComponent, USE_TAG, type ComponentDef } from './components.ts'
import { DOODLE_ATTR, DOODLE_ATTR_PREFIX } from './doodleAttrs.ts'
import {
  escapeAttrValue,
  escapeJsxText,
  formatStyleObject,
  mapAttributeName,
  parseInlineStyle,
  SVG_NAMESPACE,
  VOID_TAGS,
} from './jsxSyntax.ts'
import { tailwindClass } from './tailwindClasses.ts'

/**
 * A frame, or one layer of it, as the code a project would hold: React, React with Tailwind
 * classes, or a Vue single-file component. It is written from the frame's compact form, so a
 * component instance becomes an import of the real component (its linked `code.path` and
 * `code.name` when it has them) with its props and slots, and never the instance's markup.
 */

type CodeFormat = 'react' | 'tailwind' | 'vue'

export interface FrameCode {
  code: string
  /** the frame's own stylesheets, to put in a CSS file (`vue` holds them in its `<style>`) */
  css: string
  /** the components it uses, and where each is imported from */
  components: { name: string; import: string; linked: boolean }[]
  /** what the markup could not carry over */
  notes: string[]
}

interface CodeRequest {
  html: string
  name: string
  format: CodeFormat
  components: readonly ComponentDef[]
  /** only this element, by its data-doodle-id */
  elementId?: string
  /** the frame's link, kept in a comment so the code and the design can find each other */
  link?: string
}

/* Names an instance's tag carries that are not one of its component's props. */
const USE_ATTRS = new Set(['component', 'slot', 'id', 'class', 'style', 'overrides'])

const BOOLEAN_ATTRS = new Set([
  'allowfullscreen',
  'async',
  'autofocus',
  'autoplay',
  'checked',
  'controls',
  'defer',
  'disabled',
  'hidden',
  'inert',
  'loop',
  'multiple',
  'muted',
  'novalidate',
  'open',
  'playsinline',
  'readonly',
  'required',
  'reversed',
  'selected',
])

/** React's own names for the boolean attributes the shared map leaves in lower case. */
const REACT_NAMES: Record<string, string> = {
  allowfullscreen: 'allowFullScreen',
  autoplay: 'autoPlay',
  playsinline: 'playsInline',
  fetchpriority: 'fetchPriority',
}

/* Between two of these a line break is a space people see. JSX drops it, so it is written out. */
const INLINE = new Set(
  'a abbr b button code em i img input kbd label mark s select small span strong sub sup svg time u'.split(' '),
)

const isText = (node: Tree.ChildNode | undefined): node is Tree.TextNode => node?.nodeName === '#text'

/** `pricing card` → `PricingCard`: an identifier for a component or a screen. */
export function codeName(name: string): string {
  const words = name
    .normalize('NFKD')
    .replace(/[^\p{Letter}\p{Number}]+/gu, ' ')
    .trim()
  const joined = words
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join('')
  if (!joined) return 'Screen'
  return /^\p{Number}/u.test(joined) ? `Screen${joined}` : joined
}

/** `src/components/ui/button.tsx` → `src/components/ui/button`; a package stays as it is. */
const importFrom = (path: string) => path.replace(/\.(?:tsx?|jsx?|mjs)$/, '')

class CodeWriter {
  readonly used = new Map<string, { name: string; import: string; linked: boolean }>()
  readonly notes = new Set<string>()
  readonly css: string[] = []
  private readonly format: CodeFormat
  private readonly components: readonly ComponentDef[]

  constructor(format: CodeFormat, components: readonly ComponentDef[]) {
    this.format = format
    this.components = components
  }

  children(parent: { childNodes: Tree.ChildNode[] }): string {
    const nodes = parent.childNodes
    return nodes.map((node, i) => this.node(node, nodes[i - 1], nodes[i + 1])).join('')
  }

  private node(node: Tree.ChildNode, before?: Tree.ChildNode, after?: Tree.ChildNode): string {
    if (isText(node)) return this.text(node.value, before, after)
    if (node.nodeName === '#comment') {
      const { data } = node as Tree.CommentNode
      return this.format === 'vue' ? `<!--${data}-->` : `{/*${data.replaceAll('*/', '* /')}*/}`
    }
    if (!isElement(node)) return ''
    if (node.tagName === USE_TAG) return this.instance(node)
    return this.element(node)
  }

  private text(value: string, before?: Tree.ChildNode, after?: Tree.ChildNode): string {
    if (this.format === 'vue') return escapeText(value).replace(/\{\{|\}\}/g, (braces) => `{{ '${braces}' }}`)
    const inline = (node?: Tree.ChildNode) =>
      node !== undefined && isElement(node) && (INLINE.has(node.tagName) || node.tagName === USE_TAG)
    const blank = !value.trim()
    const text = escapeJsxText(escapeText(value))
    if (blank) return value.includes('\n') && inline(before) && inline(after) ? `{' '}${value}` : text
    const lead = /^\s*\n\s*/.test(value) && inline(before) ? "{' '}" : ''
    const trail = /\s*\n\s*$/.test(value) && inline(after) ? "{' '}" : ''
    return `${lead}${trail ? text.replace(/\s+$/, (space) => trail + space) : text}`
  }

  private element(el: Tree.Element): string {
    const tag = el.tagName
    if (tag === 'style') {
      this.css.push(textOf(el).trim())
      return ''
    }
    if (tag === 'script') {
      const src = attrOf(el, 'src')
      this.notes.add(
        src
          ? `The frame loads a script the code leaves out: ${src}`
          : 'The frame runs an inline script the code leaves out: read it with get_frame and port it to your framework.',
      )
      return ''
    }
    if (tag === 'link' || tag === 'meta' || tag === 'title' || tag === 'base') return ''
    const svg = el.namespaceURI === SVG_NAMESPACE
    const attrs = this.attributes(el, svg)
    if (VOID_TAGS.has(tag) || (svg && tag !== 'svg' && !el.childNodes.length)) return `<${tag}${attrs} />`
    const inner = 'content' in el ? this.children((el as Tree.Template).content) : this.children(el)
    return `<${tag}${attrs}>${inner}</${tag}>`
  }

  private attributes(el: Tree.Element, svg: boolean): string {
    const vue = this.format === 'vue'
    let classes = ''
    let styles: [string, string][] = []
    const parts: string[] = []
    for (const { name, prefix, value } of el.attrs) {
      const full = prefix ? `${prefix}:${name}` : name
      const lower = full.toLowerCase()
      if (lower.startsWith(DOODLE_ATTR_PREFIX)) continue
      if (lower.startsWith('on')) {
        this.notes.add(`An inline ${lower} handler on <${el.tagName}> is left out: write it as an event handler.`)
        continue
      }
      if (lower === 'class') classes = value
      else if (lower === 'style') styles = parseInlineStyle(value)
      else if (vue) parts.push(value === '' && BOOLEAN_ATTRS.has(lower) ? full : `${full}="${escapeAttrValue(value)}"`)
      else parts.push(this.reactAttribute(el.tagName, full, value, svg))
    }
    if (this.format === 'tailwind') {
      const kept: [string, string][] = []
      const made: string[] = []
      for (const [prop, value] of styles) {
        const name = tailwindClass(prop, value)
        if (name) made.push(name)
        else kept.push([prop, value])
      }
      styles = kept
      classes = [...new Set([...classes.split(/\s+/), ...made])].filter(Boolean).join(' ')
    }
    if (styles.length)
      parts.push(
        vue
          ? `style="${escapeAttrValue(styles.map(([prop, value]) => `${prop}: ${value}`).join('; '))}"`
          : `style=${formatStyleObject(styles)}`,
      )
    if (classes) parts.unshift(`${vue ? 'class' : 'className'}="${escapeAttrValue(classes)}"`)
    return parts.length ? ` ${parts.join(' ')}` : ''
  }

  private reactAttribute(tag: string, name: string, value: string, svg: boolean): string {
    const lower = name.toLowerCase()
    const formField = tag === 'input' || tag === 'textarea' || tag === 'select'
    if (formField && lower === 'value') return `defaultValue="${escapeAttrValue(value)}"`
    if (formField && lower === 'checked') return 'defaultChecked'
    const jsx = REACT_NAMES[lower] ?? mapAttributeName(name, svg)
    if (BOOLEAN_ATTRS.has(lower)) return jsx
    return `${jsx}="${escapeAttrValue(value)}"`
  }

  /** `<doodle-use component="Card" title="Pro">` as `<Card title="Pro">…</Card>`. */
  private instance(el: Tree.Element): string {
    const ref = attrOf(el, 'component') ?? ''
    const def = findComponent(this.components, ref)
    const name = this.componentTag(def, ref)
    const vue = this.format === 'vue'
    const types = new Map(def?.props.map((prop) => [prop.name, prop.type]))
    const parts: string[] = []
    for (const { name: attr, value } of el.attrs) {
      if (attr.startsWith(DOODLE_ATTR_PREFIX) || USE_ATTRS.has(attr)) {
        if (attr === 'overrides' || attr === DOODLE_ATTR.overrides)
          this.notes.add(
            `An instance of ${name} changes parts of the component by hand: read it with get_frame({ expand_components: true }) and add a prop for it.`,
          )
        continue
      }
      if (types.get(attr) !== 'boolean') parts.push(`${attr}="${escapeAttrValue(value)}"`)
      else if (vue) parts.push(`:${attr}="${value === 'true'}"`)
      else parts.push(value === 'true' ? attr : `${attr}={false}`)
    }
    const { main, named } = this.slots(el, def)
    for (const [slot, content] of vue ? [] : named) parts.push(`${slot}={<>${content}</>}`)
    const filled = vue ? named.map(([slot, content]) => `<template #${slot}>${content}</template>`).join('') : ''
    const attrs = parts.length ? ` ${parts.join(' ')}` : ''
    const inner = main + filled
    return inner.trim() ? `<${name}${attrs}>${inner}</${name}>` : `<${name}${attrs} />`
  }

  /** What an instance is given to hold: its first slot is the component's children. */
  private slots(el: Tree.Element, def: ComponentDef | undefined) {
    const first = def?.slots[0]?.name
    const named: [string, string][] = []
    let main = ''
    el.childNodes.forEach((child, i) => {
      const slot = isElement(child) ? attrOf(child, 'slot') : undefined
      const content =
        isElement(child) && child.tagName === 'template' && 'content' in child
          ? this.children((child as Tree.Template).content)
          : this.node(child, el.childNodes[i - 1], el.childNodes[i + 1])
      if (!slot || slot === first) main += content
      else named.push([slot, content])
    })
    return { main, named }
  }

  private componentTag(def: ComponentDef | undefined, ref: string): string {
    const name = codeName(def?.code?.name ?? def?.name ?? ref)
    const path = def?.code?.path
    if (!this.used.has(name))
      this.used.set(name, {
        name,
        import: path ? importFrom(path) : `./components/${name}`,
        linked: path !== undefined,
      })
    return name
  }
}

function escapeText(value: string): string {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('\u00a0', '&nbsp;')
}

function textOf(el: Tree.Element): string {
  return el.childNodes.map((node) => (isText(node) ? node.value : '')).join('')
}

function findElement(root: Tree.Document, test: (el: Tree.Element) => boolean): Tree.Element | undefined {
  const stack: Tree.ChildNode[] = [...root.childNodes]
  while (stack.length) {
    const node = stack.shift()!
    if (!isElement(node)) continue
    if (test(node)) return node
    stack.unshift(...('content' in node ? (node as Tree.Template).content.childNodes : node.childNodes))
  }
  return undefined
}

const indent = (text: string, by: string) => text.replace(/^(?=.)/gm, by)

/** The code, or undefined when `elementId` names nothing in the frame. */
export function frameCode({ html, name, format, components, elementId, link }: CodeRequest): FrameCode | undefined {
  const document = parse(html)
  const writer = new CodeWriter(format, components)
  const head = findElement(document, (el) => el.tagName === 'head')
  if (head) writer.children(head)
  const body = findElement(document, (el) => el.tagName === 'body')
  const layer = elementId ? findElement(document, (el) => attrOf(el, DOODLE_ATTR.id) === elementId) : undefined
  if (elementId && !layer) return undefined
  const root = layer ?? body
  if (!root) return undefined
  /* the body's own class and style belong to the screen, so it is kept as its outer element */
  const markup = layer
    ? writer.children({ childNodes: [layer] })
    : writer.children({ childNodes: [{ ...root, tagName: 'div', nodeName: 'div' } as Tree.Element] })
  const css = writer.css.filter(Boolean).join('\n\n')
  const used = [...writer.used.values()]
  const imports = used.map((c) => `import { ${c.name} } from '${c.import}'`).join('\n')
  if (used.some((c) => !c.linked))
    writer.notes.add(
      `No code is linked to ${used
        .filter((c) => !c.linked)
        .map((c) => c.name)
        .join(
          ', ',
        )}: point the import at the real component, and link it with update_component({ code }) for next time.`,
    )
  const screen = codeName(name)
  const code =
    format === 'vue'
      ? [
          ...(link ? [`<!-- Design: ${link} -->`] : []),
          ...(imports ? [`<script setup>\n${imports}\n</script>`] : []),
          `<template>\n${indent(markup, '  ')}\n</template>`,
          ...(css ? [`<style>\n${css}\n</style>`] : []),
        ].join('\n\n') + '\n'
      : `${link ? `/* Design: ${link} */\n` : ''}${imports ? `${imports}\n\n` : ''}export function ${screen}() {\n  return (\n${indent(markup, '    ')}\n  )\n}\n`
  return { code, css: format === 'vue' ? '' : css, components: used, notes: [...writer.notes] }
}
