import {
  SVG_NAMESPACE,
  VOID_TAGS,
  escapeAttrValue,
  escapeJsxText,
  formatStyleObject,
  mapAttributeName,
  parseInlineStyle,
} from '../../shared/jsxSyntax'

export interface ConvertOptions {
  transformAttributes?: (
    el: Element,
    attrs: Array<[string, string]>,
  ) => {
    attrs: Array<[string, string]>
    styleEntries: Array<[string, string]>
  }
}

function serializeAttributes(el: Element, options?: ConvertOptions): string {
  const isSvg = el.namespaceURI === SVG_NAMESPACE || el.tagName.toLowerCase() === 'svg'
  const rawAttrs: Array<[string, string]> = []
  let styleEntries: Array<[string, string]> = []

  for (const attr of Array.from(el.attributes)) {
    const lower = attr.name.toLowerCase()
    if (lower.startsWith('data-doodle')) continue
    if (lower === 'style') {
      styleEntries = parseInlineStyle(attr.value)
      continue
    }
    rawAttrs.push([attr.name, attr.value])
  }

  let attrs = rawAttrs
  if (options?.transformAttributes) {
    const transformed = options.transformAttributes(el, rawAttrs)
    attrs = transformed.attrs
    styleEntries = transformed.styleEntries
  }

  const parts: string[] = []
  for (const [name, value] of attrs) {
    const jsxName = mapAttributeName(name, isSvg)
    if (value === '' && (jsxName === 'disabled' || jsxName === 'checked' || jsxName === 'readOnly')) {
      parts.push(jsxName)
    } else {
      parts.push(`${jsxName}="${escapeAttrValue(value)}"`)
    }
  }

  if (styleEntries.length > 0) {
    parts.push(`style=${formatStyleObject(styleEntries)}`)
  }

  return parts.length > 0 ? ` ${parts.join(' ')}` : ''
}

function serializeNode(node: ChildNode, options?: ConvertOptions): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return escapeJsxText(node.textContent ?? '')
  }
  if (node.nodeType === Node.COMMENT_NODE) {
    const safe = (node.textContent ?? '').replace(/\*\//g, '* /')
    return `{/*${safe}*/}`
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return ''
  }

  const el = node as Element
  const isSvg = el.namespaceURI === SVG_NAMESPACE
  const tag = isSvg ? el.tagName : el.tagName.toLowerCase()
  const attrs = serializeAttributes(el, options)
  const children = Array.from(el.childNodes)

  if (VOID_TAGS.has(tag.toLowerCase())) {
    return `<${tag}${attrs} />`
  }

  if (isSvg && tag.toLowerCase() !== 'svg' && children.length === 0) {
    return `<${tag}${attrs} />`
  }

  const inner = children.map((child) => serializeNode(child, options)).join('')
  return `<${tag}${attrs}>${inner}</${tag}>`
}

export function convertHtmlWithTransform(html: string, options?: ConvertOptions): string {
  if (!html || !html.trim()) return ''
  try {
    const parser = new DOMParser()
    const doc = parser.parseFromString(html, 'text/html')
    const nodes = Array.from(doc.body.childNodes)
    if (nodes.length === 0) return ''
    return nodes
      .map((node) => serializeNode(node, options))
      .join('')
      .trim()
  } catch {
    return ''
  }
}

export function htmlToReact(html: string): string {
  return convertHtmlWithTransform(html)
}
