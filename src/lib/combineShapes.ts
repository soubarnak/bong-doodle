/* Several drawn shapes made one: union, subtract, intersect, exclude. Each
   shape is read as an outline in the space they share, the outlines go
   through paper.js (loaded on the first use, no canvas behind it), and the
   answer is one vector path like the pen draws, so the path editor opens it. */
import { DOODLE_ATTR } from '../../shared/doodleAttrs'
import {
  lengthScale,
  multiply,
  parsePathData,
  parseTransform,
  scaling,
  shapeToSubpaths,
  strokePad,
  subpathsBounds,
  subpathsData,
  transformSubpaths,
  translation,
  type Box,
  type Matrix,
  type Subpath,
} from './svgPath'

export type CombineKind = 'union' | 'subtract' | 'intersect' | 'exclude'

const OPERATION = { union: 'unite', subtract: 'subtract', intersect: 'intersect', exclude: 'exclude' } as const

export interface Outline {
  subpaths: Subpath[]
  evenOdd: boolean
}

interface Paint {
  fill: string
  stroke: string
  strokeWidth: number
}

/** What a shape draws: its outline where it shows, and its colours. */
export interface DrawnShape extends Outline {
  paint: Paint
  opacity: string
}

/** The one outline `outlines` (back to front) make; empty when nothing is
 *  left, as when shapes that do not touch are intersected. */
export async function combineOutlines(outlines: Outline[], kind: CombineKind): Promise<Subpath[]> {
  const { default: paper } = await import('paper/dist/paper-core')
  const scope = new paper.PaperScope()
  scope.setup(new scope.Size(1, 1))
  try {
    const items = outlines.map(
      ({ subpaths, evenOdd }) =>
        new scope.CompoundPath({
          /* the area a shape fills is the same with its open ends joined */
          pathData: subpathsData(subpaths.map((subpath) => ({ ...subpath, closed: true }))),
          fillRule: evenOdd ? 'evenodd' : 'nonzero',
          insert: false,
        }),
    )
    const [first, ...rest] = items
    if (!first) return []
    let result: paper.PathItem = first
    for (const item of rest) result = result[OPERATION[kind]](item, { insert: false })
    return result.isEmpty() ? [] : (parsePathData(result.pathData) ?? []).filter((s) => s.points.length > 1)
  } finally {
    scope.project.remove()
  }
}

/* ---- reading a shape ---- */

const unset = (value: string) => !value || value === 'none' || value === 'initial'

/* a corner radius against the box: one px or percent value, both axes */
function cornerRadii(value: string, box: Box): { rx: number; ry: number } | null {
  if (!value) return { rx: 0, ry: 0 }
  const match = /^([\d.]+)(px|%)?$/.exec(value.trim())
  if (!match) return null
  const n = Number(match[1])
  return match[2] === '%' ? { rx: (n / 100) * box.width, ry: (n / 100) * box.height } : { rx: n, ry: n }
}

/* one border all round becomes the path's stroke */
function borderPaint(style: CSSStyleDeclaration): Pick<Paint, 'stroke' | 'strokeWidth'> {
  const width = /^([\d.]+)px$/.exec(style.borderWidth)
  const drawn = width && Number(width[1]) > 0 && style.borderStyle === 'solid' && style.borderColor
  return drawn ? { stroke: style.borderColor, strokeWidth: Number(width[1]) } : { stroke: 'none', strokeWidth: 0 }
}

function boxShape(el: HTMLElement, box: Box): DrawnShape | null {
  if (el.childNodes.length || !unset(el.style.backgroundImage)) return null
  const radii = cornerRadii(el.style.borderRadius, box)
  /* `background: var(--brand)` keeps its color in the shorthand alone */
  const short = el.style.background
  const fill = el.style.backgroundColor || (/^var\([^()]+\)$/.test(short) ? short : '')
  if (!radii || !fill) return null
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
  /* CSS shrinks both radii together when they would overlap */
  const fit = Math.min(1, box.width / (2 * radii.rx || 1), box.height / (2 * radii.ry || 1))
  const lengths = { ...box, rx: radii.rx * fit, ry: radii.ry * fit }
  for (const [name, value] of Object.entries(lengths)) rect.setAttribute(name, String(value))
  const subpaths = shapeToSubpaths(rect)
  return subpaths && { subpaths, evenOdd: false, paint: { fill, ...borderPaint(el.style) }, opacity: el.style.opacity }
}

