import { defaults, fillPatch, readFills, solid, type Background, type Fill } from '../components/fill/stack'
import { gradientCss } from '../components/fill/gradient'
import type { ElementInfo, StylePatch } from './frameBridge'
import { getBlurPx } from './effectsCss'

export const LOOKS = ['none', 'glass', 'grain', 'halftone', 'mesh'] as const
export type Look = (typeof LOOKS)[number]

/* an SVG of its own size, written into the fill, so the look needs no file, no script and no size list */
const svgFill = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, '%27')}")`

const DEFAULT_STRENGTH = { grain: 18, halftone: 22 } as const

function texture(look: 'grain' | 'halftone', strength: number): string {
  const opacity = Math.min(100, Math.max(0, strength)) / 100
  return svgFill(
    look === 'grain'
      ? `<svg xmlns="http://www.w3.org/2000/svg" id="look-grain" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/></filter><rect width="160" height="160" filter="url(#n)" opacity="${opacity}"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" id="look-halftone" width="10" height="10"><g opacity="${opacity}"><circle cx="2.5" cy="2.5" r="1.6"/><circle cx="7.5" cy="7.5" r="1.6"/></g></svg>`,
  )
}

const textureOf = (fill: Fill) => {
  const source = fill.kind === 'image' ? fill.src : ''
  return /^data:image\/svg\+xml,.*look-(grain|halftone)/.exec(source)?.[1] as 'grain' | 'halftone' | undefined
}

/* the mesh is ordinary radial fills, so the Fill section goes on editing each spot */
const isSpot = (fill: Fill) =>
  fill.kind === 'gradient' && fill.gradient.type === 'radial' && fill.gradient.stops.at(-1)?.alpha === 0

export function readLook(el: ElementInfo): Look {
  const fills = readFills(el as Background)
  const drawn = fills.map(textureOf).find(Boolean)
  if (drawn) return drawn
  if (fills.filter(isSpot).length > 2) return 'mesh'
  return getBlurPx(el.backdropFilter) > 0 && /saturate\(/.test(el.backdropFilter ?? '') ? 'glass' : 'none'
}

export function readStrength(el: ElementInfo): number | null {
  for (const fill of readFills(el as Background)) {
    if (fill.kind !== 'image' || !textureOf(fill)) continue
    const opacity = /opacity%3D%22([\d.]+)%22|opacity="([\d.]+)"/.exec(fill.src)
    if (opacity) return Math.round(Number(opacity[1] ?? opacity[2]) * 100)
  }
  return null
}

function turned(hex: string, degrees: number, lighter: number): string {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const light = (max + min) / 2
  const range = max - min
  const hue = !range
    ? 215
    : max === r
      ? ((g - b) / range) * 60
      : max === g
        ? ((b - r) / range + 2) * 60
        : ((r - g) / range + 4) * 60
  /* a grey or white box still gets a mesh one can see */
  const saturation = Math.max(0.55, range ? range / (1 - Math.abs(2 * light - 1)) : 0)
  const l = Math.min(0.82, Math.max(0.32, light + lighter))
  const a = Math.min(1, saturation) * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + (((hue + degrees) % 360) + 360) / 30) % 12
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(0)}${channel(8)}${channel(4)}`
}

const SPOTS = [
  { x: 15, y: 20, turn: 0, lighter: 0.08 },
  { x: 85, y: 12, turn: 45, lighter: 0.12 },
  { x: 78, y: 85, turn: -40, lighter: 0 },
  { x: 20, y: 90, turn: 80, lighter: 0.05 },
]

/** The styles that give an element a look, on top of the fills it has; `none` takes off what a look added. */
export function lookPatch(el: ElementInfo, look: Look, strength?: number): StylePatch {
  const info = el as Background
  const before = readLook(el)
  const fills = readFills(info).filter((fill) => !textureOf(fill) && !(before === 'mesh' && isSpot(fill)))
  const patch: StylePatch = before === 'glass' ? { 'backdrop-filter': 'none' } : {}
  const base = fills.at(-1)
  if (look === 'grain' || look === 'halftone') {
    const source = texture(look, strength ?? DEFAULT_STRENGTH[look])
    fills.unshift({ kind: 'other', source, settings: defaults })
  } else if (look === 'mesh') {
    const color = base?.kind === 'solid' ? base.stop.color : '#4f7fd9'
    const at = base?.kind === 'solid' ? fills.length - 1 : fills.length
    const spots = SPOTS.map(({ x, y, turn, lighter }): Fill => {
      const spot = turned(color, turn, lighter)
      const gradient = {
        type: 'radial' as const,
        angle: 0,
        x,
        y,
        circle: true,
        stops: [
          { color: spot, alpha: 1, position: 0 },
          { color: spot, alpha: 0, position: 60 },
        ],
      }
      return { kind: 'gradient', gradient, source: gradientCss(gradient), opacity: 1, settings: defaults }
    })
    fills.splice(at, 0, ...spots)
    if (base?.kind !== 'solid') fills.push(solid({ color: turned(color, 20, 0.1), alpha: 1, position: 0 }))
  } else if (look === 'glass') {
    patch['backdrop-filter'] = 'blur(16px) saturate(160%)'
    /* through an opaque fill there is nothing to see */
    if (base?.kind === 'solid' && base.stop.alpha > 0.5)
      fills[fills.length - 1] = { ...base, source: undefined, stop: { ...base.stop, token: undefined, alpha: 0.35 } }
    else if (!base) fills.push(solid({ color: '#ffffff', alpha: 0.2, position: 0 }))
  }
  return { ...patch, ...fillPatch(info, fills) }
}
