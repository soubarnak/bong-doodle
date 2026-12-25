import { splitCss } from './fillOpacity'

/** A `"wdth" 110, "slnt" -8` list (font-variation-settings, font-feature-settings) as tag and value. */
export function readTags(value: string | null | undefined): Map<string, number> {
  const tags = new Map<string, number>()
  if (!value || value === 'normal') return tags
  for (const part of splitCss(value)) {
    const match = /^["']([\x20-\x7e]{4})["'](?:\s+(on|off|-?[\d.]+))?$/.exec(part.trim())
    if (match) tags.set(match[1]!, match[2] === 'off' ? 0 : match[2] === 'on' || !match[2] ? 1 : Number(match[2]))
  }
  return tags
}

/** The same list with one tag set, or taken out when `value` is null. */
export function writeTag(current: string | null | undefined, tag: string, value: number | null): string {
  const tags = readTags(current)
  if (value === null) tags.delete(tag)
  else tags.set(tag, value)
  return [...tags].map(([name, amount]) => `"${name}" ${amount}`).join(', ') || 'normal'
}

/** The registered axes a variable font may have, with the value a font starts from. Weight has its own field. */
export const FONT_AXES = [
  { tag: 'wdth', label: 'inspector.axisWidth', start: 100, slider: [50, 200], unit: '%' },
  { tag: 'slnt', label: 'inspector.axisSlant', start: 0, slider: [-15, 0], unit: '°' },
  { tag: 'opsz', label: 'inspector.axisOpticalSize', start: 14, slider: [6, 144], unit: '' },
  { tag: 'GRAD', label: 'inspector.axisGrade', start: 0, slider: [-200, 150], unit: '' },
] as const

export const FONT_FEATURES = [
  { tag: 'liga', label: 'inspector.featureLigatures', usual: true },
  { tag: 'dlig', label: 'inspector.featureExtraLigatures', usual: false },
  { tag: 'smcp', label: 'inspector.featureSmallCaps', usual: false },
  { tag: 'tnum', label: 'inspector.featureTabular', usual: false },
  { tag: 'onum', label: 'inspector.featureOldStyle', usual: false },
  { tag: 'zero', label: 'inspector.featureSlashedZero', usual: false },
  { tag: 'frac', label: 'inspector.featureFractions', usual: false },
  { tag: 'ss01', label: 'inspector.featureStyle1', usual: false },
  { tag: 'ss02', label: 'inspector.featureStyle2', usual: false },
] as const
