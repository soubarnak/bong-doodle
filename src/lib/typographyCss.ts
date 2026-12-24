/**
 * Helpers for parsing and serializing CSS `line-height` and `letter-spacing`
 * values shown in the inspector's typography controls.
 */

export type LineHeightUnit = 'px' | 'ratio' | 'normal'

export interface ParsedLineHeight {
  value: number | null
  unit: LineHeightUnit
}

export type LetterSpacingUnit = 'px' | 'em' | 'normal'

export interface ParsedLetterSpacing {
  value: number | null
  unit: LetterSpacingUnit
}

function roundCss(value: number): number {
  return Math.round(value * 1000) / 1000
}

function formatNumber(value: number): string {
  return String(roundCss(value))
}

/**
 * Parse a computed or authored CSS `line-height` value into `{ value, unit }`.
 * Supports `normal`, `px`, `em` (treated as unitless ratio relative to font size),
 * and unitless numeric ratios.
 */
export function parseLineHeight(raw: string | null | undefined, _fontSize?: number | null): ParsedLineHeight {
  const s = (raw ?? '').trim().toLowerCase()
  if (!s || s === 'normal') return { value: null, unit: 'normal' }

  const pxMatch = /^(-?(?:\d+\.?\d*|\.\d+))px$/.exec(s)
  if (pxMatch) {
    const n = Number(pxMatch[1])
    if (Number.isFinite(n)) return { value: n, unit: 'px' }
  }

  const emMatch = /^(-?(?:\d+\.?\d*|\.\d+))em$/.exec(s)
  if (emMatch) {
    const n = Number(emMatch[1])
    if (Number.isFinite(n)) return { value: n, unit: 'ratio' }
  }

  const ratioMatch = /^(-?(?:\d+\.?\d*|\.\d+))$/.exec(s)
  if (ratioMatch) {
    const n = Number(ratioMatch[1])
    if (Number.isFinite(n)) return { value: n, unit: 'ratio' }
  }

  return { value: null, unit: 'normal' }
}

/** Serialize a `line-height` value and unit into a clean CSS value string. */
export function formatLineHeight(
  value: number | null | undefined,
  unit: LineHeightUnit = 'ratio',
  _fontSize?: number | null,
): string {
  if (unit === 'normal' || value === null || value === undefined || !Number.isFinite(value)) {
    return 'normal'
  }
  const clean = Math.max(0, value)
  if (unit === 'px') return `${formatNumber(clean)}px`
  return formatNumber(clean)
}

/**
 * Parse a computed or authored CSS `letter-spacing` value into `{ value, unit }`.
 * Supports `normal`, `px`, and `em`.
 */
export function parseLetterSpacing(raw: string | null | undefined): ParsedLetterSpacing {
  const s = (raw ?? '').trim().toLowerCase()
  if (!s || s === 'normal') return { value: null, unit: 'normal' }

  const match = /^(-?(?:\d+\.?\d*|\.\d+))(px|em)$/.exec(s)
  if (match) {
    const n = Number(match[1])
    const unit = match[2] as 'px' | 'em'
    if (Number.isFinite(n)) return { value: n, unit }
  }

  return { value: null, unit: 'normal' }
}

/** Serialize a `letter-spacing` value and unit into a clean CSS value string. */
export function formatLetterSpacing(value: number | null | undefined, unit: LetterSpacingUnit = 'px'): string {
  if (unit === 'normal' || value === null || value === undefined || !Number.isFinite(value)) {
    return 'normal'
  }
  if (unit === 'em') return `${formatNumber(value)}em`
  return `${formatNumber(value)}px`
}