/* user space to the box an SVG was given: its viewBox, stretched or fitted */
function viewportMatrix(svg: SVGSVGElement, box: Box): Matrix | null {
  const view = svg.getAttribute('viewBox')
  if (!view) return translation(box.x, box.y)
  const [x = NaN, y = NaN, width = NaN, height = NaN] = view
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  if (![x, y].every(Number.isFinite) || !(width > 0) || !(height > 0)) return null
  let sx = box.width / width
  let sy = box.height / height
  if (svg.getAttribute('preserveAspectRatio') !== 'none') sx = sy = Math.min(sx, sy)
  const left = box.x + (box.width - sx * width) / 2
  const top = box.y + (box.height - sy * height) / 2
  return multiply(multiply(translation(left, top), scaling(sx, sy)), translation(-x, -y))
}

function vectorShape(svg: SVGSVGElement, box: Box): DrawnShape | null {
  const shape = svg.children.length === 1 ? svg.children[0]! : null
  if (!(shape instanceof SVGElement)) return null
  const view = viewportMatrix(svg, box)
  const own = parseTransform(shape.style.transform || shape.getAttribute('transform'))
  const drawn = shapeToSubpaths(shape)
  if (!view || !own || !drawn) return null
  const matrix = multiply(view, own)
  const read = (css: string) =>
    shape.style.getPropertyValue(css) ||
    shape.getAttribute(css) ||
    svg.style.getPropertyValue(css) ||
    svg.getAttribute(css)
  const stroke = read('stroke') || 'none'
  const width = parseFloat(read('stroke-width') || '1') || 0
  const fill = read('fill') || 'black'
  /* a gradient or pattern lives in the file it came from */
  if (fill.startsWith('url(') || stroke.startsWith('url(')) return null
  return {
    subpaths: transformSubpaths(drawn, matrix),
    evenOdd: read('fill-rule') === 'evenodd',
    paint: { fill, stroke, strokeWidth: stroke === 'none' ? 0 : width * lengthScale(matrix) },
    opacity: svg.style.opacity,
  }
}

/** A drawn rectangle, circle or one-path vector as an outline, given the box
 *  it shows in; null for anything else: text, a picture or gradient fill, a
 *  turned layer, a box with something in it. */
export function readShape(el: HTMLElement | SVGElement, box: Box): DrawnShape | null {
  const { style } = el
  if ([style.transform, style.rotate, style.scale, style.translate].some((v) => !unset(v ?? ''))) return null
  if (el instanceof SVGSVGElement) return vectorShape(el, box)
  return el instanceof HTMLElement && el.localName === 'div' ? boxShape(el, box) : null
}

/* ---- the new shape ---- */

/** The path layer the outline becomes and the box it fills, on whole pixels.
 *  It keeps the colours of `look`, the shape a design tool would keep. */
function combinedLayer(
  subpaths: Subpath[],
  look: Pick<DrawnShape, 'paint' | 'opacity'>,
  name: string,
): { el: SVGSVGElement; box: Box } | null {
  const ink = subpathsBounds(subpaths)
  if (!ink) return null
  const pad = look.paint.stroke === 'none' ? 0 : strokePad(look.paint.strokeWidth)
  const x = Math.floor(ink.x - pad)
  const y = Math.floor(ink.y - pad)
  const width = Math.max(1, Math.ceil(ink.x + ink.width + pad) - x)
  const height = Math.max(1, Math.ceil(ink.y + ink.height + pad) - y)
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  el.setAttribute(DOODLE_ATTR.drawing, 'path')
  el.setAttribute('data-name', name)
  el.setAttribute('viewBox', `0 0 ${width} ${height}`)
  el.setAttribute('preserveAspectRatio', 'none')
  el.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;margin:0;`
  if (look.opacity) el.style.opacity = look.opacity
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('d', subpathsData(subpaths, { x, y }))
  path.setAttribute('fill', look.paint.fill)
  path.setAttribute('stroke', look.paint.stroke)
  if (look.paint.stroke !== 'none') {
    path.setAttribute('stroke-width', String(Math.round(look.paint.strokeWidth * 100) / 100))
    path.setAttribute('stroke-linejoin', 'round')
  }
  el.append(path)
  return { el, box: { x, y, width, height } }
}

/** `shapes` back to front made one, or why not. Subtracting cuts the shapes
 *  in front out of the backmost and keeps its look; the others keep the
 *  front one's. */
export async function combineShapes(
  shapes: DrawnShape[],
  kind: CombineKind,
  name: string,
): Promise<{ el: SVGSVGElement; box: Box } | null> {
  const look = kind === 'subtract' ? shapes[0] : shapes.at(-1)
  return look ? combinedLayer(await combineOutlines(shapes, kind), look, name) : null
}
