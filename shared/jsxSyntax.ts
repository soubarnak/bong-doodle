/** How HTML is spelled in JSX: attribute and style names, and escaping. Used by the editor's Copy as
 *  React (src/lib/htmlToReact.ts) and by `export_code` (shared/frameCode.ts). */

export const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
])

const HTML_ATTR_MAP: Record<string, string> = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  autocomplete: 'autoComplete',
  autofocus: 'autoFocus',
  crossorigin: 'crossOrigin',
  srcset: 'srcSet',
  cellpadding: 'cellPadding',
  cellspacing: 'cellSpacing',
  frameborder: 'frameBorder',
  usemap: 'useMap',
  novalidate: 'noValidate',
  enctype: 'encType',
  contenteditable: 'contentEditable',
  spellcheck: 'spellCheck',
  accesskey: 'accessKey',
  datetime: 'dateTime',
  formaction: 'formAction',
  formenctype: 'formEncType',
  formmethod: 'formMethod',
  formnovalidate: 'formNoValidate',
  formtarget: 'formTarget',
  httpequiv: 'httpEquiv',
  'http-equiv': 'httpEquiv',
  'accept-charset': 'acceptCharset',
  inputmode: 'inputMode',
  referrerpolicy: 'referrerPolicy',
}

const SVG_ATTR_MAP: Record<string, string> = {
  viewbox: 'viewBox',
  preserveaspectratio: 'preserveAspectRatio',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
  patternunits: 'patternUnits',
  patterntransform: 'patternTransform',
  spreadmethod: 'spreadMethod',
  stddeviation: 'stdDeviation',
  basefrequency: 'baseFrequency',
  numoctaves: 'numOctaves',
  stitchtiles: 'stitchTiles',
  tablevalues: 'tableValues',
  'xlink:href': 'xlinkHref',
  'xml:space': 'xmlSpace',
  'xml:lang': 'xmlLang',
  'xmlns:xlink': 'xmlnsXlink',
}

export const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

function cssPropertyToCamel(prop: string): string {
  const trimmed = prop.trim()
  if (trimmed.startsWith('--')) return trimmed
  if (trimmed.startsWith('-ms-')) {
    return 'ms' + kebabToPascal(trimmed.slice(4))
  }
  if (trimmed.startsWith('-')) {
    return kebabToPascal(trimmed.slice(1))
  }
  return kebabToCamel(trimmed)
}

function kebabToCamel(value: string): string {
  return value.replace(/-([a-z0-9])/g, (_, ch: string) => ch.toUpperCase())
}

function kebabToPascal(value: string): string {
  const camel = kebabToCamel(value)
  return camel ? camel.charAt(0).toUpperCase() + camel.slice(1) : camel
}

export function parseInlineStyle(styleText: string): Array<[string, string]> {
  const entries: Array<[string, string]> = []
  let current = ''
  let parenDepth = 0
  let quote: '"' | "'" | null = null

  const pushDeclaration = (decl: string) => {
    const colon = decl.indexOf(':')
    if (colon === -1) return
    const prop = decl.slice(0, colon).trim().toLowerCase()
    const value = decl.slice(colon + 1).trim()
    if (!prop || !value) return
    entries.push([prop, value])
  }

  for (let i = 0; i < styleText.length; i += 1) {
    const ch = styleText[i]
    if (quote) {
      current += ch
      if (ch === quote && styleText[i - 1] !== '\\') quote = null
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      current += ch
      continue
    }
    if (ch === '(') {
      parenDepth += 1
      current += ch
      continue
    }
    if (ch === ')') {
      if (parenDepth > 0) parenDepth -= 1
      current += ch
      continue
    }
    if (ch === ';' && parenDepth === 0) {
      pushDeclaration(current)
      current = ''
      continue
    }
    current += ch
  }

  pushDeclaration(current)
  return entries
}

function escapeJsString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n')
}

export function escapeAttrValue(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

export function escapeJsxText(text: string): string {
  return text.replace(/[{}]/g, (ch) => (ch === '{' ? "{'{'}" : "{'}'}"))
}

export function formatStyleObject(entries: Array<[string, string]>): string {
  const fields = entries.map(([prop, value]) => {
    const key = prop.startsWith('--') ? `'${escapeJsString(prop)}'` : cssPropertyToCamel(prop)
    return `${key}: '${escapeJsString(value)}'`
  })
  return `{{ ${fields.join(', ')} }}`
}

export function mapAttributeName(name: string, isSvg: boolean): string {
  const lower = name.toLowerCase()
  if (lower.startsWith('data-') || lower.startsWith('aria-')) {
    return lower
  }
  if (HTML_ATTR_MAP[lower]) {
    return HTML_ATTR_MAP[lower]
  }
  if (isSvg) {
    if (SVG_ATTR_MAP[lower]) {
      return SVG_ATTR_MAP[lower]
    }
    if (lower.includes('-')) {
      return kebabToCamel(lower)
    }
    return name
  }
  return lower
}
