/**
 * Parser and serializer for CSS `box-shadow` value lists.
 *
 * Supports multiple comma-separated layers, optional `inset`, 2–4 length
 * values (x, y, blur, spread), hex/rgb/rgba/hsl/hsla/var/named colors, and
 * `none`.
 */

export interface BoxShadowLayer {
  x: number
  y: number
  blur: number
  spread: number
  color: string
  inset: boolean
}

export const DEFAULT_BOX_SHADOW: BoxShadowLayer = {
  x: 0,
  y: 4,
  blur: 12,
  spread: 0,
  color: 'rgba(0, 0, 0, 0.25)',
  inset: false,
}

const DEFAULT_COLOR = 'rgba(0, 0, 0, 0.25)'

/** Split a CSS value list by top-level commas, preserving parenthesized calls. */
function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (ch === '(') depth++
    else if (ch === ')') depth = Math.max(0, depth - 1)
    else if (ch === ',' && depth === 0) {
      parts.push(input.slice(start, i).trim())
      start = i + 1
    }
  }
  const tail = input.slice(start).trim()
  if (tail) parts.push(tail)
  return parts
}

/** Tokenize a single shadow layer by whitespace, keeping parenthesized calls intact. */
function tokenizeLayer(layer: string): string[] {
  const tokens: string[] = []
  let depth = 0
  let current = ''
  for (let i = 0; i < layer.length; i++) {
    const ch = layer[i]!
    if (ch === '(') {
      depth++
      current += ch
    } else if (ch === ')') {
      depth = Math.max(0, depth - 1)
      current += ch
    } else if (/\s/.test(ch) && depth === 0) {
      if (current) {
        tokens.push(current)
        current = ''
      }
    } else {
      current += ch
    }
  }
  if (current) tokens.push(current)
  return tokens
}

const LENGTH_RE = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|pt|pc|in|cm|mm|vw|vh|%)?$/i

function parseLength(token: string): number | null {
  const match = LENGTH_RE.exec(token)
  if (!match) return null
  const num = Number(match[1])
  return Number.isFinite(num) ? num : null
}

/** Parse a CSS `box-shadow` declaration into structured layers. */
export function parseBoxShadow(input: string | null | undefined): BoxShadowLayer[] {
  if (!input) return []
  const trimmed = input.trim()
  if (!trimmed || trimmed.toLowerCase() === 'none') return []

  const layers: BoxShadowLayer[] = []
  for (const part of splitTopLevelCommas(trimmed)) {
    if (!part || part.toLowerCase() === 'none') continue
    const tokens = tokenizeLayer(part)
    let inset = false
    const lengths: number[] = []
    let color: string | null = null

    for (const token of tokens) {
      if (token.toLowerCase() === 'inset') {
        inset = true
        continue
      }
      const length = parseLength(token)
      if (length !== null && lengths.length < 4) {
        lengths.push(length)
        continue
      }
      if (color === null) {
        color = token
      }
    }

    if (lengths.length < 2) continue
    layers.push({
      x: lengths[0] ?? 0,
      y: lengths[1] ?? 0,
      blur: lengths[2] ?? 0,
      spread: lengths[3] ?? 0,
      color: color ?? DEFAULT_COLOR,
      inset,
    })
  }
  return layers
}

/** Serialize structured shadow layers back to a CSS `box-shadow` value. */
export function serializeBoxShadow(layers: readonly BoxShadowLayer[]): string {
  if (layers.length === 0) return 'none'
  return layers
    .map((layer) => {
      const prefix = layer.inset ? 'inset ' : ''
      return `${prefix}${layer.x}px ${layer.y}px ${layer.blur}px ${layer.spread}px ${layer.color}`
    })
    .join(', ')
}
