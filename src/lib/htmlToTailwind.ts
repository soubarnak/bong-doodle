import { convertHtmlWithTransform, parseInlineStyle } from './htmlToReact'

const SPACING_SCALE: Record<string, string> = {
  '0': '0',
  '0px': '0',
  '1px': 'px',
  '2px': '0.5',
  '4px': '1',
  '6px': '1.5',
  '8px': '2',
  '10px': '2.5',
  '12px': '3',
  '14px': '3.5',
  '16px': '4',
  '20px': '5',
  '24px': '6',
  '28px': '7',
  '32px': '8',
  '36px': '9',
  '40px': '10',
  '44px': '11',
  '48px': '12',
  '56px': '14',
  '64px': '16',
  '80px': '20',
  '96px': '24',
  '112px': '28',
  '128px': '32',
  '144px': '36',
  '160px': '40',
  '176px': '44',
  '192px': '48',
  '208px': '52',
  '224px': '56',
  '240px': '60',
  '256px': '64',
  '288px': '72',
  '320px': '80',
  '384px': '96',
}

const DISPLAY_MAP: Record<string, string> = {
  flex: 'flex',
  'inline-flex': 'inline-flex',
  grid: 'grid',
  'inline-grid': 'inline-grid',
  block: 'block',
  'inline-block': 'inline-block',
  inline: 'inline',
  none: 'hidden',
  contents: 'contents',
}

const FLEX_DIRECTION_MAP: Record<string, string> = {
  row: 'flex-row',
  'row-reverse': 'flex-row-reverse',
  column: 'flex-col',
  'column-reverse': 'flex-col-reverse',
}

const FLEX_WRAP_MAP: Record<string, string> = {
  wrap: 'flex-wrap',
  'wrap-reverse': 'flex-wrap-reverse',
  nowrap: 'flex-nowrap',
}

const ALIGN_ITEMS_MAP: Record<string, string> = {
  'flex-start': 'items-start',
  start: 'items-start',
  'flex-end': 'items-end',
  end: 'items-end',
  center: 'items-center',
  baseline: 'items-baseline',
  stretch: 'items-stretch',
}

const JUSTIFY_CONTENT_MAP: Record<string, string> = {
  'flex-start': 'justify-start',
  start: 'justify-start',
  'flex-end': 'justify-end',
  end: 'justify-end',
  center: 'justify-center',
  'space-between': 'justify-between',
  'space-around': 'justify-around',
  'space-evenly': 'justify-evenly',
}

const FONT_SIZE_MAP: Record<string, string> = {
  '12px': 'text-xs',
  '14px': 'text-sm',
  '16px': 'text-base',
  '18px': 'text-lg',
  '20px': 'text-xl',
  '24px': 'text-2xl',
  '30px': 'text-3xl',
  '36px': 'text-4xl',
  '48px': 'text-5xl',
  '60px': 'text-6xl',
  '72px': 'text-7xl',
  '96px': 'text-8xl',
  '128px': 'text-9xl',
}

const FONT_WEIGHT_MAP: Record<string, string> = {
  '100': 'font-thin',
  '200': 'font-extralight',
  '300': 'font-light',
  '400': 'font-normal',
  normal: 'font-normal',
  '500': 'font-medium',
  '600': 'font-semibold',
  '700': 'font-bold',
  bold: 'font-bold',
  '800': 'font-extrabold',
  '900': 'font-black',
}

const TEXT_ALIGN_MAP: Record<string, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
  justify: 'text-justify',
  start: 'text-start',
  end: 'text-end',
}

const RADIUS_MAP: Record<string, string> = {
  '0': 'rounded-none',
  '0px': 'rounded-none',
  '2px': 'rounded-sm',
  '4px': 'rounded',
  '6px': 'rounded-md',
  '8px': 'rounded-lg',
  '12px': 'rounded-xl',
  '16px': 'rounded-2xl',
  '24px': 'rounded-3xl',
  '9999px': 'rounded-full',
  '50%': 'rounded-full',
}

const BLUR_MAP: Record<string, string> = {
  '0': 'none',
  '0px': 'none',
  '4px': 'sm',
  '8px': '',
  '12px': 'md',
  '16px': 'lg',
  '24px': 'xl',
  '40px': '2xl',
  '64px': '3xl',
}

const BLEND_MODES = new Set([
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
  'plus-darker',
  'plus-lighter',
])

const SPACING_PROPS: Record<string, string> = {
  gap: 'gap',
  'row-gap': 'gap-y',
  'column-gap': 'gap-x',
  padding: 'p',
  'padding-top': 'pt',
  'padding-right': 'pr',
  'padding-bottom': 'pb',
  'padding-left': 'pl',
  margin: 'm',
  'margin-top': 'mt',
  'margin-right': 'mr',
  'margin-bottom': 'mb',
  'margin-left': 'ml',
  width: 'w',
  height: 'h',
  'min-width': 'min-w',
  'min-height': 'min-h',
  'max-width': 'max-w',
  'max-height': 'max-h',
  top: 'top',
  right: 'right',
  bottom: 'bottom',
  left: 'left',
  inset: 'inset',
}

function toArbitrary(value: string): string {
  return value.trim().replace(/\s+/g, '_')
}

function mapSpacingValue(prefix: string, value: string): string {
  const normalized = value.trim().toLowerCase()
  if (normalized === 'auto') return `${prefix}-auto`
  if (normalized === '100%') return `${prefix}-full`
  if (SPACING_SCALE[normalized] !== undefined) {
    return `${prefix}-${SPACING_SCALE[normalized]}`
  }
  return `${prefix}-[${toArbitrary(value)}]`
}

