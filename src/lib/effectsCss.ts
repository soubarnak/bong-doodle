export const BLEND_MODES = [
  'normal',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
] as const

export type BlendMode = (typeof BLEND_MODES)[number]

const BLUR_FN_RE = /\bblur\(\s*([+-]?(?:\d+\.?\d*|\.\d+))px\s*\)/i
const BLUR_FN_GLOBAL_RE = /\bblur\([^)]*\)/gi

/** Extract the `blur(Npx)` value from a CSS `filter` or `backdrop-filter` string. */
export function getBlurPx(value: string | null | undefined): number {
  const raw = (value ?? '').trim()
  if (!raw || raw.toLowerCase() === 'none') return 0
  const match = BLUR_FN_RE.exec(raw)
  if (!match) return 0
  const parsed = Number(match[1])
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

/** Update or remove `blur(Npx)` in a CSS `filter` or `backdrop-filter` string while preserving other functions. */
export function setBlurPx(value: string | null | undefined, px: number): string {
  const raw = (value ?? '').trim()
  const nextPx = Number.isFinite(px) && px > 0 ? px : 0
  const isNone = !raw || raw.toLowerCase() === 'none'

  if (nextPx <= 0) {
    if (isNone) return 'none'
    const stripped = raw.replace(BLUR_FN_GLOBAL_RE, '').replace(/\s+/g, ' ').trim()
    return stripped || 'none'
  }

  const nextBlur = `blur(${nextPx}px)`
  if (isNone) return nextBlur

  if (BLUR_FN_GLOBAL_RE.test(raw)) {
    BLUR_FN_GLOBAL_RE.lastIndex = 0
    return raw.replace(BLUR_FN_GLOBAL_RE, nextBlur).replace(/\s+/g, ' ').trim()
  }

  return `${raw} ${nextBlur}`
}