function mapBlurValue(prefix: string, value: string): string | null {
  const match = value.trim().match(/^blur\(([^)]+)\)$/i)
  const raw = match?.[1]
  if (!raw) return null
  const amount = raw.trim().toLowerCase()
  if (Object.hasOwn(BLUR_MAP, amount)) {
    const token = BLUR_MAP[amount]
    return token ? `${prefix}-${token}` : prefix
  }
  return `${prefix}-[${toArbitrary(amount)}]`
}

function mapStyleDeclaration(prop: string, value: string): string | null {
  const v = value.trim()
  const lower = v.toLowerCase()

  switch (prop) {
    case 'display':
      return DISPLAY_MAP[lower] ?? null
    case 'flex-direction':
      return FLEX_DIRECTION_MAP[lower] ?? null
    case 'flex-wrap':
      return FLEX_WRAP_MAP[lower] ?? null
    case 'align-items':
      return ALIGN_ITEMS_MAP[lower] ?? null
    case 'justify-content':
      return JUSTIFY_CONTENT_MAP[lower] ?? null
    case 'position':
      return ['static', 'relative', 'absolute', 'fixed', 'sticky'].includes(lower) ? lower : null
    case 'overflow':
    case 'overflow-x':
    case 'overflow-y': {
      const allowed = ['auto', 'hidden', 'clip', 'visible', 'scroll']
      return allowed.includes(lower) ? `${prop}-${lower}` : null
    }
    case 'z-index':
      return /^-?\d+$/.test(lower) ? `z-[${lower}]` : null
    case 'font-size':
      return FONT_SIZE_MAP[lower] ?? `text-[${toArbitrary(v)}]`
    case 'font-weight':
      return FONT_WEIGHT_MAP[lower] ?? `font-[${toArbitrary(v)}]`
    case 'text-align':
      return TEXT_ALIGN_MAP[lower] ?? null
    case 'font-style':
      if (lower === 'italic') return 'italic'
      if (lower === 'normal') return 'not-italic'
      return null
    case 'text-transform':
      if (lower === 'uppercase' || lower === 'lowercase' || lower === 'capitalize') return lower
      if (lower === 'none') return 'normal-case'
      return null
    case 'text-decoration':
    case 'text-decoration-line':
      if (lower === 'underline' || lower === 'line-through') return lower
      if (lower === 'none') return 'no-underline'
      return null
    case 'line-height':
      return `leading-[${toArbitrary(v)}]`
    case 'letter-spacing':
      return `tracking-[${toArbitrary(v)}]`
    case 'color':
      return `text-[${toArbitrary(v)}]`
    case 'background-color':
      return `bg-[${toArbitrary(v)}]`
    case 'border-color':
      return `border-[${toArbitrary(v)}]`
    case 'border-radius':
      return RADIUS_MAP[lower] ?? `rounded-[${toArbitrary(v)}]`
    case 'border-width':
      if (lower === '1px') return 'border'
      if (['0', '0px', '2px', '4px', '8px'].includes(lower)) return `border-${parseInt(lower, 10)}`
      return `border-[${toArbitrary(v)}]`
    case 'border-style':
      return ['solid', 'dashed', 'dotted', 'double', 'none'].includes(lower) ? `border-${lower}` : null
    case 'opacity':
      return `opacity-[${toArbitrary(v)}]`
    case 'box-shadow':
      if (lower === 'none') return 'shadow-none'
      return `shadow-[${toArbitrary(v)}]`
    case 'filter':
      return mapBlurValue('blur', v)
    case 'backdrop-filter':
      return mapBlurValue('backdrop-blur', v)
    case 'mix-blend-mode':
      return BLEND_MODES.has(lower) ? `mix-blend-${lower}` : null
    default: {
      const spacingPrefix = SPACING_PROPS[prop]
      if (spacingPrefix) {
        return mapSpacingValue(spacingPrefix, v)
      }
      return null
    }
  }
}

export function htmlToTailwind(html: string): string {
  return convertHtmlWithTransform(html, {
    transformAttributes(el, attrs) {
      const styleAttr = el.getAttribute('style')
      const styleEntries = styleAttr ? parseInlineStyle(styleAttr) : []
      if (styleEntries.length === 0) {
        return { attrs, styleEntries }
      }

      const generatedClasses: string[] = []
      const residualStyle: Array<[string, string]> = []

      for (const [prop, value] of styleEntries) {
        const tw = mapStyleDeclaration(prop, value)
        if (tw) {
          generatedClasses.push(tw)
        } else {
          residualStyle.push([prop, value])
        }
      }

      if (generatedClasses.length === 0) {
        return { attrs, styleEntries: residualStyle }
      }

      const nextAttrs: Array<[string, string]> = []
      let mergedClass = false

      for (const [name, value] of attrs) {
        if (name.toLowerCase() === 'class') {
          const existing = value.split(/\s+/).filter(Boolean)
          const merged = Array.from(new Set([...existing, ...generatedClasses]))
          nextAttrs.push(['class', merged.join(' ')])
          mergedClass = true
        } else {
          nextAttrs.push([name, value])
        }
      }

      if (!mergedClass) {
        const unique = Array.from(new Set(generatedClasses))
        nextAttrs.unshift(['class', unique.join(' ')])
      }

      return { attrs: nextAttrs, styleEntries: residualStyle }
    },
  })
}
